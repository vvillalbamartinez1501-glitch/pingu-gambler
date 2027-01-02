import * as THREE from 'three';
import {
  formatPresenceTag,
  PlayerActivity,
  PlayerAnimState,
  PlayerPresence,
} from '../multiplayer/presence';
import { ChibiPenguinPreset, PENGUIN_RIG_LIMITS } from './penguinChibiBuilder';
import { createPenguin3D, PenguinRig } from './penguinMesh';

interface RemotePenguinEntry {
  id: string;
  name: string;
  preset: ChibiPenguinPreset;
  activity: PlayerActivity;
  animState: PlayerAnimState;
  rig: PenguinRig;
  root: THREE.Group;
  labelSprite: THREE.Sprite | null;
  labelTexture: THREE.CanvasTexture | null;
  labelKey: string;
  currentPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  currentRotY: number;
  targetRotY: number;
  waddlePhase: number;
  reactionState: 'win' | 'lose' | null;
  reactionTimer: number;
  reactionDuration: number;
  hiddenForTable: boolean;
}

function normalizeAngleDelta(from: number, to: number): number {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function createLabelTexture(
  name: string,
  activity: PlayerActivity,
  animState: PlayerAnimState
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const baseTag = formatPresenceTag(name, activity);
  const badgePrefix =
    animState === 'win' ? '✨ ' : animState === 'lose' ? '❄ ' : '';
  const text = `${badgePrefix}${baseTag}`;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Measure text to size the pill cleanly
  ctx.font = '600 28px Inter, system-ui, -apple-system, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 26;
  const pillW = Math.min(canvas.width - 16, Math.max(124, Math.ceil(metrics.width + padX * 2)));
  const pillH = 54;
  const x = (canvas.width - pillW) / 2;
  const y = (canvas.height - pillH) / 2;
  const r = pillH / 2;

  // Pill background
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + pillW - r, y);
  ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + r);
  ctx.lineTo(x + pillW, y + pillH - r);
  ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - r, y + pillH);
  ctx.lineTo(x + r, y + pillH);
  ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  if (animState === 'win') {
    ctx.fillStyle = 'rgba(26, 46, 22, 0.88)';
    ctx.strokeStyle = 'rgba(245, 184, 65, 0.95)';
  } else if (animState === 'lose') {
    ctx.fillStyle = 'rgba(42, 16, 26, 0.86)';
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
  } else if (activity !== 'roaming') {
    ctx.fillStyle = 'rgba(7, 24, 40, 0.84)';
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
  } else {
    ctx.fillStyle = 'rgba(6, 18, 30, 0.76)';
    ctx.strokeStyle = 'rgba(165, 224, 255, 0.42)';
  }

  ctx.fill();
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = animState === 'win' ? '#fde68a' : '#eef7ff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1, pillW - 24);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Manages remote Chibi Vinyl penguins in the 3D lounge independently of the local player's game mode.
 * Handles instantiation, smooth lerp interpolation, floating name/activity labels, and win/lose reactions.
 */
export class RemotePlayersManager {
  private readonly scene: THREE.Scene;
  private readonly container: THREE.Group;
  private readonly entries = new Map<string, RemotePenguinEntry>();
  private readonly lerpSpeed: number;

  constructor(scene: THREE.Scene, lerpSpeed = 9.5) {
    this.scene = scene;
    this.lerpSpeed = lerpSpeed;
    this.container = new THREE.Group();
    this.container.name = 'RemotePlayersContainer';
    this.scene.add(this.container);
  }

  public getPlayerCount(): number {
    return this.entries.size;
  }

  public getPlayerIds(): string[] {
    return Array.from(this.entries.keys());
  }

  public hasPlayer(id: string): boolean {
    return this.entries.has(id);
  }

  public getRenderedTransform(
    id: string
  ): { x: number; y: number; z: number; rotationY: number; animState: PlayerAnimState } | null {
    const entry = this.entries.get(id);
    if (!entry) return null;
    const effectiveAnim = entry.reactionState ?? entry.animState;
    return {
      x: entry.currentPos.x,
      y: entry.currentPos.y,
      z: entry.currentPos.z,
      rotationY: entry.currentRotY,
      animState: effectiveAnim,
    };
  }

