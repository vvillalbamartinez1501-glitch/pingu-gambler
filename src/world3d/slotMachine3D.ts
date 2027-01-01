import * as THREE from 'three';
import {
  REEL_STRIP_LENGTH,
  REEL_STRIPS,
  SLOT_SYMBOLS,
  SpinOutcome,
  WinTier,
} from '../slots/slotsEngine';
import { freezeStaticObject, makeMatrix, StaticMeshBatcher } from './geometryUtils';

// Shared materials & coin geometry across all 3 Glacial Slots cabinets
const sharedSlotChassisMat = new THREE.MeshStandardMaterial({
  color: 0x102132,
  roughness: 0.36,
  metalness: 0.45,
});
const sharedSlotChromeMat = new THREE.MeshStandardMaterial({
  color: 0xcbd5e1,
  roughness: 0.2,
  metalness: 0.88,
});
const sharedSlotGoldMat = new THREE.MeshStandardMaterial({
  color: 0xe5b14a,
  roughness: 0.24,
  metalness: 0.86,
});
const sharedSlotIcePanelMat = new THREE.MeshStandardMaterial({
  color: 0x164e63,
  roughness: 0.25,
  metalness: 0.3,
});
const sharedSlotBackMat = new THREE.MeshBasicMaterial({ color: 0x05101a });
const sharedSlotDimRowMat = new THREE.MeshBasicMaterial({
  color: 0x04101d,
  transparent: true,
  opacity: 0.44,
  depthWrite: false,
});
const sharedSlotDividerMat = new THREE.MeshBasicMaterial({
  color: 0x0b2236,
  transparent: true,
  opacity: 0.65,
});
const sharedSlotGlassMat = new THREE.MeshStandardMaterial({
  color: 0xe0f2fe,
  roughness: 0.06,
  metalness: 0.2,
  transparent: true,
  opacity: 0.12,
});
const sharedSlotKnobMat = new THREE.MeshStandardMaterial({
  color: 0xe11d48,
  emissive: 0x9f1239,
  emissiveIntensity: 0.45,
  roughness: 0.14,
  metalness: 0.3,
});
const sharedSlotCoinGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.014, 10);
const sharedSlotGoldCoinMat = new THREE.MeshStandardMaterial({
  color: 0xfbbf24,
  roughness: 0.2,
  metalness: 0.88,
});
const sharedSlotIceCoinMat = new THREE.MeshStandardMaterial({
  color: 0x7dd3fc,
  roughness: 0.18,
  metalness: 0.72,
});

const REEL_RADIUS = 0.36;
const SLICE_ANGLE = (Math.PI * 2) / REEL_STRIP_LENGTH;

const sharedReelGeo = (() => {
  const g = new THREE.CylinderGeometry(REEL_RADIUS, REEL_RADIUS, 0.25, 28, 1, true);
  g.rotateZ(Math.PI / 2);
  return g;
})();

const sharedReelMats: (THREE.MeshStandardMaterial | null)[] = [null, null, null];
let sharedMarqueeFaceMat: THREE.MeshStandardMaterial | null = null;

export interface SlotMachineAudioHooks {
  onLeverPull?: () => void;
  onReelTick?: () => void;
  onReelStop?: (reelIndex: number) => void;
  onWin?: (tier: 'small' | 'big' | 'jackpot') => void;
  onCoinClatter?: (count: number) => void;
}

const cachedReelTextures: (THREE.CanvasTexture | null)[] = [null, null, null];
let cachedMarqueeTexture: THREE.CanvasTexture | null = null;

