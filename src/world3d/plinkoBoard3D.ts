import * as THREE from 'three';
import {
  PlinkoBall,
  PlinkoLandingResult,
  PlinkoPeg,
  PlinkoPegHitEvent,
} from '../plinko/plinkoEngine';
import { freezeStaticObject, makeMatrix, StaticMeshBatcher } from './geometryUtils';
import { PenguinModel } from './penguinModel';

const BOARD_HALF_W = 1.56;
const BOARD_BOTTOM_Y = 0.65;
const BOARD_SPAN_Y = 2.52;
const BOARD_TILT_X = -0.14;

export interface Plinko3DAudioHooks {
  onPegHit?: (row: number, totalRows: number) => void;
  onWin?: (tier: 'small' | 'big' | 'jackpot') => void;
  onLose?: () => void;
}

let cachedPlinkoMarquee: THREE.CanvasTexture | null = null;
const slotFrontMatCache = new Map<string, THREE.MeshStandardMaterial>();
const sharedSlotSideMat = new THREE.MeshStandardMaterial({ color: 0x0f2940, roughness: 0.4 });
const sharedSlotTopMat = new THREE.MeshStandardMaterial({
  color: 0xe5b14a,
  roughness: 0.3,
  metalness: 0.7,
});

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

function getSlotFrontMaterial(mult: number): THREE.MeshStandardMaterial {
  const key = String(mult);
  const cached = slotFrontMatCache.get(key);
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
  const label = `${mult}×`;
  ctx.font =
    label.length >= 4
      ? 'bold 34px "JetBrains Mono", monospace'
      : 'bold 42px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 64, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.25,
    metalness: 0.15,
  });
  slotFrontMatCache.set(key, mat);
  return mat;
}

interface PegData {
  instanceIndex: number;
  x: number;
  y: number;
  z: number;
  flash: number;
}

interface SlotVisual {
  mesh: THREE.Mesh;
  baseY: number;
  bounce: number;
}

const PEG_BASE_COLOR = new THREE.Color(0xcbeaff);
const PEG_FLASH_COLOR = new THREE.Color(0xffcf40);
const _tempColor = new THREE.Color();
const _tempMatrix = new THREE.Matrix4();
const _tempScale = new THREE.Vector3();
const _tempPos = new THREE.Vector3();
const _tempQuat = new THREE.Quaternion();

export class PlinkoBoard3D {
  public readonly group = new THREE.Group();
  public readonly dropHitMesh: THREE.Mesh;

  private readonly boardPivot = new THREE.Group();
  private readonly pegsLayer = new THREE.Group();
  private readonly slotsLayer = new THREE.Group();
  private readonly ballsLayer = new THREE.Group();
  private readonly dropChevron: THREE.Mesh;

