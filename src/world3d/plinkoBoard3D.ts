import * as THREE from 'three';
import {
  PlinkoBall,
  PlinkoLandingResult,
  PlinkoPeg,
  PlinkoPegHitEvent,
} from '../plinko/plinkoEngine';
import { PenguinModel } from './penguinModel';

const BOARD_HALF_W = 1.56;
const BOARD_BOTTOM_Y = 0.65;
const BOARD_SPAN_Y = 2.52;
const BOARD_TILT_X = -0.14; // Tilted slightly backward like a luxury Plinko wall

export interface Plinko3DAudioHooks {
  onPegHit?: (row: number, totalRows: number) => void;
  onWin?: (tier: 'small' | 'big' | 'jackpot') => void;
  onLose?: () => void;
}

let cachedPlinkoMarquee: THREE.CanvasTexture | null = null;
const slotTexCache = new Map<string, THREE.CanvasTexture>();

function getPlinkoMarqueeTexture(): THREE.CanvasTexture {
  if (cachedPlinkoMarquee) return cachedPlinkoMarquee;

  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 140;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 768, 140);
  grad.addColorStop(0, '#081d2e');
  grad.addColorStop(0.5, '#0f3c56');
  grad.addColorStop(1, '#081d2e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 768, 140);

  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 752, 124);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 54px Cinzel, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GLACIAL PLINKO', 384, 58);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = 'bold 20px Inter, sans-serif';
  ctx.fillText('❄  ICEBERG LOUNGE · MULTIPLICADORES HASTA ×60  ❄', 384, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedPlinkoMarquee = tex;
  return tex;
}

function getSlotLabelTexture(mult: number): THREE.CanvasTexture {
  const key = String(mult);
  const cached = slotTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  let bg = '#0c4a6e';
  let border = '#38bdf8';
  let text = '#e0f2fe';

  if (mult >= 15) {
    bg = '#9f1239';
    border = '#fbbf24';
    text = '#fffbeb';
  } else if (mult >= 3) {
    bg = '#b45309';
    border = '#fde68a';
    text = '#fffbeb';
  } else if (mult >= 1) {
    bg = '#047857';
    border = '#6ee7b7';
    text = '#ecfdf5';
  }

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 128, 96);
  ctx.strokeStyle = border;
  ctx.lineWidth = 7;
  ctx.strokeRect(4, 4, 120, 88);

  ctx.fillStyle = text;
  const label = mult >= 10 ? `${mult}×` : `${mult}×`;
  ctx.font = label.length >= 4 ? 'bold 34px "JetBrains Mono", monospace' : 'bold 42px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  slotTexCache.set(key, tex);
  return tex;
}

interface PegVisual {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  flash: number;
}

interface SlotVisual {
  mesh: THREE.Mesh;
  baseY: number;
  bounce: number;
}

export class PlinkoBoard3D {
  public readonly group = new THREE.Group();
  public readonly dropHitMesh: THREE.Mesh;

  private readonly boardPivot = new THREE.Group();
  private readonly pegsLayer = new THREE.Group();
  private readonly slotsLayer = new THREE.Group();
  private readonly ballsLayer = new THREE.Group();
  private readonly dropChevron: THREE.Mesh;

  private readonly pegVisuals = new Map<number, PegVisual>();
  private readonly slotVisuals: SlotVisual[] = [];
  private readonly ballMeshes = new Map<number, THREE.Mesh>();
  private readonly penguins: PenguinModel[] = [];
  private readonly audio: Plinko3DAudioHooks;

