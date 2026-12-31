import * as THREE from 'three';
import { DiceMetrics, DiceRollResult } from '../dice/diceEngine';
import { freezeStaticObject } from './geometryUtils';
import { PenguinModel } from './penguinModel';

export interface Dice3DAudioHooks {
  onRollLaunch?: () => void;
  onDieBounce?: (intensity: number) => void;
  onRollTick?: () => void;
  onWin?: (tier: 'small' | 'big' | 'jackpot') => void;
  onLose?: () => void;
}

const MAT_Y = 0.94;
const DIE_SIZE = 0.36;
const DIE_HALF = DIE_SIZE / 2;

export class DiceTable3D {
  public readonly group: THREE.Group;
  private readonly audio: Dice3DAudioHooks;
  private readonly hostPenguin: PenguinModel;

  // Digital 3D Die
  private readonly dieGroup: THREE.Group;
  private readonly dieCanvas: HTMLCanvasElement;
  private readonly dieCtx: CanvasRenderingContext2D;
  private readonly dieTexture: THREE.CanvasTexture;
  private readonly dieRimMat: THREE.MeshStandardMaterial;

  // Illuminated Range Bar Console Display
  private readonly boardCanvas: HTMLCanvasElement;
  private readonly boardCtx: CanvasRenderingContext2D;
  private readonly boardTexture: THREE.CanvasTexture;

  // Impact shockwave ring & table rim glow
  private readonly impactRing: THREE.Mesh;
  private readonly impactRingMat: THREE.MeshBasicMaterial;
  private readonly trimGlowMat: THREE.MeshStandardMaterial;

  // Current preview metrics & display state
  private currentMetrics: DiceMetrics = {
    condition: 'over',
    target: 50,
    winChance: 50,
    houseEdge: 0.01,
    payoutMultiplier: 1.98,
    bet: 25,
    potentialPayout: 49,
    potentialProfit: 24,
  };
  private displayedRollValue: number | null = null;
  private displayedWon: boolean | null = null;

  // Active roll animation state
  private rolling = false;
  private rollElapsed = 0;
  private rollDuration = 1.05;
  private activeResult: DiceRollResult | null = null;
  private onRollComplete: ((result: DiceRollResult) => void) | null = null;
  private startPos = new THREE.Vector3();
  private endPos = new THREE.Vector3();
  private startRot = new THREE.Euler();
  private spinTurns = new THREE.Vector3();
  private lastTickTime = 0;
  private bounceFlags = [false, false, false];
  private impactPulse = 0;
  private resultGlowTimer = 0;
  private resultGlowColor = new THREE.Color(0x38bdf8);