  /**
   * Inserts or updates a remote player's target presence state.
   * If the preset changed, rebuilds the penguin rig seamlessly.
   */
  public upsertPlayer(presence: PlayerPresence): void {
    const existing = this.entries.get(presence.id);

    if (!existing) {
      this.spawnPlayer(presence);
      return;
    }

    if (existing.preset !== presence.preset) {
      this.removePlayer(presence.id);
      this.spawnPlayer(presence);
      return;
    }

    existing.name = presence.name;
    existing.activity = presence.activity;
    existing.animState = presence.animState;
    existing.targetPos.set(presence.position.x, presence.position.y, presence.position.z);
    existing.targetRotY = presence.rotationY;

    if (presence.animState === 'win' || presence.animState === 'lose') {
      existing.reactionState = presence.animState;
      existing.reactionTimer = 1.6;
      existing.reactionDuration = 1.6;
    }

    this.refreshLabelIfNeeded(existing);
  }

  /**
   * Triggers a temporary celebratory ('win') or disappointed ('lose') visual reaction
   * on a remote penguin without overwriting its base movement/activity.
   */
  public triggerReaction(id: string, reaction: 'win' | 'lose', durationSec = 1.8): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.reactionState = reaction;
    entry.reactionTimer = Math.max(0.4, durationSec);
    entry.reactionDuration = entry.reactionTimer;
    this.refreshLabelIfNeeded(entry);
  }

  /**
   * Syncs the manager with a full authoritative list of remote presences (upserting present ones, removing stale ones).
   */
  public syncSnapshot(presences: readonly PlayerPresence[]): void {
    const activeIds = new Set<string>();
    for (const p of presences) {
      activeIds.add(p.id);
      this.upsertPlayer(p);
    }
    for (const id of Array.from(this.entries.keys())) {
      if (!activeIds.has(id)) {
        this.removePlayer(id);
      }
    }
  }

  public removePlayer(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    this.container.remove(entry.root);
    if (entry.labelSprite) {
      (entry.labelSprite.material as THREE.SpriteMaterial).dispose();
    }
    entry.labelTexture?.dispose();
    this.entries.delete(id);
  }

  /**
   * Hides or restores a remote roaming penguin when they are seated at a shared 3D table
   * (prevents duplicate penguin meshes on top of the table's seated Chibi Vinyl model).
   */
  public setPlayerHidden(id: string, hidden: boolean): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.hiddenForTable = hidden;
    entry.root.visible = !hidden;
  }

  public syncHiddenPlayers(hiddenIds: ReadonlySet<string>): void {
    for (const [id, entry] of this.entries.entries()) {
      const shouldHide = hiddenIds.has(id);
      if (entry.hiddenForTable !== shouldHide) {
        entry.hiddenForTable = shouldHide;
        entry.root.visible = !shouldHide;
      }
    }
  }

  public clear(): void {
    for (const id of Array.from(this.entries.keys())) {
      this.removePlayer(id);
    }
  }

  public update(dt: number, elapsed: number): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    const alpha = 1 - Math.exp(-this.lerpSpeed * clampedDt);

    for (const entry of this.entries.values()) {
      // 1. Smoothly interpolate world position and rotationY
      const prevX = entry.currentPos.x;
      const prevZ = entry.currentPos.z;
      entry.currentPos.lerp(entry.targetPos, alpha);
      const rotDelta = normalizeAngleDelta(entry.currentRotY, entry.targetRotY);
      entry.currentRotY += rotDelta * alpha;

      entry.root.position.copy(entry.currentPos);
      entry.rig.group.rotation.y = entry.currentRotY;

      // 2. Reaction timer countdown
      if (entry.reactionState) {
        entry.reactionTimer -= clampedDt;
        if (entry.reactionTimer <= 0) {
          entry.reactionState = null;
          entry.reactionTimer = 0;
          this.refreshLabelIfNeeded(entry);
        }
      }

      // 3. Determine effective animation state
      const movedDist = Math.hypot(entry.currentPos.x - prevX, entry.currentPos.z - prevZ);
      const isMoving = movedDist > 0.004;
      const effectiveAnim: PlayerAnimState =
        entry.reactionState ?? (isMoving ? 'waddle' : entry.animState);

      this.animateRig(entry, effectiveAnim, clampedDt, elapsed);
      entry.rig.updateBlink(elapsed);
    }
  }

  public dispose(): void {
    this.clear();
    this.scene.remove(this.container);
  }

  private spawnPlayer(presence: PlayerPresence): void {
    const root = new THREE.Group();
    root.name = `RemotePlayer_${presence.id}`;

    const rig = createPenguin3D(presence.preset, {
      scale: 0.96,
      castShadow: true,
    });
    root.add(rig.group);

    let labelSprite: THREE.Sprite | null = null;
    const labelTexture = createLabelTexture(presence.name, presence.activity, presence.animState);
    if (labelTexture) {
      const mat = new THREE.SpriteMaterial({
        map: labelTexture,
        transparent: true,
        depthWrite: false,
      });
      labelSprite = new THREE.Sprite(mat);
      labelSprite.position.set(0, 1.82, 0);
      labelSprite.scale.set(1.68, 0.42, 1);
      root.add(labelSprite);
    }

    const startPos = new THREE.Vector3(presence.position.x, presence.position.y, presence.position.z);
    root.position.copy(startPos);
    rig.group.rotation.y = presence.rotationY;

    this.container.add(root);

    const entry: RemotePenguinEntry = {
      id: presence.id,
      name: presence.name,
      preset: presence.preset,
      activity: presence.activity,
      animState: presence.animState,
      rig,
      root,
      labelSprite,
      labelTexture,
      labelKey: `${presence.name}|${presence.activity}|${presence.animState}`,
      currentPos: startPos.clone(),
      targetPos: startPos.clone(),
      currentRotY: presence.rotationY,
      targetRotY: presence.rotationY,
      waddlePhase: Math.random() * Math.PI * 2,
      reactionState:
        presence.animState === 'win' || presence.animState === 'lose' ? presence.animState : null,
      reactionTimer: presence.animState === 'win' || presence.animState === 'lose' ? 1.6 : 0,
      reactionDuration: 1.6,
      hiddenForTable: false,
    };

    this.entries.set(presence.id, entry);
  }

  private refreshLabelIfNeeded(entry: RemotePenguinEntry): void {
    const effectiveAnim = entry.reactionState ?? entry.animState;
    const nextKey = `${entry.name}|${entry.activity}|${effectiveAnim}`;
    if (nextKey === entry.labelKey) return;
    entry.labelKey = nextKey;

    if (!entry.labelSprite) return;
    const nextTex = createLabelTexture(entry.name, entry.activity, effectiveAnim);
    if (!nextTex) return;

    const mat = entry.labelSprite.material as THREE.SpriteMaterial;
    entry.labelTexture?.dispose();
    entry.labelTexture = nextTex;
    mat.map = nextTex;
    mat.needsUpdate = true;
  }

  private animateRig(
    entry: RemotePenguinEntry,
    anim: PlayerAnimState,
    dt: number,
    elapsed: number
  ): void {
    const { rig } = entry;
    const damp = 1 - Math.exp(-10 * dt);

    if (anim === 'win') {
      const t = entry.reactionDuration > 0 ? 1 - entry.reactionTimer / entry.reactionDuration : 0;
      const bounce = Math.abs(Math.sin(t * Math.PI * 4)) * 0.24;
      rig.bodyPivot.position.y = rig.baseBodyY + bounce;
      rig.bodyPivot.rotation.z = Math.sin(elapsed * 14) * 0.12;
      rig.head.position.y = rig.baseHeadY + bounce * 0.12;
      rig.head.rotation.z = Math.sin(elapsed * 10) * 0.14;
      rig.leftWing.rotation.z = 0.85 + Math.sin(elapsed * 18) * 0.35;
      rig.rightWing.rotation.z = -0.85 - Math.sin(elapsed * 18) * 0.35;
      rig.leftFoot.position.y = rig.baseFootY;
      rig.rightFoot.position.y = rig.baseFootY;
      if (entry.labelSprite) {
        entry.labelSprite.position.y = 1.88 + bounce * 0.7;
      }
      return;
    }

    if (anim === 'lose') {
      rig.bodyPivot.position.y = THREE.MathUtils.lerp(
        rig.bodyPivot.position.y,
        rig.baseBodyY - 0.04,
        damp
      );
      rig.bodyPivot.rotation.z = Math.sin(elapsed * 12) * 0.06;
      rig.head.position.y = THREE.MathUtils.lerp(rig.head.position.y, rig.baseHeadY - 0.015, damp);
      rig.head.rotation.z = Math.sin(elapsed * 16) * 0.12;
      rig.leftWing.rotation.z = THREE.MathUtils.lerp(
        rig.leftWing.rotation.z,
        PENGUIN_RIG_LIMITS.minWingOutZ,
        damp
      );
      rig.rightWing.rotation.z = THREE.MathUtils.lerp(
        rig.rightWing.rotation.z,
        -PENGUIN_RIG_LIMITS.minWingOutZ,
        damp
      );
      rig.leftFoot.position.y = rig.baseFootY;
      rig.rightFoot.position.y = rig.baseFootY;
      if (entry.labelSprite) {
        entry.labelSprite.position.y = 1.78;
      }
      return;
    }

    if (anim === 'waddle') {
      entry.waddlePhase += dt * 11.5;
      const sway = Math.sin(entry.waddlePhase);
      const lift = Math.abs(Math.cos(entry.waddlePhase));
      rig.bodyPivot.rotation.z = sway * 0.13;
      rig.bodyPivot.position.y = rig.baseBodyY + lift * 0.055;
      rig.head.position.y = rig.baseHeadY;
      rig.head.rotation.z = -sway * 0.05;
      rig.leftWing.rotation.z = 0.38 + sway * 0.14;
      rig.rightWing.rotation.z = -0.38 + sway * 0.14;
      rig.leftFoot.position.y = rig.baseFootY + Math.max(0, sway) * 0.06;
      rig.rightFoot.position.y = rig.baseFootY + Math.max(0, -sway) * 0.06;
      if (entry.labelSprite) {
        entry.labelSprite.position.y = 1.82 + lift * 0.04;
      }
      return;
    }

    if (anim === 'playing') {
      const pulse = Math.sin(elapsed * 3.2 + entry.waddlePhase);
      rig.bodyPivot.rotation.z = THREE.MathUtils.lerp(rig.bodyPivot.rotation.z, pulse * 0.045, damp);
      rig.bodyPivot.position.y = rig.baseBodyY + Math.abs(pulse) * 0.025;
      rig.head.position.y = rig.baseHeadY;
      rig.head.rotation.z = THREE.MathUtils.lerp(rig.head.rotation.z, pulse * 0.05, damp);
      rig.leftWing.rotation.z = 0.28 + Math.max(0, pulse) * 0.18;
      rig.rightWing.rotation.z = -0.28 - Math.max(0, -pulse) * 0.18;
      rig.leftFoot.position.y = rig.baseFootY;
      rig.rightFoot.position.y = rig.baseFootY;
      if (entry.labelSprite) {
        entry.labelSprite.position.y = 1.82;
      }
      return;
    }

    // Default 'idle'
    const breath = Math.sin(elapsed * 2.1 + entry.waddlePhase);
    rig.bodyPivot.rotation.z = THREE.MathUtils.lerp(rig.bodyPivot.rotation.z, 0, damp);
    rig.bodyPivot.position.y = rig.baseBodyY + breath * 0.015;
    rig.head.position.y = rig.baseHeadY + breath * 0.008;
    rig.head.rotation.z = THREE.MathUtils.lerp(rig.head.rotation.z, 0, damp);
    rig.leftWing.rotation.z = THREE.MathUtils.lerp(rig.leftWing.rotation.z, 0.28, damp);
    rig.rightWing.rotation.z = THREE.MathUtils.lerp(rig.rightWing.rotation.z, -0.28, damp);
    rig.leftFoot.position.y = rig.baseFootY;
    rig.rightFoot.position.y = rig.baseFootY;
    if (entry.labelSprite) {
      entry.labelSprite.position.y = 1.82;
    }
  }
}