  private currentRows = 12;
  private ballGeo = new THREE.SphereGeometry(0.055, 14, 12);
  private readonly matBall = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.72,
    roughness: 0.14,
    metalness: 0.45,
  });

  constructor(audio: Plinko3DAudioHooks = {}) {
    this.audio = audio;

    this.boardPivot.rotation.x = BOARD_TILT_X;
    this.group.add(this.boardPivot);

    this.buildFrame();

    this.boardPivot.add(this.pegsLayer, this.slotsLayer, this.ballsLayer);

    // Interactive invisible top drop lane plane (for click-to-drop at custom X)
    this.dropHitMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_HALF_W * 1.4, 0.72),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.dropHitMesh.position.set(0, BOARD_BOTTOM_Y + BOARD_SPAN_Y - 0.1, 0.16);
    this.boardPivot.add(this.dropHitMesh);

    // Subtle golden drop-lane chevron indicator
    this.dropChevron = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.13, 6),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.85,
        roughness: 0.2,
      })
    );
    this.dropChevron.rotation.z = Math.PI;
    this.dropChevron.position.set(0, BOARD_BOTTOM_Y + BOARD_SPAN_Y + 0.08, 0.14);
    this.boardPivot.add(this.dropChevron);

    // Host Penguin (left) & Spectator Penguin (right)
    const host = new PenguinModel('tophat', 0.5, 1.0);
    host.group.position.set(-2.35, 0, 0.55);
    host.group.rotation.y = 0.42;
    const spectator = new PenguinModel('monocle', 2.1, 0.96);
    spectator.group.position.set(2.35, 0, 0.55);
    spectator.group.rotation.y = -0.42;
    this.penguins.push(host, spectator);
    this.group.add(host.group, spectator.group);
  }

  private buildFrame(): void {
    const matWood = new THREE.MeshStandardMaterial({
      color: 0x102030,
      roughness: 0.4,
      metalness: 0.35,
    });
    const matGold = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.24,
      metalness: 0.86,
    });
    const matFrostBack = new THREE.MeshStandardMaterial({
      color: 0x0b2a3e,
      roughness: 0.26,
      metalness: 0.22,
    });
    const matNeon = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.2,
      roughness: 0.2,
    });

    // Lower pedestal base
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.58, 0.65), matWood);
    base.position.set(0, 0.29, -0.05);
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    // Main frosted-ice backboard
    const backPanel = new THREE.Mesh(new THREE.BoxGeometry(3.56, 3.02, 0.14), matFrostBack);
    backPanel.position.set(0, 1.98, 0);
    backPanel.castShadow = true;
    backPanel.receiveShadow = true;
    this.boardPivot.add(backPanel);

    // Left & right golden frame pillars + glowing cyan neon strips
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.16, 0.24), matGold);
      pillar.position.set(side * 1.82, 1.98, 0.04);
      this.boardPivot.add(pillar);

      const neon = new THREE.Mesh(new THREE.BoxGeometry(0.036, 2.95, 0.04), matNeon);
      neon.position.set(side * 1.72, 1.98, 0.12);
      this.boardPivot.add(neon);
    }

    // Top marquee header
    const marqueeBox = new THREE.Mesh(new THREE.BoxGeometry(3.78, 0.56, 0.26), matGold);
    marqueeBox.position.set(0, 3.68, 0.04);
    this.boardPivot.add(marqueeBox);

    const marqueeFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.58, 0.46),
      new THREE.MeshStandardMaterial({
        map: getPlinkoMarqueeTexture(),
        emissive: 0x38bdf8,
        emissiveIntensity: 0.2,
        roughness: 0.22,
      })
    );
    marqueeFace.position.set(0, 3.68, 0.175);
    this.boardPivot.add(marqueeFace);

    // Warm overhead light illuminating the Plinko pegs & slots
    const light = new THREE.PointLight(0xffd78c, 16, 12, 1.5);
    light.position.set(0, 3.4, 1.85);
    this.group.add(light);
  }

  private normToBoardPos(nx: number, ny: number, z = 0.12): THREE.Vector3 {
    return new THREE.Vector3(nx * BOARD_HALF_W, BOARD_BOTTOM_Y + ny * BOARD_SPAN_Y, z);
  }

  public setDropIndicatorX(dropXNorm: number): void {
    const clamped = Math.max(-0.22, Math.min(0.22, dropXNorm));
    this.dropChevron.position.x = clamped * BOARD_HALF_W;
  }

  public worldPointToDropNormX(worldPoint: THREE.Vector3): number {
    const local = this.boardPivot.worldToLocal(worldPoint.clone());
    return Math.max(-0.22, Math.min(0.22, local.x / BOARD_HALF_W));
  }

  public rebuildLayout(pegs: PlinkoPeg[], multipliers: number[], pegRadiusNorm: number, ballRadiusNorm: number): void {
    this.currentRows = multipliers.length - 1;

    // Clear old pegs
    while (this.pegsLayer.children.length > 0) {
      this.pegsLayer.remove(this.pegsLayer.children[0]);
    }
    this.pegVisuals.clear();

    // Clear old slots
    while (this.slotsLayer.children.length > 0) {
      this.slotsLayer.remove(this.slotsLayer.children[0]);
    }
    this.slotVisuals.length = 0;

    // Update ball sphere geometry size for current row density
    this.ballGeo.dispose();
    this.ballGeo = new THREE.SphereGeometry(Math.max(0.032, ballRadiusNorm * BOARD_HALF_W * 1.15), 14, 12);

    // Build 3D Pegs
    const pegR = Math.max(0.022, pegRadiusNorm * BOARD_HALF_W * 1.05);
    const pegGeo = new THREE.CylinderGeometry(pegR, pegR * 1.15, 0.13, 12);
    pegGeo.rotateX(Math.PI / 2);

    for (const p of pegs) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.35,
        roughness: 0.2,
        metalness: 0.72,
      });
      const mesh = new THREE.Mesh(pegGeo, mat);
      mesh.position.copy(this.normToBoardPos(p.x, p.y, 0.11));
      this.pegsLayer.add(mesh);
      this.pegVisuals.set(p.id, { mesh, mat, flash: 0 });
    }

    // Build 3D Multiplier Slots along bottom tray
    const slotCount = multipliers.length;
    const totalW = 1.84 * BOARD_HALF_W;
    const slotW = totalW / slotCount;
    const slotBaseY = BOARD_BOTTOM_Y + 0.08;

    multipliers.forEach((mult, idx) => {
      const sx = -totalW / 2 + (idx + 0.5) * slotW;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(slotW * 0.9, 0.24, 0.16),
        [
          new THREE.MeshStandardMaterial({ color: 0x0f2940, roughness: 0.4 }),
          new THREE.MeshStandardMaterial({ color: 0x0f2940, roughness: 0.4 }),
          new THREE.MeshStandardMaterial({ color: 0xe5b14a, roughness: 0.3, metalness: 0.7 }),
          new THREE.MeshStandardMaterial({ color: 0x0f2940, roughness: 0.4 }),
          new THREE.MeshStandardMaterial({
            map: getSlotLabelTexture(mult),
            roughness: 0.25,
            metalness: 0.15,
          }),
          new THREE.MeshStandardMaterial({ color: 0x0f2940, roughness: 0.4 }),
        ]
      );
      box.position.set(sx, slotBaseY, 0.12);
      this.slotsLayer.add(box);
      this.slotVisuals.push({ mesh: box, baseY: slotBaseY, bounce: 0 });
    });
  }

  public syncBallsAndEvents(
    activeBalls: PlinkoBall[],
    pegHits: PlinkoPegHitEvent[],
    landings: PlinkoLandingResult[],
    playAudio: boolean
  ): void {
    // 1. Trigger peg flashes & sound
    for (const hit of pegHits) {
      const pv = this.pegVisuals.get(hit.pegId);
      if (pv) {
        pv.flash = 1;
      }
      if (playAudio) {
        this.audio.onPegHit?.(hit.row, this.currentRows);
      }
    }

    // 2. Trigger slot bounce, penguin reaction & win/lose sound
    for (const l of landings) {
      const sv = this.slotVisuals[l.slotIndex];
      if (sv) {
        sv.bounce = 1;
      }

      if (l.multiplier >= 10) {
        for (const pg of this.penguins) pg.triggerGesture('win');
        if (playAudio) this.audio.onWin?.('jackpot');
      } else if (l.multiplier >= 2) {
        for (const pg of this.penguins) pg.triggerGesture('win');
        if (playAudio) this.audio.onWin?.('big');
      } else if (l.multiplier >= 1) {
        for (const pg of this.penguins) pg.triggerGesture('check');
        if (playAudio) this.audio.onWin?.('small');
      } else {
        for (const pg of this.penguins) pg.triggerGesture('lose');
        if (playAudio) this.audio.onLose?.();
      }
    }

    // 3. Sync 3D ball meshes
    const activeIds = new Set(activeBalls.map((b) => b.id));
    for (const [id, mesh] of this.ballMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.ballsLayer.remove(mesh);
        this.ballMeshes.delete(id);
      }
    }

    for (const b of activeBalls) {
      let mesh = this.ballMeshes.get(b.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.ballGeo, this.matBall);
        mesh.castShadow = true;
        this.ballMeshes.set(b.id, mesh);
        this.ballsLayer.add(mesh);
      }
      mesh.position.copy(this.normToBoardPos(b.x, b.y, 0.145));
    }
  }

  public getCameraWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    const localPos = new THREE.Vector3(0, 2.15, 3.85);
    const localLook = new THREE.Vector3(0, 1.98, 0.05);
    return {
      pos: localPos.applyMatrix4(this.group.matrixWorld),
      lookAt: localLook.applyMatrix4(this.group.matrixWorld),
    };
  }

  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const localStand = new THREE.Vector3(0, 0, 2.85);
    const worldPos = localStand.applyMatrix4(this.group.matrixWorld);
    const rotY = this.group.rotation.y;
    return {
      pos: worldPos,
      facingYaw: rotY + Math.PI,
      cameraYaw: rotY,
    };
  }

  public update(elapsed: number, dt: number): void {
    for (const pg of this.penguins) {
      pg.update(elapsed, dt);
    }

    // Gentle hover bob on drop chevron
    this.dropChevron.position.y =
      BOARD_BOTTOM_Y + BOARD_SPAN_Y + 0.09 + Math.sin(elapsed * 4.2) * 0.025;

    // Decay peg impact flashes
    for (const pv of this.pegVisuals.values()) {
      if (pv.flash > 0) {
        pv.flash = Math.max(0, pv.flash - dt * 4.2);
        const f = pv.flash;
        pv.mat.emissive.setHex(f > 0.25 ? 0xfbbf24 : 0x38bdf8);
        pv.mat.emissiveIntensity = 0.35 + f * 2.2;
        pv.mesh.scale.setScalar(1 + f * 0.32);
      }
    }

    // Decay slot bounces
    for (const sv of this.slotVisuals) {
      if (sv.bounce > 0) {
        sv.bounce = Math.max(0, sv.bounce - dt * 3.8);
        const dip = Math.sin(sv.bounce * Math.PI) * 0.075;
        sv.mesh.position.y = sv.baseY - dip;
      }
    }
  }
}