  constructor(audioHooks: Dice3DAudioHooks = {}) {
    this.audio = audioHooks;
    this.group = new THREE.Group();

    // Shared materials
    const matDarkWood = new THREE.MeshStandardMaterial({
      color: 0x132232,
      roughness: 0.38,
      metalness: 0.25,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.26,
      metalness: 0.85,
    });
    const matFrost = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.2,
      metalness: 0.18,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.35,
    });
    const matFelt = new THREE.MeshStandardMaterial({
      color: 0x0b2a3c,
      roughness: 0.72,
      metalness: 0.08,
    });
    this.trimGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.3,
    });

    // ===== 1. Console Pedestal & Table Base =====
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.14, 1.38), matBrass);
    plinth.position.y = 0.07;
    freezeStaticObject(plinth);
    this.group.add(plinth);

    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.72, 1.12), matDarkWood);
    pedestal.position.y = 0.5;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    freezeStaticObject(pedestal);
    this.group.add(pedestal);

    // Front frost accent panel
    const frontAccent = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.42, 0.05), matFrost);
    frontAccent.position.set(0, 0.48, 0.57);
    freezeStaticObject(frontAccent);
    this.group.add(frontAccent);

    // Table top slab
    const topSlab = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.12, 1.5), matDarkWood);
    topSlab.position.y = 0.88;
    topSlab.castShadow = true;
    topSlab.receiveShadow = true;
    freezeStaticObject(topSlab);
    this.group.add(topSlab);

    // Recessed glacial rolling felt
    const felt = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.03, 1.16), matFelt);
    felt.position.y = MAT_Y - 0.015;
    felt.receiveShadow = true;
    freezeStaticObject(felt);
    this.group.add(felt);

    // Subtle geometric grid markings on felt
    const ringMark = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.35, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
      })
    );
    ringMark.rotation.x = -Math.PI / 2;
    ringMark.position.set(0, MAT_Y + 0.002, 0.05);
    freezeStaticObject(ringMark);
    this.group.add(ringMark);

    // Raised brass bumper rails around rolling arena
    const railH = 0.09;
    const railY = MAT_Y + railH / 2 - 0.01;
    const frontRail = new THREE.Mesh(new THREE.BoxGeometry(2.44, railH, 0.12), matBrass);
    frontRail.position.set(0, railY, 0.66);
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(2.44, railH, 0.12), matBrass);
    backRail.position.set(0, railY, -0.66);
    const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, railH, 1.24), matBrass);
    leftRail.position.set(-1.16, railY, 0);
    const rightRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, railH, 1.24), matBrass);
    rightRail.position.set(1.16, railY, 0);
    for (const r of [frontRail, backRail, leftRail, rightRail]) {
      freezeStaticObject(r);
      this.group.add(r);
    }

    // Glowing LED rim strip around inner arena
    const rimStripFront = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.025, 0.025), this.trimGlowMat);
    rimStripFront.position.set(0, MAT_Y + 0.015, 0.59);
    const rimStripBack = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.025, 0.025), this.trimGlowMat);
    rimStripBack.position.set(0, MAT_Y + 0.015, -0.59);
    this.group.add(rimStripFront, rimStripBack);

    // ===== 2. Illuminated 3D Range Bar Console Display =====
    this.boardCanvas = document.createElement('canvas');
    this.boardCanvas.width = 1024;
    this.boardCanvas.height = 256;
    this.boardCtx = this.boardCanvas.getContext('2d')!;
    this.boardTexture = new THREE.CanvasTexture(this.boardCanvas);
    this.boardTexture.colorSpace = THREE.SRGBColorSpace;

    const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.58, 0.08), matDarkWood);
    boardFrame.position.set(0, 1.28, -0.64);
    boardFrame.rotation.x = -0.26;
    freezeStaticObject(boardFrame);
    this.group.add(boardFrame);

    const boardBrassTop = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.04, 0.1), matBrass);
    boardBrassTop.position.set(0, 1.56, -0.71);
    boardBrassTop.rotation.x = -0.26;
    freezeStaticObject(boardBrassTop);
    this.group.add(boardBrassTop);

    const boardScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.49),
      new THREE.MeshBasicMaterial({ map: this.boardTexture })
    );
    boardScreen.position.set(0, 1.28, -0.596);
    boardScreen.rotation.x = -0.26;
    this.group.add(boardScreen);

    // ===== 3. Impact Shockwave Ring =====
    this.impactRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.impactRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.25, 28), this.impactRingMat);
    this.impactRing.rotation.x = -Math.PI / 2;
    this.impactRing.position.set(0, MAT_Y + 0.005, 0.05);
    this.group.add(this.impactRing);

    // ===== 4. Stylized Arctic Digital 3D Die =====
    this.dieCanvas = document.createElement('canvas');
    this.dieCanvas.width = 256;
    this.dieCanvas.height = 256;
    this.dieCtx = this.dieCanvas.getContext('2d')!;
    this.dieTexture = new THREE.CanvasTexture(this.dieCanvas);
    this.dieTexture.colorSpace = THREE.SRGBColorSpace;

    this.dieGroup = new THREE.Group();
    this.dieRimMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.5,
      roughness: 0.2,
      metalness: 0.55,
    });

    // Core frosted crystal body
    const dieBodyMat = new THREE.MeshStandardMaterial({
      color: 0x0f273a,
      roughness: 0.22,
      metalness: 0.35,
    });
    const dieCore = new THREE.Mesh(
      new THREE.BoxGeometry(DIE_SIZE * 0.94, DIE_SIZE * 0.94, DIE_SIZE * 0.94),
      dieBodyMat
    );
    dieCore.castShadow = true;
    this.dieGroup.add(dieCore);

    // Rounded-look chamfered edge frames (12 cylinders along cube edges + 8 corner spheres)
    const edgeR = 0.024;
    const edgeLen = DIE_SIZE * 0.9;
    const halfOff = DIE_SIZE * 0.45;
    const edgeGeo = new THREE.CylinderGeometry(edgeR, edgeR, edgeLen, 8);
    const cornerGeo = new THREE.SphereGeometry(edgeR * 1.15, 8, 8);

    const signs = [-1, 1];
    for (const a of signs) {
      for (const b of signs) {
        // Vertical edges
        const ev = new THREE.Mesh(edgeGeo, this.dieRimMat);
        ev.position.set(a * halfOff, 0, b * halfOff);
        this.dieGroup.add(ev);
        // X edges
        const ex = new THREE.Mesh(edgeGeo, this.dieRimMat);
        ex.rotation.z = Math.PI / 2;
        ex.position.set(0, a * halfOff, b * halfOff);
        this.dieGroup.add(ex);
        // Z edges
        const ez = new THREE.Mesh(edgeGeo, this.dieRimMat);
        ez.rotation.x = Math.PI / 2;
        ez.position.set(a * halfOff, b * halfOff, 0);
        this.dieGroup.add(ez);

        for (const c of signs) {
          const corner = new THREE.Mesh(cornerGeo, matBrass);
          corner.position.set(a * halfOff, b * halfOff, c * halfOff);
          this.dieGroup.add(corner);
        }
      }
    }

    // 6 Digital LED face plates
    const faceMat = new THREE.MeshBasicMaterial({ map: this.dieTexture });
    const faceGeo = new THREE.PlaneGeometry(DIE_SIZE * 0.78, DIE_SIZE * 0.78);
    const faceOffset = DIE_HALF * 0.96;
    const faceTransforms: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [
      { pos: [0, faceOffset, 0], rot: [-Math.PI / 2, 0, 0] }, // Top (+Y)
      { pos: [0, -faceOffset, 0], rot: [Math.PI / 2, 0, 0] }, // Bottom (-Y)
      { pos: [0, 0, faceOffset], rot: [0, 0, 0] }, // Front (+Z)
      { pos: [0, 0, -faceOffset], rot: [0, Math.PI, 0] }, // Back (-Z)
      { pos: [faceOffset, 0, 0], rot: [0, Math.PI / 2, 0] }, // Right (+X)
      { pos: [-faceOffset, 0, 0], rot: [0, -Math.PI / 2, 0] }, // Left (-X)
    ];
    for (const ft of faceTransforms) {
      const plate = new THREE.Mesh(faceGeo, faceMat);
      plate.position.set(...ft.pos);
      plate.rotation.set(...ft.rot);
      this.dieGroup.add(plate);
    }

    this.dieGroup.position.set(0, MAT_Y + DIE_HALF, 0.05);
    this.group.add(this.dieGroup);

    // ===== 5. Chibi Vinyl Host Penguin =====
    this.hostPenguin = new PenguinModel('dealer', 1.4, 0.98, false);
    this.hostPenguin.group.position.set(0, 0, -1.28);
    this.hostPenguin.group.rotation.y = 0;
    this.group.add(this.hostPenguin.group);

    // Initial canvas renders
    this.redrawDieFace('50.00', 'idle');
    this.redrawRangeBoard();
  }

  public isRolling(): boolean {
    return this.rolling;
  }

  /** Syncs the 3D illuminated range bar with the player's current slider/condition settings. */
  public syncMetrics(metrics: DiceMetrics): void {
    this.currentMetrics = { ...metrics };
    this.redrawRangeBoard();
  }

  /** Launches the 3D digital die with physics-inspired bounce & spin, settling on the exact rolled decimal. */
  public startRollAnimation(
    result: DiceRollResult,
    onComplete: (result: DiceRollResult) => void
  ): void {
    this.rolling = true;
    this.rollElapsed = 0;
    this.rollDuration = 1.02;
    this.activeResult = result;
    this.onRollComplete = onComplete;
    this.lastTickTime = 0;
    this.bounceFlags = [false, false, false];
    this.displayedWon = null;

    // Launch from side of felt toward center
    const side = Math.random() < 0.5 ? -1 : 1;
    this.startPos.set(side * 0.62, MAT_Y + DIE_HALF + 0.12, 0.28);
    this.endPos.set(
      (Math.random() - 0.5) * 0.24,
      MAT_Y + DIE_HALF,
      0.04 + (Math.random() - 0.5) * 0.14
    );
    this.startRot.copy(this.dieGroup.rotation);
    // Exact integer multiples of 2*PI so the top (+Y) face lands cleanly upward!
    const turnsX = (2 + Math.floor(Math.random() * 2)) * Math.PI * 2;
    const turnsZ = (1 + Math.floor(Math.random() * 2)) * Math.PI * 2 * (side > 0 ? 1 : -1);
    const settleYaw = (Math.random() - 0.5) * 0.45;
    this.spinTurns.set(turnsX, settleYaw, turnsZ);

    this.hostPenguin.triggerGesture('bet');
    this.audio.onRollLaunch?.();
  }

  private redrawDieFace(text: string, state: 'idle' | 'rolling' | 'win' | 'lose'): void {
    const ctx = this.dieCtx;
    const w = this.dieCanvas.width;
    const h = this.dieCanvas.height;

    const grad = ctx.createRadialGradient(w / 2, h / 2, 16, w / 2, h / 2, w * 0.65);
    if (state === 'win') {
      grad.addColorStop(0, '#064e3b');
      grad.addColorStop(1, '#022c22');
    } else if (state === 'lose') {
      grad.addColorStop(0, '#4c0519');
      grad.addColorStop(1, '#26040f');
    } else {
      grad.addColorStop(0, '#0c2d48');
      grad.addColorStop(1, '#051322');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const accent =
      state === 'win'
        ? '#34d399'
        : state === 'lose'
        ? '#fb7185'
        : state === 'rolling'
        ? '#fde68a'
        : '#38bdf8';

    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, w - 24, h - 24);

    // Subtle snowflake emblem at top
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.5;
    ctx.font = 'bold 26px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('❄ DICE ❄', w / 2, 52);
    ctx.globalAlpha = 1;

    // Main digital readout
    ctx.fillStyle = '#f8fafc';
    ctx.shadowColor = accent;
    ctx.shadowBlur = 18;
    ctx.font = 'bold 68px "JetBrains Mono", monospace';
    ctx.fillText(text, w / 2, h / 2 + 12);
    ctx.shadowBlur = 0;

    // Corner pips
    ctx.fillStyle = accent;
    for (const [cx, cy] of [
      [34, 34],
      [w - 34, 34],
      [34, h - 34],
      [w - 34, h - 34],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    this.dieTexture.needsUpdate = true;
  }

  private redrawRangeBoard(): void {
    const ctx = this.boardCtx;
    const w = this.boardCanvas.width;
    const h = this.boardCanvas.height;
    const m = this.currentMetrics;

    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#071826');
    bg.addColorStop(0.5, '#0d2b40');
    bg.addColorStop(1, '#071826');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#e5b14a';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    // Header row
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 34px Cinzel, Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('GLACIAL DICE', 38, 48);

    const condLabel =
      m.condition === 'over'
        ? `MAYOR QUE  > ${m.target.toFixed(2)}`
        : `MENOR QUE  < ${m.target.toFixed(2)}`;
    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 28px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(condLabel, w / 2 + 20, 48);

    ctx.fillStyle = '#34d399';
    ctx.font = 'bold 32px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`×${m.payoutMultiplier.toFixed(2)}  (${m.winChance.toFixed(1)}%)`, w - 38, 48);

    // Probability Bar
    const barX = 48;
    const barY = 126;
    const barW = w - 96;
    const barH = 44;
    const splitX = barX + (m.target / 100) * barW;

    const winLeft = m.condition === 'under';

    // Left segment
    ctx.fillStyle = winLeft ? '#10b981' : '#9f1239';
    ctx.fillRect(barX, barY, splitX - barX, barH);

    // Right segment
    ctx.fillStyle = winLeft ? '#9f1239' : '#10b981';
    ctx.fillRect(splitX, barY, barX + barW - splitX, barH);

    // Bar frame & ticks
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(barX, barY, barW, barH);

    // Target divider handle
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(splitX - 4, barY - 8, 8, barH + 16);

    // Scale labels 0, 25, 50, 75, 100
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (const tick of [0, 25, 50, 75, 100]) {
      const tx = barX + (tick / 100) * barW;
      ctx.fillText(String(tick), tx, barY + barH + 28);
    }

    // Roll result marker needle
    if (this.displayedRollValue !== null) {
      const rx = barX + (Math.max(0, Math.min(100, this.displayedRollValue)) / 100) * barW;
      const pillColor =
        this.displayedWon === null
          ? '#fde68a'
          : this.displayedWon
          ? '#34d399'
          : '#fb7185';

      // Triangle pointer
      ctx.fillStyle = pillColor;
      ctx.beginPath();
      ctx.moveTo(rx, barY - 4);
      ctx.lineTo(rx - 10, barY - 22);
      ctx.lineTo(rx + 10, barY - 22);
      ctx.closePath();
      ctx.fill();

      // Numeric readout badge above bar
      const label = this.displayedRollValue.toFixed(2);
      const pillW = 104;
      const pillX = Math.max(barX, Math.min(barX + barW - pillW, rx - pillW / 2));
      ctx.fillStyle = '#071826';
      ctx.fillRect(pillX, barY - 56, pillW, 32);
      ctx.strokeStyle = pillColor;
      ctx.lineWidth = 3;
      ctx.strokeRect(pillX, barY - 56, pillW, 32);

      ctx.fillStyle = pillColor;
      ctx.font = 'bold 22px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, pillX + pillW / 2, barY - 40);
    }

    this.boardTexture.needsUpdate = true;
  }

  public update(elapsed: number, dt: number): void {
    this.hostPenguin.update(elapsed, dt);

    if (this.rolling && this.activeResult) {
      this.rollElapsed += dt;
      const t = Math.min(1, this.rollElapsed / this.rollDuration);
      const easeOut = 1 - Math.pow(1 - t, 3);

      // Horizontal slide
      this.dieGroup.position.x = THREE.MathUtils.lerp(this.startPos.x, this.endPos.x, easeOut);
      this.dieGroup.position.z = THREE.MathUtils.lerp(this.startPos.z, this.endPos.z, easeOut);

      // 3 damped parabolic bounces
      let height = 0;
      if (t < 0.45) {
        const bt = t / 0.45;
        height = Math.sin(bt * Math.PI) * 0.72;
      } else if (t < 0.75) {
        if (!this.bounceFlags[0]) {
          this.bounceFlags[0] = true;
          this.triggerBounceEffect(1.0);
        }
        const bt = (t - 0.45) / 0.3;
        height = Math.sin(bt * Math.PI) * 0.32;
      } else if (t < 0.92) {
        if (!this.bounceFlags[1]) {
          this.bounceFlags[1] = true;
          this.triggerBounceEffect(0.58);
        }
        const bt = (t - 0.75) / 0.17;
        height = Math.sin(bt * Math.PI) * 0.11;
      } else if (!this.bounceFlags[2]) {
        this.bounceFlags[2] = true;
        this.triggerBounceEffect(0.28);
      }

      this.dieGroup.position.y = MAT_Y + DIE_HALF + height;

      // Multi-axis rotation settling cleanly on top face
      this.dieGroup.rotation.x = this.startRot.x + this.spinTurns.x * easeOut;
      this.dieGroup.rotation.y = this.startRot.y + this.spinTurns.y * easeOut;
      this.dieGroup.rotation.z = this.startRot.z + this.spinTurns.z * easeOut;

      // Digital scramble ticks while airborne
      if (this.rollElapsed - this.lastTickTime >= 0.065 && t < 0.92) {
        this.lastTickTime = this.rollElapsed;
        const fakeRoll = Math.floor(Math.random() * 10000) / 100;
        this.displayedRollValue = fakeRoll;
        this.redrawDieFace(fakeRoll.toFixed(2), 'rolling');
        this.redrawRangeBoard();
        this.audio.onRollTick?.();
      }

      // Finish roll
      if (t >= 1) {
        const res = this.activeResult;
        const cb = this.onRollComplete;
        this.rolling = false;
        this.activeResult = null;
        this.onRollComplete = null;

        // Snap cleanly upright
        this.dieGroup.position.set(this.endPos.x, MAT_Y + DIE_HALF, this.endPos.z);
        this.dieGroup.rotation.set(0, this.spinTurns.y, 0);

        this.displayedRollValue = res.roll;
        this.displayedWon = res.won;
        this.redrawDieFace(res.roll.toFixed(2), res.won ? 'win' : 'lose');
        this.redrawRangeBoard();

        this.resultGlowTimer = 1.4;
        this.resultGlowColor.setHex(res.won ? 0x10b981 : 0xf43f5e);
        this.dieRimMat.color.copy(this.resultGlowColor);
        this.dieRimMat.emissive.copy(this.resultGlowColor);

        this.hostPenguin.triggerGesture(res.won ? 'win' : 'lose');
        if (res.won) {
          const tier: 'small' | 'big' | 'jackpot' =
            res.payoutMultiplier >= 10 ? 'jackpot' : res.payoutMultiplier >= 3 ? 'big' : 'small';
          this.audio.onWin?.(tier);
        } else {
          this.audio.onLose?.();
        }

        cb?.(res);
      }
    } else {
      // Gentle idle hover shimmer on the die rim
      this.dieGroup.position.y = MAT_Y + DIE_HALF;
      if (this.resultGlowTimer > 0) {
        this.resultGlowTimer = Math.max(0, this.resultGlowTimer - dt);
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 12);
        this.trimGlowMat.color.copy(this.resultGlowColor);
        this.trimGlowMat.emissive.copy(this.resultGlowColor);
        this.trimGlowMat.emissiveIntensity = 0.55 + pulse * 0.7;
      } else {
        this.trimGlowMat.color.setHex(0x38bdf8);
        this.trimGlowMat.emissive.setHex(0x38bdf8);
        this.trimGlowMat.emissiveIntensity = 0.55 + Math.sin(elapsed * 2.2) * 0.15;
        this.dieRimMat.color.setHex(0x38bdf8);
        this.dieRimMat.emissive.setHex(0x0ea5e9);
      }
    }

    // Animate impact shockwave ring
    if (this.impactPulse > 0) {
      this.impactPulse = Math.max(0, this.impactPulse - dt * 2.4);
      const s = 1 + (1 - this.impactPulse) * 2.2;
      this.impactRing.scale.set(s, s, 1);
      this.impactRingMat.opacity = this.impactPulse * 0.65;
    } else {
      this.impactRingMat.opacity = 0;
    }
  }

  private triggerBounceEffect(intensity: number): void {
    this.impactRing.position.set(this.dieGroup.position.x, MAT_Y + 0.006, this.dieGroup.position.z);
    this.impactPulse = intensity;
    this.audio.onDieBounce?.(intensity);
  }

  /** Inclined view framing the rolling mat, digital 3D die, illuminated range bar, and host penguin. */
  public getCameraWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    const pos = new THREE.Vector3(0, 2.28, 2.15).applyMatrix4(this.group.matrixWorld);
    const lookAt = new THREE.Vector3(0, 1.02, -0.18).applyMatrix4(this.group.matrixWorld);
    return { pos, lookAt };
  }

  /** Player standing spot when exiting Glacial Dice back to explore mode. */
  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const pos = new THREE.Vector3(0, 0, 2.2).applyMatrix4(this.group.matrixWorld);
    const rotY = this.group.rotation.y;
    return {
      pos,
      facingYaw: rotY + Math.PI,
      cameraYaw: rotY,
    };
  }
}
