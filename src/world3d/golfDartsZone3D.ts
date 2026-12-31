import * as THREE from 'three';
import {
  PRECISION_RINGS,
  PrecisionMode,
  ShotResult,
} from '../precision/precisionTargetEngine';
import { PenguinModel } from './penguinModel';

export interface GolfDarts3DAudioHooks {
  onGolfPutt?: (power: number) => void;
  onGolfCupDrop?: () => void;
  onDartThrow?: () => void;
  onDartImpact?: (isScoringHit: boolean) => void;
  onResultChord?: (multiplier: number) => void;
}

interface ActiveGolfFlight {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  controlX: number;
  elapsed: number;
  duration: number;
  isHoleInOne: boolean;
  result: ShotResult;
  onComplete: () => void;
}

interface ActiveDartFlight {
  dart: THREE.Group;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  arcHeight: number;
  elapsed: number;
  duration: number;
  result: ShotResult;
  onComplete: () => void;
}

interface StuckDart {
  group: THREE.Group;
  wobbleTime: number;
}

const GOLF_HOLE_Z = -0.72;
const GOLF_TEE_Z = 1.38;
const GOLF_SURFACE_Y = 0.115;
const GOLF_RING_OUTER_RADIUS = 0.72;

const DARTBOARD_Y = 1.88;
const DARTBOARD_Z = -1.66;
const DARTBOARD_RADIUS = 0.66;

const DART_FLIGHT_COLORS = [0x38bdf8, 0xf5b841, 0xfb7185];

function createMarqueeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 112);
  grad.addColorStop(0, '#091d2e');
  grad.addColorStop(0.5, '#12344d');
  grad.addColorStop(1, '#091d2e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 112);

  ctx.strokeStyle = '#f5b841';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 100);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GLACIAL GOLF & DARTS', 256, 44);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('PRECISIÓN ÁRTICA · HASTA ×15 EN EL CENTRO', 256, 80);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDartboardTexture(): THREE.CanvasTexture {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.47;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Dark glacial backing
  ctx.fillStyle = '#081826';
  ctx.fillRect(0, 0, size, size);

  // Subtle radial slices for classic dartboard feel
  for (let i = 0; i < 20; i++) {
    const a0 = (i / 20) * Math.PI * 2;
    const a1 = ((i + 1) / 20) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, maxR, a0, a1);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(14, 42, 66, 0.92)' : 'rgba(9, 28, 46, 0.92)';
    ctx.fill();
  }

  // Concentric multiplier rings from outside in
  const scoringRings = PRECISION_RINGS.filter((r) => r.multiplier > 0).reverse();
  const ringFills: Record<string, string> = {
    outer: 'rgba(100, 116, 139, 0.32)',
    frost: 'rgba(45, 212, 191, 0.36)',
    diamond: 'rgba(56, 189, 248, 0.46)',
    gold: 'rgba(251, 146, 60, 0.62)',
    bullseye: 'rgba(245, 184, 65, 0.94)',
  };

  for (const ring of scoringRings) {
    const r = Math.min(1, ring.maxDistance) * maxR;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = ringFills[ring.id] ?? 'rgba(148, 163, 184, 0.25)';
    ctx.fill();
    ctx.lineWidth = ring.id === 'bullseye' ? 4 : 3;
    ctx.strokeStyle = ring.accentCss;
    ctx.stroke();
  }

  // Crisp multiplier labels along top vertical axis
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  const labelPositions: Array<{ rNorm: number; text: string; color: string }> = [
    { rNorm: 0.0, text: '15×', color: '#081826' },
    { rNorm: 0.18, text: '5×', color: '#fff7ed' },
    { rNorm: 0.35, text: '2.5×', color: '#e0f2fe' },
    { rNorm: 0.57, text: '1.2×', color: '#ccfbf1' },
    { rNorm: 0.82, text: '0.5×', color: '#e2e8f0' },
  ];
  for (const lp of labelPositions) {
    ctx.fillStyle = lp.color;
    ctx.fillText(lp.text, cx, cy - lp.rNorm * maxR);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildDartMesh(flightColor: number): THREE.Group {
  const dart = new THREE.Group();

  const matSteel = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.9,
  });
  const matBrass = new THREE.MeshStandardMaterial({
    color: 0xf5b841,
    roughness: 0.28,
    metalness: 0.85,
  });
  const matFlight = new THREE.MeshStandardMaterial({
    color: flightColor,
    roughness: 0.35,
    metalness: 0.15,
    emissive: flightColor,
    emissiveIntensity: 0.22,
    side: THREE.DoubleSide,
  });

  // Dart points along -Z (towards the board)
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.075, 8), matSteel);
  tip.rotation.x = -Math.PI / 2;
  tip.position.z = -0.095;
  dart.add(tip);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.011, 0.12, 10), matBrass);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 0;
  dart.add(barrel);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.11, 8), matSteel);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = 0.11;
  dart.add(shaft);

  // Crossed tail flights
  const finGeo = new THREE.PlaneGeometry(0.095, 0.075);
  const finH = new THREE.Mesh(finGeo, matFlight);
  finH.rotation.y = Math.PI / 2;
  finH.position.z = 0.165;
  const finV = new THREE.Mesh(finGeo, matFlight);
  finV.rotation.y = Math.PI / 2;
  finV.rotation.x = Math.PI / 2;
  finV.position.z = 0.165;
  dart.add(finH, finV);

  return dart;
}

