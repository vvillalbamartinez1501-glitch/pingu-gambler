import * as THREE from 'three';
import { SLOT_SYMBOLS, SpinOutcome, WinTier } from '../slots/slotsEngine';

export interface SlotMachineAudioHooks {
  onLeverPull?: () => void;
  onReelTick?: () => void;
  onReelStop?: (reelIndex: number) => void;
  onWin?: (tier: 'small' | 'big' | 'jackpot') => void;
  onCoinClatter?: (count: number) => void;
}

const SYMBOL_COUNT = SLOT_SYMBOLS.length;
const SLICE_ANGLE = (Math.PI * 2) / SYMBOL_COUNT;

let cachedReelTexture: THREE.CanvasTexture | null = null;
let cachedMarqueeTexture: THREE.CanvasTexture | null = null;

function getReelStripTexture(): THREE.CanvasTexture {
  if (cachedReelTexture) return cachedReelTexture;

  const w = 1400;
  const h = 220;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const sliceW = w / SYMBOL_COUNT;

  SLOT_SYMBOLS.forEach((sym, i) => {
    const x0 = i * sliceW;

    // Subtle frosted ivory-ice tile background
    const grad = ctx.createLinearGradient(x0, 0, x0 + sliceW, h);
    grad.addColorStop(0, '#f8fbff');
    grad.addColorStop(0.5, '#e2f1fc');
    grad.addColorStop(1, '#cbe5f7');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, sliceW, h);

    // Top/bottom brass divider lines between symbols
    ctx.strokeStyle = 'rgba(15, 42, 66, 0.25)';
    ctx.lineWidth = 4;
    ctx.strokeRect(x0 + 2, 4, sliceW - 4, h - 8);

    // Colored medallion behind glyph
    ctx.save();
    ctx.translate(x0 + sliceW / 2, h / 2);
    // Rotate -90 deg so after cylinder rotateZ(PI/2), symbols stand upright facing +Z
    ctx.rotate(-Math.PI / 2);

    ctx.fillStyle = sym.bgColor;
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = sym.accentColor;
    ctx.lineWidth = 6;
    ctx.stroke();

    // Symbol glyph
    ctx.fillStyle = sym.id === 'seven' ? '#fb7185' : '#ffffff';
    ctx.font = sym.id === 'seven' ? 'bold 92px Georgia, serif' : '78px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sym.glyph, 0, 4);

    // Tiny crown accent on King Penguin
    if (sym.id === 'king_penguin') {
      ctx.font = '32px sans-serif';
      ctx.fillText('👑', 0, -44);
    }

    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedReelTexture = tex;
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
  ctx.fillText('GLACIAL SLOTS', 256, 66);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = 'bold 20px Inter, sans-serif';
  ctx.fillText('❄  ICEBERG LOUNGE JACKPOT ×50  ❄', 256, 118);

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

  private readonly sharedCoinGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.014, 12);
  private readonly matGoldCoin = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.2,
    metalness: 0.88,
  });
  private readonly matIceCoin = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    roughness: 0.18,
    metalness: 0.72,
  });

  constructor(audio: SlotMachineAudioHooks = {}, isInteractive = true) {
    this.audio = audio;

    const matChassis = new THREE.MeshStandardMaterial({
      color: 0x102132,
      roughness: 0.36,
      metalness: 0.45,
    });
    const matChrome = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.2,
      metalness: 0.88,
    });
    const matGold = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.24,
      metalness: 0.86,
    });
    const matIcePanel = new THREE.MeshStandardMaterial({
      color: 0x164e63,
      roughness: 0.25,
      metalness: 0.3,
    });

    this.topperBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.8,
      roughness: 0.15,
    });

    // 1. Lower Pedestal & Cabinet Body
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.92, 0.86), matChassis);
    base.position.y = 0.46;
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    const upperBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.12, 0.76), matChassis);
    upperBody.position.set(0, 1.48, -0.04);
    upperBody.castShadow = true;
    this.group.add(upperBody);

    // Side frost accent panels
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.75, 0.66), matIcePanel);
      panel.position.set(side * 0.61, 1.05, -0.03);
      this.group.add(panel);

      // Glowing vertical LED neon rail
      const ledMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.1,
        roughness: 0.2,
      });
      this.ledMaterials.push(ledMat);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.62, 0.04), ledMat);
      rail.position.set(side * 0.59, 1.24, 0.36);
      this.group.add(rail);
    }

    // 2. Top Marquee Sign & Crown Dome Beacon
    const marqueeBox = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.36, 0.78), matGold);
    marqueeBox.position.set(0, 2.22, -0.03);
    this.group.add(marqueeBox);

    const marqueeFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.3),
      new THREE.MeshStandardMaterial({
        map: getMarqueeTexture(),
        emissive: 0x38bdf8,
        emissiveIntensity: 0.22,
        roughness: 0.25,
      })
    );
    marqueeFace.position.set(0, 2.22, 0.366);
    this.group.add(marqueeFace);

    const topperDome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.22, 16),
      this.topperBulbMat
    );
    topperDome.position.set(0, 2.51, 0);
    this.group.add(topperDome);

    // 3. Recessed Reel Window Frame & 3 Physical 3D Cylinder Reels
    const frameRim = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.58, 0.08), matGold);
    frameRim.position.set(0, 1.54, 0.35);
    this.group.add(frameRim);

    const windowBack = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.48),
      new THREE.MeshStandardMaterial({ color: 0x05101a, roughness: 0.9 })
    );
    windowBack.position.set(0, 1.54, 0.36);
    this.group.add(windowBack);

    // Brass payline arrows on left & right of reel window
    const arrowGeo = new THREE.ConeGeometry(0.035, 0.075, 4);
    const leftArrow = new THREE.Mesh(arrowGeo, matGold);
    leftArrow.rotation.z = -Math.PI / 2;
    leftArrow.position.set(-0.46, 1.54, 0.41);
    const rightArrow = new THREE.Mesh(arrowGeo, matGold);
    rightArrow.rotation.z = Math.PI / 2;
    rightArrow.position.set(0.46, 1.54, 0.41);
    this.group.add(leftArrow, rightArrow);

    // Center payline laser thread
    const payline = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.007, 0.008),
      new THREE.MeshBasicMaterial({ color: 0xf5b841, transparent: true, opacity: 0.55 })
    );
    payline.position.set(0, 1.54, 0.405);
    this.group.add(payline);

    const reelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.25, 28, 1, true);
    reelGeo.rotateZ(Math.PI / 2);
    const reelMat = new THREE.MeshStandardMaterial({
      map: getReelStripTexture(),
      roughness: 0.28,
      metalness: 0.08,
    });

    const reelXs = [-0.29, 0, 0.29];
    reelXs.forEach((rx, idx) => {
      const reelMesh = new THREE.Mesh(reelGeo, reelMat);
      reelMesh.position.set(rx, 1.54, 0.16);
      // Initial attractive showcase symbols (King Penguin, Diamond, 7)
      const initIdx = idx;
      const initAngle = (initIdx + 0.5) * SLICE_ANGLE;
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

    // Subtle glass cover over reels
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.48),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        roughness: 0.06,
        metalness: 0.2,
        transparent: true,
        opacity: 0.14,
      })
    );
    glass.position.set(0, 1.54, 0.4);
    this.group.add(glass);

    // 4. Control Deck Shelf & Chrome Buttons
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.16, 0.34), matChrome);
    deck.position.set(0, 1.0, 0.44);
    deck.rotation.x = 0.24;
    this.group.add(deck);

    const btnColors = [0x38bdf8, 0xf5b841, 0x10b981];
    btnColors.forEach((c, i) => {
      const b = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.06, 0.04, 12),
        new THREE.MeshStandardMaterial({
          color: c,
          emissive: c,
          emissiveIntensity: 0.5,
          roughness: 0.25,
        })
      );
      b.position.set(-0.24 + i * 0.24, 1.08, 0.48);
      b.rotation.x = 0.24;
      this.group.add(b);
    });

    // 5. Lower Metallic Payout Tray + Coin Chute
    const trayBack = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.14, 0.26), matChrome);
    trayBack.position.set(0, 0.54, 0.44);
    const trayLip = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.09, 0.04), matGold);
    trayLip.position.set(0, 0.6, 0.56);
    this.group.add(trayBack, trayLip, this.coinGroup);

    // 6. Articulated Physical 3D Side Lever (Right side)
    const leverHub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.12, 14), matGold);
    leverHub.rotation.z = Math.PI / 2;
    leverHub.position.set(0.64, 1.28, 0.05);
    this.group.add(leverHub);

    this.leverPivot.position.set(0.69, 1.28, 0.05);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.62, 12), matChrome);
    shaft.position.set(0.06, 0.28, 0);
    shaft.rotation.z = -0.14;
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 16, 14),
      new THREE.MeshStandardMaterial({
        color: 0xe11d48,
        emissive: 0x9f1239,
        emissiveIntensity: 0.45,
        roughness: 0.14,
        metalness: 0.3,
      })
    );
    knob.position.set(0.1, 0.6, 0);
    knob.castShadow = true;
    this.leverPivot.add(shaft, knob);
    this.group.add(this.leverPivot);

    if (isInteractive) {
      this.leverHitTargets.push(shaft, knob, leverHub);
      // Warm focused spotlight right inside the hero machine's reel bay
      const bayLight = new THREE.PointLight(0xffdf99, 3.2, 3.2, 1.5);
      bayLight.position.set(0, 1.75, 0.85);
      this.group.add(bayLight);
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

    // Staggered durations — Reel 3 gets extra dramatic suspense when Reels 1 & 2 match!
    const durations = [1.05, 1.65, outcome.isNearMiss ? 2.85 : 2.25];
    const extraSpins = [3, 5, outcome.isNearMiss ? 8 : 6];

    this.reels.forEach((reel, idx) => {
      const targetSymbolIdx = outcome.indices[idx];
      const desiredMod = (targetSymbolIdx + 0.5) * SLICE_ANGLE;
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
      const mat = i % 3 === 0 ? this.matIceCoin : this.matGoldCoin;
      const mesh = new THREE.Mesh(this.sharedCoinGeo, mat);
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
      // Pull forward (+X rotation) smoothly then spring back
      let angleX = 0;
      if (t < 0.42) {
        const p = t / 0.42;
        angleX = Math.sin(p * Math.PI * 0.5) * 1.15;
      } else {
        const p = (t - 0.42) / 0.58;
        // Damped spring return
        angleX = 1.15 * Math.cos(p * Math.PI * 0.5) * (1 - p * 0.2) - Math.sin(p * Math.PI * 2) * 0.08 * (1 - p);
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

      // Smooth ease-out with tiny mechanical overshoot settle on final 8%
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

    // 4. LED & Topper Dome lighting states
    if (this.winFlashTimer > 0) {
      this.winFlashTimer -= dt;
      const flash = Math.sin(elapsed * 22) > 0;
      this.topperBulbMat.emissive.setHex(flash ? 0xfbbf24 : 0x38bdf8);
      this.topperBulbMat.emissiveIntensity = flash ? 3.2 : 1.4;
      this.ledMaterials.forEach((m, i) => {
        const alt = (flash && i === 0) || (!flash && i === 1);
        m.emissive.setHex(alt ? 0xf5b841 : 0x38bdf8);
        m.emissiveIntensity = this.currentWinTier === 'jackpot' ? 2.6 : 1.8;
      });
    } else if (this.spinActive) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 14);
      this.topperBulbMat.emissive.setHex(0xf59e0b);
      this.topperBulbMat.emissiveIntensity = 1.1 + pulse * 1.1;
      this.ledMaterials.forEach((m, i) => {
        m.emissive.setHex(i === 0 ? 0xf5b841 : 0x38bdf8);
        m.emissiveIntensity = 0.9 + pulse * 1.0;
      });
    } else {
      const breathe = 0.5 + 0.5 * Math.sin(elapsed * 2.4);
      this.topperBulbMat.emissive.setHex(0xf59e0b);
      this.topperBulbMat.emissiveIntensity = 0.55 + breathe * 0.35;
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

      // Bounce on tray bottom (y = 0.62) & clamp inside tray bounds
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