function getReelStripTexture(reelIndex: number): THREE.CanvasTexture {
  const cached = cachedReelTextures[reelIndex];
  if (cached) return cached;

  const strip = REEL_STRIPS[reelIndex];
  const sliceW = 160;
  const w = sliceW * strip.length;
  const h = 240;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  strip.forEach((symIdx, i) => {
    const sym = SLOT_SYMBOLS[symIdx];
    const x0 = i * sliceW;

    // Subtle frosted ivory-ice tile background
    const grad = ctx.createLinearGradient(x0, 0, x0 + sliceW, h);
    grad.addColorStop(0, '#f8fbff');
    grad.addColorStop(0.5, '#e2f1fc');
    grad.addColorStop(1, '#cbe5f7');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, sliceW, h);

    // Tile border lines between rows
    ctx.strokeStyle = 'rgba(15, 42, 66, 0.28)';
    ctx.lineWidth = 4;
    ctx.strokeRect(x0 + 2, 4, sliceW - 4, h - 8);

    // Colored medallion behind glyph
    ctx.save();
    ctx.translate(x0 + sliceW / 2, h / 2);
    // Rotate -90 deg so after cylinder rotateZ(PI/2), symbols stand upright facing +Z
    ctx.rotate(-Math.PI / 2);

    ctx.fillStyle = sym.bgColor;
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = sym.accentColor;
    ctx.lineWidth = 5.5;
    ctx.stroke();

    // Symbol glyph
    ctx.fillStyle = sym.id === 'seven' ? '#fb7185' : '#ffffff';
    ctx.font = sym.id === 'seven' ? 'bold 84px Georgia, serif' : '70px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sym.glyph, 0, 4);

    // Tiny crown accent on King Penguin
    if (sym.id === 'king_penguin') {
      ctx.font = '28px sans-serif';
      ctx.fillText('👑', 0, -40);
    }

    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedReelTextures[reelIndex] = tex;
  return tex;
}

function getMarqueeTexture(): THREE.CanvasTexture {
  if (cachedMarqueeTexture) return cachedMarqueeTexture;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 512, 160);
  bg.addColorStop(0, '#092238');
  bg.addColorStop(0.5, '#0f3d59');
  bg.addColorStop(1, '#081b2c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 46px Cinzel, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GLACIAL SLOTS', 256, 64);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = 'bold 19px Inter, sans-serif';
  ctx.fillText('❄  3×3 · FILA CENTRAL · JACKPOT ×100  ❄', 256, 118);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedMarqueeTexture = tex;
  return tex;
}

interface ReelAnim {
  mesh: THREE.Mesh;
  angle: number;
  startAngle: number;
  targetAngle: number;
  elapsed: number;
  duration: number;
  spinning: boolean;
  stopped: boolean;
}

interface TrayCoin {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  life: number;
}

export class SlotMachine3D {
  public readonly group = new THREE.Group();
  public readonly leverHitTargets: THREE.Object3D[] = [];

  private readonly audio: SlotMachineAudioHooks;
  private readonly reels: ReelAnim[] = [];
  private readonly leverPivot = new THREE.Group();
  private readonly ledMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly topperBulbMat: THREE.MeshStandardMaterial;
  private readonly paylineFrameMat: THREE.MeshStandardMaterial;
  private readonly coinGroup = new THREE.Group();
  private readonly coins: TrayCoin[] = [];

  private leverAnimProgress = 1; // 1 = idle/rest
  private leverPulling = false;
  private spinActive = false;
  private pendingOutcome: SpinOutcome | null = null;
  private onSpinFinishedCallback: ((outcome: SpinOutcome) => void) | null = null;
  private tickAccumulator = 0;
  private winFlashTimer = 0;
  private currentWinTier: WinTier = 'none';
  private cameraShakeIntensity = 0;