export class GolfDartsZone3D {
  public readonly group = new THREE.Group();
  private readonly audio: GolfDarts3DAudioHooks;

  private activeMode: PrecisionMode = 'golf';
  private aimX = 0;
  private aimY = 0;
  private chargePower = 0.5;
  private isCharging = false;

  // Golf visuals
  private readonly golfBall: THREE.Mesh;
  private readonly ballTrail: THREE.Mesh[] = [];
  private readonly flagPennant: THREE.Mesh;
  private readonly golfAimGuide: THREE.Group;
  private readonly golfAimArrow: THREE.Mesh;
  private readonly golfRingMeshes: THREE.Mesh[] = [];
  private golfFlight: ActiveGolfFlight | null = null;
  private golfCupDropAnim = 0;

  // Darts visuals
  private readonly dartboardGroup = new THREE.Group();
  private readonly dartAimReticle: THREE.Group;
  private readonly stuckDarts: StuckDart[] = [];
  private dartFlight: ActiveDartFlight | null = null;
  private dartColorCursor = 0;

  // Chibi Vinyl penguins
  private readonly hostPenguin: PenguinModel;
  private readonly spectatorPenguins: PenguinModel[] = [];
  private readonly npcMeta = [
    { seatIndex: 0, seatLabel: 'Pista Izq.', npcName: 'Baron Frost', occupied: true },
    { seatIndex: 1, seatLabel: 'Pista Der.', npcName: 'Pippa Putt', occupied: true },
  ];
  private readonly npcLocalPositions = [
    new THREE.Vector3(-1.55, 0, 1.05),
    new THREE.Vector3(1.52, 0, 0.45),
  ];

  private pulseFlash = 0;