  private pegInstancedMesh: THREE.InstancedMesh | null = null;
  private pegGeo: THREE.BufferGeometry | null = null;
  private readonly pegMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x2277aa,
    emissiveIntensity: 0.42,
    roughness: 0.2,
    metalness: 0.65,
  });
  private readonly pegDataById = new Map<number, PegData>();
  private readonly flashingPegs = new Set<PegData>();

  private slotGeo: THREE.BufferGeometry | null = null;
  private readonly slotVisuals: SlotVisual[] = [];
  private readonly bouncingSlots = new Set<SlotVisual>();

  private ballInstancedMesh: THREE.InstancedMesh | null = null;
  private ballInstanceCapacity = 64;
  private readonly penguins: PenguinModel[] = [];
  private readonly npcChairLocalPositions: THREE.Vector3[] = [
    new THREE.Vector3(-2.35, 0, 0.55),
    new THREE.Vector3(2.35, 0, 0.55),
  ];
  private readonly npcSeatMeta: Array<{ seatIndex: number; seatLabel: string; npcName: string; occupied: boolean }> = [
    { seatIndex: 0, seatLabel: 'Silla Izq.', npcName: 'Sir Reginald', occupied: true },
    { seatIndex: 1, seatLabel: 'Silla Der.', npcName: 'Lady Frost', occupied: true },
  ];
  private readonly audio: Plinko3DAudioHooks;

  private currentRows = 12;
  private ballGeo = new THREE.SphereGeometry(0.055, 12, 10);
  private readonly matBall = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.72,
    roughness: 0.14,
    metalness: 0.45,
  });

  // Cached world camera / stand positions (avoids per-frame updateMatrixWorld + Vector3 churn)
  private cachedCamWorld: { pos: THREE.Vector3; lookAt: THREE.Vector3 } | null = null;
  private readonly tempLocalVec = new THREE.Vector3();

  constructor(audio: Plinko3DAudioHooks = {}) {
    this.audio = audio;

    this.boardPivot.rotation.x = BOARD_TILT_X;
    this.group.add(this.boardPivot);

    this.buildFrame();

    this.boardPivot.add(this.pegsLayer, this.slotsLayer, this.ballsLayer);

    // Interactive invisible top drop lane plane
    this.dropHitMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD_HALF_W * 1.4, 0.72),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.dropHitMesh.position.set(0, BOARD_BOTTOM_Y + BOARD_SPAN_Y - 0.1, 0.16);
    freezeStaticObject(this.dropHitMesh);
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

    // Host Penguin (left) & Spectator Penguin (right) seated on luxury velvet chairs
    const host = new PenguinModel('tophat', 0.5, 0.96, false);
    host.group.position.set(-2.35, 0.44, 0.55);
    host.group.rotation.y = 0.42;
    const spectator = new PenguinModel('monocle', 2.1, 0.94, false);
    spectator.group.position.set(2.35, 0.44, 0.55);
    spectator.group.rotation.y = -0.42;
    this.penguins.push(host, spectator);
    this.group.add(host.group, spectator.group);
  }

  public getNpcSeats(): Array<{ seatIndex: number; seatLabel: string; npcName: string; occupied: boolean }> {
    return this.npcSeatMeta.map((s) => ({ ...s }));
  }

  public setNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    const meta = this.npcSeatMeta[seatIndex];
    const pg = this.penguins[seatIndex];
    if (!meta || !pg || meta.occupied === occupied) return false;
    meta.occupied = occupied;
    pg.setOccupied(occupied);
    return true;
  }

  public getNpcChairWorldPositions(): Array<{ seatIndex: number; seatLabel: string; npcName: string; occupied: boolean; worldPos: THREE.Vector3 }> {
    this.group.updateMatrixWorld(true);
    return this.npcSeatMeta.map((meta, idx) => ({
      seatIndex: meta.seatIndex,
      seatLabel: meta.seatLabel,
      npcName: meta.npcName,
      occupied: meta.occupied,
      worldPos: this.npcChairLocalPositions[idx].clone().applyMatrix4(this.group.matrixWorld),
    }));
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
    const matNeon = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // Lower pedestal base
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.58, 0.65), matWood);
    base.position.set(0, 0.29, -0.05);
    base.receiveShadow = true;
    freezeStaticObject(base);
    this.group.add(base);

    // Batch static board frame elements by material
    const batcher = new StaticMeshBatcher();

    const backGeo = new THREE.BoxGeometry(3.56, 3.02, 0.14);
    batcher.add(backGeo, matFrostBack, makeMatrix(0, 1.98, 0), false, false);
    backGeo.dispose();

    const pillarGeo = new THREE.BoxGeometry(0.14, 3.16, 0.24);
    const neonGeo = new THREE.BoxGeometry(0.036, 2.95, 0.04);
    for (const side of [-1, 1]) {
      batcher.add(pillarGeo, matGold, makeMatrix(side * 1.82, 1.98, 0.04));
      batcher.add(neonGeo, matNeon, makeMatrix(side * 1.72, 1.98, 0.12));
    }
    pillarGeo.dispose();
    neonGeo.dispose();

    const marqueeBoxGeo = new THREE.BoxGeometry(3.78, 0.56, 0.26);
    batcher.add(marqueeBoxGeo, matGold, makeMatrix(0, 3.68, 0.04));
    marqueeBoxGeo.dispose();

    batcher.buildInto(this.boardPivot);

    const marqueeFace = new THREE.Mesh(
      new THREE.PlaneGeometry(3.58, 0.46),
      new THREE.MeshStandardMaterial({
        map: getPlinkoMarqueeTexture(),
        emissive: 0x38bdf8,
        emissiveIntensity: 0.22,
        roughness: 0.22,
      })
    );
    marqueeFace.position.set(0, 3.68, 0.175);
    freezeStaticObject(marqueeFace);
    this.boardPivot.add(marqueeFace);

    // 2 Luxury Velvet Chairs for Plinko NPCs
    const matVelvet = new THREE.MeshStandardMaterial({
      color: 0x0f2e42,
      roughness: 0.78,
      metalness: 0.06,
    });
    const chairYaws = [0.42, -0.42];
    this.npcChairLocalPositions.forEach((pos, idx) => {
      const chair = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.14, 0.48, 12), matGold);
      ped.position.y = 0.24;
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.38, 0.14, 16), matVelvet);
      cushion.position.y = 0.52;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.62, 0.12), matVelvet);
      back.position.set(0, 0.86, -0.32);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.14), matGold);
      trim.position.set(0, 1.19, -0.32);
      chair.add(ped, cushion, back, trim);
      chair.position.copy(pos);
      chair.rotation.y = chairYaws[idx];
      this.group.add(chair);
    });
  }

  public setDropIndicatorX(dropXNorm: number): void {
    const clamped = Math.max(-0.22, Math.min(0.22, dropXNorm));
    this.dropChevron.position.x = clamped * BOARD_HALF_W;
  }

  public worldPointToDropNormX(worldPoint: THREE.Vector3): number {
    this.tempLocalVec.copy(worldPoint);
    this.boardPivot.worldToLocal(this.tempLocalVec);
    return Math.max(-0.22, Math.min(0.22, this.tempLocalVec.x / BOARD_HALF_W));
  }

  public rebuildLayout(
    pegs: PlinkoPeg[],
    multipliers: number[],
    pegRadiusNorm: number,
    ballRadiusNorm: number
  ): void {
    this.currentRows = multipliers.length - 1;

    // Dispose old instanced pegs cleanly
    if (this.pegInstancedMesh) {
      this.pegsLayer.remove(this.pegInstancedMesh);
      this.pegInstancedMesh.dispose();
      this.pegInstancedMesh = null;
    }
    if (this.pegGeo) {
      this.pegGeo.dispose();
      this.pegGeo = null;
    }
    this.pegDataById.clear();
    this.flashingPegs.clear();

    // Dispose old slots cleanly
    while (this.slotsLayer.children.length > 0) {
      this.slotsLayer.remove(this.slotsLayer.children[0]);
    }
    if (this.slotGeo) {
      this.slotGeo.dispose();
      this.slotGeo = null;
    }
    this.slotVisuals.length = 0;
    this.bouncingSlots.clear();

    // Update ball sphere geometry size to match physics collision radius & rebuild instanced pool
    if (this.ballInstancedMesh) {
      this.ballsLayer.remove(this.ballInstancedMesh);
      this.ballInstancedMesh.dispose();
      this.ballInstancedMesh = null;
    }
    this.ballGeo.dispose();
    this.ballGeo = new THREE.SphereGeometry(
      Math.max(0.028, ballRadiusNorm * BOARD_HALF_W * 1.02),
      12,
      10
    );
    this.ensureBallInstancedMesh(this.ballInstanceCapacity);

    // Build ALL 3D Pegs as a SINGLE InstancedMesh (1 draw call instead of up to 152!)
    const pegR = Math.max(0.022, pegRadiusNorm * BOARD_HALF_W * 1.05);
    this.pegGeo = new THREE.CylinderGeometry(pegR, pegR * 1.15, 0.13, 10);
    this.pegGeo.rotateX(Math.PI / 2);

    const instPegs = new THREE.InstancedMesh(this.pegGeo, this.pegMat, pegs.length);
    for (let i = 0; i < pegs.length; i++) {
      const p = pegs[i];
      const px = p.x * BOARD_HALF_W;
      const py = BOARD_BOTTOM_Y + p.y * BOARD_SPAN_Y;
      const pz = 0.11;
      _tempMatrix.makeTranslation(px, py, pz);
      instPegs.setMatrixAt(i, _tempMatrix);
      instPegs.setColorAt(i, PEG_BASE_COLOR);
      this.pegDataById.set(p.id, { instanceIndex: i, x: px, y: py, z: pz, flash: 0 });
    }
    instPegs.instanceMatrix.needsUpdate = true;
    if (instPegs.instanceColor) instPegs.instanceColor.needsUpdate = true;
    instPegs.computeBoundingSphere();
    this.pegInstancedMesh = instPegs;
    this.pegsLayer.add(instPegs);

    // Build 3D Multiplier Slots sharing geometry and side/top materials
    const slotCount = multipliers.length;
    const totalW = 1.84 * BOARD_HALF_W;
    const slotW = totalW / slotCount;
    const slotBaseY = BOARD_BOTTOM_Y + 0.08;

    this.slotGeo = new THREE.BoxGeometry(slotW * 0.9, 0.24, 0.16);

    multipliers.forEach((mult, idx) => {
      const sx = -totalW / 2 + (idx + 0.5) * slotW;
      const box = new THREE.Mesh(this.slotGeo!, [
        sharedSlotSideMat,
        sharedSlotSideMat,
        sharedSlotTopMat,
        sharedSlotSideMat,
        getSlotFrontMaterial(mult),
        sharedSlotSideMat,
      ]);
      box.position.set(sx, slotBaseY, 0.12);
      this.slotsLayer.add(box);
      this.slotVisuals.push({ mesh: box, baseY: slotBaseY, bounce: 0 });
    });
  }

  private ensureBallInstancedMesh(requiredCount: number): THREE.InstancedMesh {
    if (this.ballInstancedMesh && requiredCount <= this.ballInstanceCapacity) {
      return this.ballInstancedMesh;
    }
    if (this.ballInstancedMesh) {
      this.ballsLayer.remove(this.ballInstancedMesh);
      this.ballInstancedMesh.dispose();
    }
    while (this.ballInstanceCapacity < requiredCount) {
      this.ballInstanceCapacity *= 2;
    }
    const inst = new THREE.InstancedMesh(this.ballGeo, this.matBall, this.ballInstanceCapacity);
    inst.frustumCulled = false;
    inst.count = 0;
    inst.visible = false;
    this.ballInstancedMesh = inst;
    this.ballsLayer.add(inst);
    return inst;
  }

  public syncBallsAndEvents(
    activeBalls: PlinkoBall[],
    pegHits: PlinkoPegHitEvent[],
    landings: PlinkoLandingResult[],
    playAudio: boolean
  ): void {
    // 1. Trigger peg flashes & sound
    for (const hit of pegHits) {
      const pv = this.pegDataById.get(hit.pegId);
      if (pv) {
        pv.flash = 1;
        this.flashingPegs.add(pv);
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
        this.bouncingSlots.add(sv);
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

    // 3. Sync 3D balls via a single InstancedMesh (1 draw call, zero per-frame allocations)
    const count = activeBalls.length;
    if (count === 0) {
      if (this.ballInstancedMesh) {
        this.ballInstancedMesh.count = 0;
        this.ballInstancedMesh.visible = false;
      }
    } else {
      const inst = this.ensureBallInstancedMesh(count);
      inst.visible = true;
      inst.count = count;
      for (let i = 0; i < count; i++) {
        const b = activeBalls[i];
        _tempMatrix.makeTranslation(
          b.x * BOARD_HALF_W,
          BOARD_BOTTOM_Y + b.y * BOARD_SPAN_Y,
          0.145
        );
        inst.setMatrixAt(i, _tempMatrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    }

    // Track falling balls with host & spectator gaze
    if (activeBalls.length > 0) {
      const lead = activeBalls[0];
      const pitch = THREE.MathUtils.clamp((0.55 - lead.y) * 0.45, -0.2, 0.24);
      this.penguins[0]?.setLookTarget(THREE.MathUtils.clamp(0.28 + lead.x * 0.2, -0.5, 0.5), pitch);
      this.penguins[1]?.setLookTarget(THREE.MathUtils.clamp(-0.28 + lead.x * 0.2, -0.5, 0.5), pitch);
    } else {
      this.penguins[0]?.setLookTarget(0.18, 0.02);
      this.penguins[1]?.setLookTarget(-0.18, 0.02);
    }
  }

  public getCameraWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    if (!this.cachedCamWorld) {
      this.group.updateMatrixWorld(true);
      this.cachedCamWorld = {
        pos: new THREE.Vector3(0, 2.15, 3.85).applyMatrix4(this.group.matrixWorld),
        lookAt: new THREE.Vector3(0, 1.98, 0.05).applyMatrix4(this.group.matrixWorld),
      };
    }
    return this.cachedCamWorld;
  }

  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const worldPos = new THREE.Vector3(0, 0, 2.85).applyMatrix4(this.group.matrixWorld);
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

    this.dropChevron.position.y =
      BOARD_BOTTOM_Y + BOARD_SPAN_Y + 0.09 + Math.sin(elapsed * 4.2) * 0.025;

    // Only update instanced pegs that are actively flashing (0 work when idle!)
    if (this.flashingPegs.size > 0 && this.pegInstancedMesh) {
      for (const pv of this.flashingPegs) {
        pv.flash = Math.max(0, pv.flash - dt * 4.2);
        const f = pv.flash;
        const s = 1 + f * 0.32;
        _tempPos.set(pv.x, pv.y, pv.z);
        _tempScale.set(s, s, s);
        _tempMatrix.compose(_tempPos, _tempQuat, _tempScale);
        this.pegInstancedMesh.setMatrixAt(pv.instanceIndex, _tempMatrix);
        _tempColor.copy(PEG_BASE_COLOR).lerp(PEG_FLASH_COLOR, f);
        this.pegInstancedMesh.setColorAt(pv.instanceIndex, _tempColor);
        if (f <= 0) {
          this.flashingPegs.delete(pv);
        }
      }
      this.pegInstancedMesh.instanceMatrix.needsUpdate = true;
      if (this.pegInstancedMesh.instanceColor) {
        this.pegInstancedMesh.instanceColor.needsUpdate = true;
      }
    }

    // Only update slots that are actively bouncing
    if (this.bouncingSlots.size > 0) {
      for (const sv of this.bouncingSlots) {
        sv.bounce = Math.max(0, sv.bounce - dt * 3.8);
        const dip = Math.sin(sv.bounce * Math.PI) * 0.075;
        sv.mesh.position.y = sv.baseY - dip;
        if (sv.bounce <= 0) {
          sv.mesh.position.y = sv.baseY;
          this.bouncingSlots.delete(sv);
        }
      }
    }
  }
}