  constructor(audio: SlotMachineAudioHooks = {}, isInteractive = true) {
    this.audio = audio;

    this.topperBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.8,
      roughness: 0.15,
    });

    this.paylineFrameMat = new THREE.MeshStandardMaterial({
      color: 0xfde047,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.7,
    });

    // Batch all static cabinet parts by material
    const batcher = new StaticMeshBatcher();

    const baseGeo = new THREE.BoxGeometry(1.22, 0.92, 0.86);
    batcher.add(baseGeo, sharedSlotChassisMat, makeMatrix(0, 0.46, 0));
    baseGeo.dispose();

    const upperGeo = new THREE.BoxGeometry(1.18, 1.12, 0.76);
    batcher.add(upperGeo, sharedSlotChassisMat, makeMatrix(0, 1.48, -0.04));
    upperGeo.dispose();

    const panelGeo = new THREE.BoxGeometry(0.05, 1.75, 0.66);
    for (const side of [-1, 1]) {
      batcher.add(panelGeo, sharedSlotIcePanelMat, makeMatrix(side * 0.61, 1.05, -0.03));

      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.1,
        roughness: 0.2,
      });
      this.ledMaterials.push(ledMat);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.62, 0.04), ledMat);
      rail.position.set(side * 0.59, 1.24, 0.36);
      freezeStaticObject(rail);
      this.group.add(rail);
    }
    panelGeo.dispose();

    const marqueeBoxGeo = new THREE.BoxGeometry(1.22, 0.36, 0.78);
    batcher.add(marqueeBoxGeo, sharedSlotGoldMat, makeMatrix(0, 2.22, -0.03));
    marqueeBoxGeo.dispose();

    // 4-piece hollow bezel framing the 3x3 reel window (unobstructed depth for all 3 rows)
    const bezelTopBottomGeo = new THREE.BoxGeometry(1.04, 0.06, 0.13);
    batcher.add(bezelTopBottomGeo, sharedSlotGoldMat, makeMatrix(0, 1.54 + 0.26, 0.4));
    batcher.add(bezelTopBottomGeo, sharedSlotGoldMat, makeMatrix(0, 1.54 - 0.26, 0.4));
    bezelTopBottomGeo.dispose();

    const bezelSideGeo = new THREE.BoxGeometry(0.07, 0.58, 0.13);
    batcher.add(bezelSideGeo, sharedSlotGoldMat, makeMatrix(-0.485, 1.54, 0.4));
    batcher.add(bezelSideGeo, sharedSlotGoldMat, makeMatrix(0.485, 1.54, 0.4));
    bezelSideGeo.dispose();

    // Golden arrows pointing directly at the middle row
    const arrowGeo = new THREE.ConeGeometry(0.038, 0.08, 4);
    batcher.add(arrowGeo, sharedSlotGoldMat, makeMatrix(-0.455, 1.54, 0.47, 0, 0, -Math.PI / 2));
    batcher.add(arrowGeo, sharedSlotGoldMat, makeMatrix(0.455, 1.54, 0.47, 0, 0, Math.PI / 2));
    arrowGeo.dispose();

    const deckGeo = new THREE.BoxGeometry(1.16, 0.16, 0.34);
    batcher.add(deckGeo, sharedSlotChromeMat, makeMatrix(0, 1.0, 0.44, 0.24, 0, 0));
    deckGeo.dispose();

    const trayBackGeo = new THREE.BoxGeometry(0.94, 0.14, 0.26);
    batcher.add(trayBackGeo, sharedSlotChromeMat, makeMatrix(0, 0.54, 0.44));
    trayBackGeo.dispose();

    const trayLipGeo = new THREE.BoxGeometry(0.94, 0.09, 0.04);
    batcher.add(trayLipGeo, sharedSlotGoldMat, makeMatrix(0, 0.6, 0.56));
    trayLipGeo.dispose();

    batcher.buildInto(this.group);

    if (!sharedMarqueeFaceMat) {
      sharedMarqueeFaceMat = new THREE.MeshStandardMaterial({
        map: getMarqueeTexture(),
        emissive: 0x38bdf8,
        emissiveIntensity: 0.25,
        roughness: 0.25,
      });
    }
    const marqueeFace = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.3), sharedMarqueeFaceMat);
    marqueeFace.position.set(0, 2.22, 0.366);
    freezeStaticObject(marqueeFace);
    this.group.add(marqueeFace);

    const topperDome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.22, 14),
      this.topperBulbMat
    );
    topperDome.position.set(0, 2.51, 0);
    freezeStaticObject(topperDome);
    this.group.add(topperDome);

    // Dark recessed backing behind the 3x3 reels
    const windowBack = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.48), sharedSlotBackMat);
    windowBack.position.set(0, 1.54, 0.345);
    freezeStaticObject(windowBack);
    this.group.add(windowBack);

    // 3x3 Reels (3 columns, each showing top, middle, and bottom rows cleanly)
    const reelXs = [-0.29, 0, 0.29];
    reelXs.forEach((rx, idx) => {
      if (!sharedReelMats[idx]) {
        sharedReelMats[idx] = new THREE.MeshStandardMaterial({
          map: getReelStripTexture(idx),
          roughness: 0.28,
          metalness: 0.08,
        });
      }

      const reelMesh = new THREE.Mesh(sharedReelGeo, sharedReelMats[idx]!);
      reelMesh.position.set(rx, 1.54, 0.08);
      const initAngle = (idx * 2 + 0.5) * SLICE_ANGLE;
      reelMesh.rotation.x = initAngle;
      this.group.add(reelMesh);

      this.reels.push({
        mesh: reelMesh,
        angle: initAngle,
        startAngle: initAngle,
        targetAngle: initAngle,
        elapsed: 0,
        duration: 1,
        spinning: false,
        stopped: true,
      });
    });

    // Subtle vertical column dividers separating the 3 reels
    for (const dx of [-0.145, 0.145]) {
      const divider = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.46, 0.008), sharedSlotDividerMat);
      divider.position.set(dx, 1.54, 0.448);
      freezeStaticObject(divider);
      this.group.add(divider);
    }

    // Subtle dark visor strips over top & bottom rows so the active middle row pops out
    const dimStripGeo = new THREE.PlaneGeometry(0.9, 0.15);
    const topDim = new THREE.Mesh(dimStripGeo, sharedSlotDimRowMat);
    topDim.position.set(0, 1.54 + 0.156, 0.452);
    freezeStaticObject(topDim);
    const bottomDim = new THREE.Mesh(dimStripGeo, sharedSlotDimRowMat);
    bottomDim.position.set(0, 1.54 - 0.156, 0.452);
    freezeStaticObject(bottomDim);
    this.group.add(topDim, bottomDim);

    // Bright golden rails framing the active middle row (only row that counts)
    const paylineRailGeo = new THREE.BoxGeometry(0.9, 0.012, 0.012);
    const paylineTop = new THREE.Mesh(paylineRailGeo, this.paylineFrameMat);
    paylineTop.position.set(0, 1.54 + 0.081, 0.456);
    freezeStaticObject(paylineTop);
    const paylineBottom = new THREE.Mesh(paylineRailGeo, this.paylineFrameMat);
    paylineBottom.position.set(0, 1.54 - 0.081, 0.456);
    freezeStaticObject(paylineBottom);
    this.group.add(paylineTop, paylineBottom);

    // Front protective glass over the 3x3 window
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.48), sharedSlotGlassMat);
    glass.position.set(0, 1.54, 0.46);
    freezeStaticObject(glass);
    this.group.add(glass);

    // 3 chrome deck buttons as a single InstancedMesh
    const btnColors = [0x38bdf8, 0xf5b841, 0x10b981];
    const btnInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.055, 0.06, 0.04, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      btnColors.length
    );
    btnColors.forEach((c, i) => {
      btnInst.setMatrixAt(i, makeMatrix(-0.24 + i * 0.24, 1.08, 0.48, 0.24, 0, 0));
      btnInst.setColorAt(i, new THREE.Color(c));
    });
    btnInst.instanceMatrix.needsUpdate = true;
    if (btnInst.instanceColor) btnInst.instanceColor.needsUpdate = true;
    freezeStaticObject(btnInst);
    this.group.add(btnInst, this.coinGroup);

    // Articulated Physical 3D Side Lever (Right side)
    const leverHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.1, 0.12, 12),
      sharedSlotGoldMat
    );
    leverHub.rotation.z = Math.PI / 2;
    leverHub.position.set(0.64, 1.28, 0.05);
    freezeStaticObject(leverHub);
    this.group.add(leverHub);

    this.leverPivot.position.set(0.69, 1.28, 0.05);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.032, 0.62, 10),
      sharedSlotChromeMat
    );
    shaft.position.set(0.06, 0.28, 0);
    shaft.rotation.z = -0.14;
    freezeStaticObject(shaft);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), sharedSlotKnobMat);
    knob.position.set(0.1, 0.6, 0);
    freezeStaticObject(knob);
    this.leverPivot.add(shaft, knob);
    this.group.add(this.leverPivot);

    if (isInteractive) {
      this.leverHitTargets.push(shaft, knob, leverHub);
    }
  }

  public getCameraShakeOffset(out = new THREE.Vector3()): THREE.Vector3 {
    if (this.cameraShakeIntensity <= 0.001) {
      return out.set(0, 0, 0);
    }
    return out.set(
      (Math.random() - 0.5) * this.cameraShakeIntensity,
      (Math.random() - 0.5) * this.cameraShakeIntensity,
      0
    );
  }

  public startSpinAnimation(
    outcome: SpinOutcome,
    onFinished: (outcome: SpinOutcome) => void
  ): void {
    this.spinActive = true;
    this.pendingOutcome = outcome;
    this.onSpinFinishedCallback = onFinished;
    this.winFlashTimer = 0;
    this.currentWinTier = 'none';

    // Pull lever animation
    this.leverPulling = true;
    this.leverAnimProgress = 0;
    this.audio.onLeverPull?.();

    // Staggered durations — Reel 3 gets extra dramatic suspense when Reels 1 & 2 match on middle row
    const durations = [1.05, 1.65, outcome.isNearMiss ? 2.85 : 2.25];
    const extraSpins = [3, 5, outcome.isNearMiss ? 8 : 6];

    this.reels.forEach((reel, idx) => {
      const targetSymbolIdx = outcome.indices[idx];
      const strip = REEL_STRIPS[idx];
      const basePos = strip.indexOf(targetSymbolIdx);
      const stripPos = basePos >= 0 ? basePos : 0;
      const desiredMod = (stripPos + 0.5) * SLICE_ANGLE;
      const currentMod = ((reel.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      let delta = desiredMod - currentMod;
      if (delta <= 0) delta += Math.PI * 2;

      reel.startAngle = reel.angle;
      reel.targetAngle = reel.angle + delta + extraSpins[idx] * Math.PI * 2;
      reel.elapsed = 0;
      reel.duration = durations[idx];
      reel.spinning = true;
      reel.stopped = false;
    });
  }

  private spawnCoins(tier: WinTier): void {
    const count = tier === 'jackpot' ? 30 : tier === 'big' ? 16 : 8;
    this.audio.onCoinClatter?.(Math.min(12, Math.ceil(count * 0.6)));

    for (let i = 0; i < count; i++) {
      const mat = i % 3 === 0 ? sharedSlotIceCoinMat : sharedSlotGoldCoinMat;
      const mesh = new THREE.Mesh(sharedSlotCoinGeo, mat);
      mesh.position.set(
        (Math.random() - 0.5) * 0.5,
        0.72 + Math.random() * 0.14,
        0.38
      );
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      this.coinGroup.add(mesh);

      this.coins.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.1,
          0.9 + Math.random() * 1.4,
          0.45 + Math.random() * 0.65
        ),
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10
        ),
        life: 3.4 + Math.random() * 1.2,
      });
    }
  }

  public update(elapsed: number, dt: number): void {
    // 1. Lever pull & bounce-back animation
    if (this.leverPulling) {
      this.leverAnimProgress = Math.min(1, this.leverAnimProgress + dt / 0.58);
      const t = this.leverAnimProgress;
      let angleX = 0;
      if (t < 0.42) {
        const p = t / 0.42;
        angleX = Math.sin(p * Math.PI * 0.5) * 1.15;
      } else {
        const p = (t - 0.42) / 0.58;
        angleX =
          1.15 * Math.cos(p * Math.PI * 0.5) * (1 - p * 0.2) -
          Math.sin(p * Math.PI * 2) * 0.08 * (1 - p);
      }
      this.leverPivot.rotation.x = Math.max(-0.12, angleX);
      if (t >= 1) {
        this.leverPulling = false;
        this.leverPivot.rotation.x = 0;
      }
    }

    // 2. Reels staggered spin & braking
    let anySpinning = false;
    for (let i = 0; i < this.reels.length; i++) {
      const r = this.reels[i];
      if (!r.spinning) continue;
      anySpinning = true;
      r.elapsed += dt;
      const t = Math.min(1, r.elapsed / r.duration);

      let eased: number;
      if (t < 0.92) {
        const u = t / 0.92;
        eased = 1 - Math.pow(1 - u, 3);
      } else {
        const u = (t - 0.92) / 0.08;
        eased = 1 + Math.sin(u * Math.PI) * 0.008;
      }

      r.angle = THREE.MathUtils.lerp(r.startAngle, r.targetAngle, eased);
      r.mesh.rotation.x = r.angle;

      if (t >= 1 && !r.stopped) {
        r.stopped = true;
        r.spinning = false;
        r.angle = r.targetAngle;
        r.mesh.rotation.x = r.angle;
        this.audio.onReelStop?.(i);
      }
    }

    // Rhythmic reel click while spinning
    if (anySpinning) {
      this.tickAccumulator += dt;
      if (this.tickAccumulator >= 0.095) {
        this.tickAccumulator = 0;
        this.audio.onReelTick?.();
      }
    }

    // Trigger payout when all 3 reels have locked in
    if (this.spinActive && !anySpinning && this.pendingOutcome) {
      const outcome = this.pendingOutcome;
      this.spinActive = false;
      this.pendingOutcome = null;

      if (outcome.tier !== 'none') {
        this.currentWinTier = outcome.tier;
        this.winFlashTimer = outcome.tier === 'jackpot' ? 4.2 : 2.6;
        this.audio.onWin?.(outcome.tier);
        this.spawnCoins(outcome.tier);
        if (outcome.tier === 'jackpot') {
          this.cameraShakeIntensity = 0.055;
        } else if (outcome.tier === 'big') {
          this.cameraShakeIntensity = 0.028;
        }
      }

      const cb = this.onSpinFinishedCallback;
      this.onSpinFinishedCallback = null;
      cb?.(outcome);
    }

    // 3. Decay camera shake
    if (this.cameraShakeIntensity > 0) {
      this.cameraShakeIntensity = Math.max(0, this.cameraShakeIntensity - dt * 0.075);
    }

    // 4. LED, Topper Dome & Middle-Row Payline lighting states
    if (this.winFlashTimer > 0) {
      this.winFlashTimer -= dt;
      const flash = Math.sin(elapsed * 22) > 0;
      this.topperBulbMat.emissive.setHex(flash ? 0xfbbf24 : 0x38bdf8);
      this.topperBulbMat.emissiveIntensity = flash ? 3.2 : 1.4;
      this.paylineFrameMat.emissive.setHex(flash ? 0xfef08a : 0xf59e0b);
      this.paylineFrameMat.emissiveIntensity = flash ? 2.8 : 1.1;
      this.ledMaterials.forEach((m, i) => {
        const alt = (flash && i === 0) || (!flash && i === 1);
        m.emissive.setHex(alt ? 0xf5b841 : 0x38bdf8);
        m.emissiveIntensity = this.currentWinTier === 'jackpot' ? 2.6 : 1.8;
      });
    } else if (this.spinActive) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 14);
      this.topperBulbMat.emissive.setHex(0xf59e0b);
      this.topperBulbMat.emissiveIntensity = 1.1 + pulse * 1.1;
      this.paylineFrameMat.emissive.setHex(0xf59e0b);
      this.paylineFrameMat.emissiveIntensity = 0.65 + pulse * 0.65;
      this.ledMaterials.forEach((m, i) => {
        m.emissive.setHex(i === 0 ? 0xf5b841 : 0x38bdf8);
        m.emissiveIntensity = 0.9 + pulse * 1.0;
      });
    } else {
      const breathe = 0.5 + 0.5 * Math.sin(elapsed * 2.4);
      this.topperBulbMat.emissive.setHex(0xf59e0b);
      this.topperBulbMat.emissiveIntensity = 0.55 + breathe * 0.35;
      this.paylineFrameMat.emissive.setHex(0xf59e0b);
      this.paylineFrameMat.emissiveIntensity = 0.65 + breathe * 0.3;
      this.ledMaterials.forEach((m) => {
        m.emissive.setHex(0x38bdf8);
        m.emissiveIntensity = 0.65 + breathe * 0.5;
      });
    }

    // 5. Physical bouncing coins in payout tray
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life -= dt;
      c.vel.y -= 6.8 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rotSpeed.x * dt;
      c.mesh.rotation.y += c.rotSpeed.y * dt;
      c.mesh.rotation.z += c.rotSpeed.z * dt;

      if (c.mesh.position.y < 0.62) {
        c.mesh.position.y = 0.62;
        c.vel.y = Math.abs(c.vel.y) * 0.38;
        c.vel.x *= 0.72;
        c.vel.z *= 0.72;
        c.rotSpeed.multiplyScalar(0.65);
      }
      c.mesh.position.x = THREE.MathUtils.clamp(c.mesh.position.x, -0.4, 0.4);
      c.mesh.position.z = THREE.MathUtils.clamp(c.mesh.position.z, 0.35, 0.52);

      if (c.life <= 0) {
        this.coinGroup.remove(c.mesh);
        this.coins.splice(i, 1);
      }
    }
  }
}