  constructor(audioHooks: GolfDarts3DAudioHooks = {}) {
    this.audio = audioHooks;

    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.28,
      metalness: 0.85,
    });
    const matFrostTrim = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.22,
      metalness: 0.2,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.35,
    });
    const matIceDeck = new THREE.MeshStandardMaterial({
      color: 0x0b2538,
      roughness: 0.35,
      metalness: 0.2,
    });
    const matPuttingGreen = new THREE.MeshStandardMaterial({
      color: 0x0e4756,
      roughness: 0.58,
      metalness: 0.08,
    });
    const matDarkWood = new THREE.MeshStandardMaterial({
      color: 0x132231,
      roughness: 0.45,
      metalness: 0.22,
    });

    // ===== 1. Putting Green Deck (Golf) =====
    const deckBase = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.12, 3.66), matIceDeck);
    deckBase.position.set(0, 0.06, 0.15);
    deckBase.receiveShadow = true;
    this.group.add(deckBase);

    const puttingSurface = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.02, 3.42), matPuttingGreen);
    puttingSurface.position.set(0, 0.115, 0.15);
    puttingSurface.receiveShadow = true;
    this.group.add(puttingSurface);

    // Gold/frosted side rails
    const sideRailGeo = new THREE.BoxGeometry(0.11, 0.14, 3.68);
    for (const sx of [-1.01, 1.01]) {
      const rail = new THREE.Mesh(sideRailGeo, matBrass);
      rail.position.set(sx, 0.14, 0.15);
      this.group.add(rail);

      const frostStrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 3.55), matFrostTrim);
      frostStrip.position.set(sx * 0.94, 0.21, 0.15);
      this.group.add(frostStrip);
    }

    const frontRail = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.1, 0.1), matBrass);
    frontRail.position.set(0, 0.12, 1.94);
    this.group.add(frontRail);

    // Luminous concentric multiplier rings around the Golf hole
    const scoringRings = PRECISION_RINGS.filter((r) => r.multiplier > 0);
    for (const ring of scoringRings) {
      const outerR = Math.min(1, ring.maxDistance) * GOLF_RING_OUTER_RADIUS;
      const innerR = Math.max(0.015, outerR - 0.024);
      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(innerR, outerR, 40),
        new THREE.MeshBasicMaterial({
          color: ring.colorHex,
          transparent: true,
          opacity: ring.id === 'bullseye' ? 0.92 : 0.62,
          side: THREE.DoubleSide,
        })
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.set(0, GOLF_SURFACE_Y + 0.014, GOLF_HOLE_Z);
      this.group.add(ringMesh);
      this.golfRingMeshes.push(ringMesh);
    }

    // Recessed Golf Hole Cup + Brass Rim
    const cupDark = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.02, 24),
      new THREE.MeshBasicMaterial({ color: 0x03080e })
    );
    cupDark.position.set(0, GOLF_SURFACE_Y + 0.008, GOLF_HOLE_Z);
    this.group.add(cupDark);

    const cupRim = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.012, 8, 24), matBrass);
    cupRim.rotation.x = Math.PI / 2;
    cupRim.position.set(0, GOLF_SURFACE_Y + 0.015, GOLF_HOLE_Z);
    this.group.add(cupRim);

    // Flagstick + Fluttering Pennant
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 1.05, 8), matBrass);
    flagPole.position.set(0, GOLF_SURFACE_Y + 0.53, GOLF_HOLE_Z);
    this.group.add(flagPole);

    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.lineTo(0.34, -0.075);
    flagShape.lineTo(0, -0.17);
    flagShape.closePath();
    this.flagPennant = new THREE.Mesh(
      new THREE.ShapeGeometry(flagShape),
      new THREE.MeshStandardMaterial({
        color: 0xf5b841,
        emissive: 0xb45309,
        emissiveIntensity: 0.35,
        roughness: 0.4,
        side: THREE.DoubleSide,
      })
    );
    this.flagPennant.position.set(0.01, GOLF_SURFACE_Y + 1.03, GOLF_HOLE_Z);
    this.group.add(this.flagPennant);

    // Tee pad marker
    const teePad = new THREE.Mesh(
      new THREE.RingGeometry(0.06, 0.09, 20),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      })
    );
    teePad.rotation.x = -Math.PI / 2;
    teePad.position.set(0, GOLF_SURFACE_Y + 0.013, GOLF_TEE_Z);
    this.group.add(teePad);

    // Golf Ball + Short Glowing Trail
    this.golfBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.22,
        metalness: 0.12,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.14,
      })
    );
    this.golfBall.position.set(0, GOLF_SURFACE_Y + 0.052, GOLF_TEE_Z);
    this.group.add(this.golfBall);

    const trailGeo = new THREE.SphereGeometry(0.036, 8, 8);
    for (let i = 0; i < 6; i++) {
      const tMesh = new THREE.Mesh(
        trailGeo,
        new THREE.MeshBasicMaterial({
          color: 0x7dd3fc,
          transparent: true,
          opacity: 0,
        })
      );
      tMesh.visible = false;
      this.group.add(tMesh);
      this.ballTrail.push(tMesh);
    }

    // Golf Aim Guide Arrow
    this.golfAimGuide = new THREE.Group();
    this.golfAimGuide.position.set(0, GOLF_SURFACE_Y + 0.02, GOLF_TEE_Z);
    const guideStem = new THREE.Mesh(
      new THREE.PlaneGeometry(0.038, 0.85),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
      })
    );
    guideStem.rotation.x = -Math.PI / 2;
    guideStem.position.z = -0.45;
    this.golfAimArrow = guideStem;
    this.golfAimGuide.add(guideStem);
    this.group.add(this.golfAimGuide);

    // ===== 2. Darts Backboard, Easel & Circular 3D Target =====
    const backboard = new THREE.Mesh(new THREE.BoxGeometry(2.24, 2.75, 0.16), matDarkWood);
    backboard.position.set(0, 1.44, -1.78);
    this.group.add(backboard);

    const backFrameTop = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.1, 0.22), matBrass);
    backFrameTop.position.set(0, 2.84, -1.78);
    this.group.add(backFrameTop);

    for (const sx of [-1.14, 1.14]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.86, 0.22), matBrass);
      post.position.set(sx, 1.43, -1.78);
      this.group.add(post);
    }

    // Marquee Header Sign
    const marqueeMat = new THREE.MeshBasicMaterial({ map: createMarqueeTexture() });
    const marquee = new THREE.Mesh(new THREE.PlaneGeometry(2.04, 0.44), marqueeMat);
    marquee.position.set(0, 2.98, -1.66);
    this.group.add(marquee);

    const marqueeBacking = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.52, 0.12), matIceDeck);
    marqueeBacking.position.set(0, 2.98, -1.73);
    this.group.add(marqueeBacking);

    // Dartboard Assembly
    this.dartboardGroup.position.set(0, DARTBOARD_Y, DARTBOARD_Z);
    const boardDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(DARTBOARD_RADIUS, DARTBOARD_RADIUS, 0.06, 40),
      [
        matBrass,
        new THREE.MeshStandardMaterial({
          map: createDartboardTexture(),
          roughness: 0.42,
          metalness: 0.1,
        }),
        matDarkWood,
      ]
    );
    boardDisc.rotation.x = Math.PI / 2;
    this.dartboardGroup.add(boardDisc);

    const boardRim = new THREE.Mesh(
      new THREE.TorusGeometry(DARTBOARD_RADIUS + 0.025, 0.028, 10, 40),
      matBrass
    );
    boardRim.position.z = 0.02;
    this.dartboardGroup.add(boardRim);

    // Darts Aim Reticle
    this.dartAimReticle = new THREE.Group();
    const reticleRing = new THREE.Mesh(
      new THREE.RingGeometry(0.055, 0.072, 24),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      })
    );
    const reticleDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.014, 12),
      new THREE.MeshBasicMaterial({ color: 0xf5b841, side: THREE.DoubleSide })
    );
    this.dartAimReticle.add(reticleRing, reticleDot);
    this.dartAimReticle.position.set(0, 0, 0.045);
    this.dartAimReticle.visible = false;
    this.dartboardGroup.add(this.dartAimReticle);

    this.group.add(this.dartboardGroup);

    // ===== 3. Host Penguin & 2 Spectator Chibi Vinyl Penguins =====
    this.hostPenguin = new PenguinModel('dealer', 0.4, 0.96, false);
    this.hostPenguin.group.position.set(-1.42, 0, -0.45);
    this.hostPenguin.group.rotation.y = Math.PI * 0.38;
    this.group.add(this.hostPenguin.group);

    // Spectator lounge stools + penguins
    const matVelvet = new THREE.MeshStandardMaterial({
      color: 0x102f44,
      roughness: 0.78,
      metalness: 0.06,
    });
    const presets: Array<'scarf' | 'tophat'> = ['scarf', 'tophat'];
    this.npcLocalPositions.forEach((pos, idx) => {
      const stool = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.13, 0.46, 10), matBrass);
      ped.position.y = 0.23;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.1, 14), matVelvet);
      top.position.y = 0.48;
      stool.add(ped, top);
      stool.position.copy(pos);
      this.group.add(stool);

      const spec = new PenguinModel(presets[idx], 1.2 + idx * 1.9, 0.9, false);
      spec.group.position.set(pos.x, 0.42, pos.z);
      spec.group.lookAt(0, 0.9, -0.6);
      this.group.add(spec.group);
      this.spectatorPenguins.push(spec);
    });
  }

  public setActiveMode(mode: PrecisionMode): void {
    this.activeMode = mode;
    this.golfAimGuide.visible = mode === 'golf' && !this.golfFlight;
    this.dartAimReticle.visible = mode === 'darts' && !this.dartFlight;
  }

  public setAimPreview(aimX: number, aimY: number, power: number, isCharging: boolean): void {
    this.aimX = aimX;
    this.aimY = aimY;
    this.chargePower = power;
    this.isCharging = isCharging;
  }

  public isShotInFlight(): boolean {
    return this.golfFlight !== null || this.dartFlight !== null;
  }

  public clearRoundVisuals(): void {
    // Clear stuck darts
    for (const s of this.stuckDarts) {
      this.dartboardGroup.remove(s.group);
    }
    this.stuckDarts.length = 0;
    this.dartColorCursor = 0;

    // Reset golf ball to tee
    this.golfCupDropAnim = 0;
    this.golfBall.position.set(0, GOLF_SURFACE_Y + 0.052, GOLF_TEE_Z);
    this.golfBall.scale.setScalar(1);
    for (const t of this.ballTrail) {
      t.visible = false;
    }
  }

  public launchShot(result: ShotResult, onImpact: () => void): void {
    if (result.mode === 'golf') {
      this.launchGolfBall(result, onImpact);
    } else {
      this.launchDart(result, onImpact);
    }
  }

  private launchGolfBall(result: ShotResult, onImpact: () => void): void {
    this.golfCupDropAnim = 0;
    this.golfBall.scale.setScalar(1);
    this.golfAimGuide.visible = false;

    const startPos = new THREE.Vector3(0, GOLF_SURFACE_Y + 0.052, GOLF_TEE_Z);
    const endX = THREE.MathUtils.clamp(result.landingX * GOLF_RING_OUTER_RADIUS, -0.84, 0.84);
    const endZ = THREE.MathUtils.clamp(
      GOLF_HOLE_Z - result.landingY * GOLF_RING_OUTER_RADIUS,
      -1.48,
      0.88
    );
    const endPos = new THREE.Vector3(endX, GOLF_SURFACE_Y + 0.052, endZ);

    this.golfBall.position.copy(startPos);
    this.audio.onGolfPutt?.(this.chargePower);
    this.hostPenguin.triggerGesture('bet');

    const dist = startPos.distanceTo(endPos);
    this.golfFlight = {
      startPos,
      endPos,
      controlX: endX * 0.55 - result.windApplied.x * 0.6,
      elapsed: 0,
      duration: THREE.MathUtils.clamp(0.75 + dist * 0.24, 0.78, 1.35),
      isHoleInOne: result.ring.id === 'bullseye',
      result,
      onComplete: onImpact,
    };
  }

  private launchDart(result: ShotResult, onImpact: () => void): void {
    this.dartAimReticle.visible = false;
    const color = DART_FLIGHT_COLORS[this.dartColorCursor % DART_FLIGHT_COLORS.length];
    this.dartColorCursor += 1;

    const dart = buildDartMesh(color);
    const startPos = new THREE.Vector3(this.aimX * 0.28, -0.24, 2.25);
    const targetX = THREE.MathUtils.clamp(
      result.landingX * DARTBOARD_RADIUS,
      -DARTBOARD_RADIUS * 1.15,
      DARTBOARD_RADIUS * 1.15
    );
    const targetY = THREE.MathUtils.clamp(
      result.landingY * DARTBOARD_RADIUS,
      -DARTBOARD_RADIUS * 1.15,
      DARTBOARD_RADIUS * 1.15
    );
    const endPos = new THREE.Vector3(targetX, targetY, 0.08);

    dart.position.copy(startPos);
    this.dartboardGroup.add(dart);

    this.audio.onDartThrow?.();
    this.hostPenguin.triggerGesture('bet');

    this.dartFlight = {
      dart,
      startPos,
      endPos,
      arcHeight: 0.34,
      elapsed: 0,
      duration: 0.42,
      result,
      onComplete: onImpact,
    };
  }

  private triggerPenguinReactions(multiplier: number): void {
    this.pulseFlash = multiplier >= 2.5 ? 1.0 : multiplier > 0 ? 0.45 : 0;
    const gesture: 'win' | 'lose' | 'bet' =
      multiplier >= 2.5 ? 'win' : multiplier <= 0 ? 'lose' : 'bet';

    this.hostPenguin.triggerGesture(gesture);
    this.spectatorPenguins.forEach((spec, idx) => {
      if (this.npcMeta[idx]?.occupied) {
        spec.triggerGesture(gesture);
      }
    });
  }

  public getCameraWorld(mode: PrecisionMode): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    const localPos =
      mode === 'golf'
        ? new THREE.Vector3(0.0, 2.28, 2.72)
        : new THREE.Vector3(0.22, 1.92, 0.72);
    const localLook =
      mode === 'golf'
        ? new THREE.Vector3(0.0, 0.16, -0.42)
        : new THREE.Vector3(0.0, 1.84, -1.66);

    return {
      pos: localPos.applyMatrix4(this.group.matrixWorld),
      lookAt: localLook.applyMatrix4(this.group.matrixWorld),
    };
  }

  public getStandPosWorld(): { pos: THREE.Vector3; yaw: number } {
    this.group.updateMatrixWorld(true);
    const pos = new THREE.Vector3(0, 0, 2.55).applyMatrix4(this.group.matrixWorld);
    return { pos, yaw: this.group.rotation.y + Math.PI };
  }

  public getNpcSeats() {
    return this.npcMeta.map((m) => ({ ...m }));
  }

  public setNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    const meta = this.npcMeta[seatIndex];
    const model = this.spectatorPenguins[seatIndex];
    if (!meta || !model || meta.occupied === occupied) return false;
    meta.occupied = occupied;
    model.setOccupied(occupied);
    return true;
  }

  public getNpcChairWorldPositions() {
    this.group.updateMatrixWorld(true);
    return this.npcMeta.map((meta, idx) => ({
      seatIndex: meta.seatIndex,
      seatLabel: meta.seatLabel,
      npcName: meta.npcName,
      occupied: meta.occupied,
      worldPos: this.npcLocalPositions[idx].clone().applyMatrix4(this.group.matrixWorld),
    }));
  }

  public update(elapsed: number, dt: number): void {
    // Flag fluttering gently in polar breeze
    this.flagPennant.rotation.y = Math.sin(elapsed * 4.2) * 0.18;

    // Update penguins
    this.hostPenguin.update(elapsed, dt);
    for (const spec of this.spectatorPenguins) {
      spec.update(elapsed, dt);
    }

    // Ring glow pulse
    if (this.pulseFlash > 0) {
      this.pulseFlash = Math.max(0, this.pulseFlash - dt * 1.4);
    }
    this.golfRingMeshes.forEach((ring, idx) => {
      const mat = ring.material as THREE.MeshBasicMaterial;
      const base = idx === 0 ? 0.86 : 0.56;
      mat.opacity = Math.min(1, base + Math.sin(elapsed * 3 + idx * 0.8) * 0.08 + this.pulseFlash * 0.28);
    });

    // Aim previews when idle
    if (this.activeMode === 'golf' && !this.golfFlight) {
      this.golfAimGuide.visible = true;
      this.golfAimGuide.rotation.y = -this.aimX * 0.42;
      const lenScale = this.isCharging ? 0.45 + this.chargePower * 1.35 : 0.95;
      this.golfAimArrow.scale.set(1, lenScale, 1);
      this.golfAimArrow.position.z = -0.42 * lenScale;
    } else {
      this.golfAimGuide.visible = false;
    }

    if (this.activeMode === 'darts' && !this.dartFlight) {
      this.dartAimReticle.visible = true;
      const rx = this.aimX * DARTBOARD_RADIUS * 0.92;
      const ry = (this.aimY * 0.45 + (this.chargePower - 0.5) * 1.6) * DARTBOARD_RADIUS * 0.65;
      this.dartAimReticle.position.set(
        THREE.MathUtils.clamp(rx, -DARTBOARD_RADIUS, DARTBOARD_RADIUS),
        THREE.MathUtils.clamp(ry, -DARTBOARD_RADIUS, DARTBOARD_RADIUS),
        0.045
      );
      const s = this.isCharging ? 0.82 + Math.sin(elapsed * 18) * 0.08 : 1 + Math.sin(elapsed * 4) * 0.05;
      this.dartAimReticle.scale.setScalar(s);
    } else {
      this.dartAimReticle.visible = false;
    }

    // Active Golf Ball Roll Animation
    if (this.golfFlight) {
      const f = this.golfFlight;
      f.elapsed += dt;
      const rawT = Math.min(1, f.elapsed / f.duration);
      // Smooth cubic ease-out deceleration on ice
      const t = 1 - Math.pow(1 - rawT, 3);

      const oneMinus = 1 - t;
      const bx =
        oneMinus * oneMinus * f.startPos.x +
        2 * oneMinus * t * f.controlX +
        t * t * f.endPos.x;
      const bz = THREE.MathUtils.lerp(f.startPos.z, f.endPos.z, t);
      this.golfBall.position.set(bx, GOLF_SURFACE_Y + 0.052, bz);
      this.golfBall.rotation.x -= dt * (1 - rawT) * 18;

      // Update short glowing trail behind ball
      for (let i = 0; i < this.ballTrail.length; i++) {
        const lagT = Math.max(0, rawT - (i + 1) * 0.045);
        const easedLag = 1 - Math.pow(1 - lagT, 3);
        const om = 1 - easedLag;
        const tx =
          om * om * f.startPos.x +
          2 * om * easedLag * f.controlX +
          easedLag * easedLag * f.endPos.x;
        const tz = THREE.MathUtils.lerp(f.startPos.z, f.endPos.z, easedLag);
        const trail = this.ballTrail[i];
        trail.visible = rawT < 0.96 && lagT > 0.01;
        trail.position.set(tx, GOLF_SURFACE_Y + 0.036, tz);
        const fade = (1 - i / this.ballTrail.length) * (1 - rawT * 0.85);
        trail.scale.setScalar(Math.max(0.25, fade));
        (trail.material as THREE.MeshBasicMaterial).opacity = fade * 0.55;
      }

      if (rawT >= 1) {
        const finished = f;
        this.golfFlight = null;
        for (const tr of this.ballTrail) tr.visible = false;

        if (finished.isHoleInOne) {
          this.golfCupDropAnim = 1;
          this.audio.onGolfCupDrop?.();
        }
        this.audio.onResultChord?.(finished.result.multiplier);
        this.triggerPenguinReactions(finished.result.multiplier);
        finished.onComplete();
      }
    } else if (this.golfCupDropAnim > 0) {
      // Gently sink ball into the cup on Hole-in-One
      this.golfCupDropAnim = Math.max(0, this.golfCupDropAnim - dt * 2.8);
      this.golfBall.position.x = THREE.MathUtils.lerp(this.golfBall.position.x, 0, dt * 10);
      this.golfBall.position.z = THREE.MathUtils.lerp(this.golfBall.position.z, GOLF_HOLE_Z, dt * 10);
      this.golfBall.position.y = GOLF_SURFACE_Y - 0.02 + this.golfCupDropAnim * 0.06;
    }

    // Active Dart Flight Animation
    if (this.dartFlight) {
      const f = this.dartFlight;
      f.elapsed += dt;
      const t = Math.min(1, f.elapsed / f.duration);

      const px = THREE.MathUtils.lerp(f.startPos.x, f.endPos.x, t);
      const py =
        THREE.MathUtils.lerp(f.startPos.y, f.endPos.y, t) + Math.sin(t * Math.PI) * f.arcHeight;
      const pz = THREE.MathUtils.lerp(f.startPos.z, f.endPos.z, t);
      f.dart.position.set(px, py, pz);

      // Pitch follows arc tangent + subtle barrel spin
      f.dart.rotation.x = (0.5 - t) * 0.42;
      f.dart.rotation.z += dt * 14;

      if (t >= 1) {
        const finished = f;
        this.dartFlight = null;
        finished.dart.position.copy(finished.endPos);
        finished.dart.rotation.x = -0.04;
        this.stuckDarts.push({ group: finished.dart, wobbleTime: 0.28 });

        this.audio.onDartImpact?.(finished.result.multiplier > 0);
        this.audio.onResultChord?.(finished.result.multiplier);
        this.triggerPenguinReactions(finished.result.multiplier);
        finished.onComplete();
      }
    }

    // Subtle impact wobble on newly stuck darts
    for (const s of this.stuckDarts) {
      if (s.wobbleTime > 0) {
        s.wobbleTime = Math.max(0, s.wobbleTime - dt);
        const amp = (s.wobbleTime / 0.28) * 0.08;
        s.group.rotation.y = Math.sin(s.wobbleTime * 68) * amp;
      } else {
        s.group.rotation.y = 0;
      }
    }
  }
}
