import * as THREE from 'three';
import {
  FISH_RUN_DIFFICULTIES,
  FISH_RUN_TOTAL_STEPS,
  FishRunRisk,
  PredatorSpecies,
} from '../fishrun/fishRunEngine';
import { PenguinModel } from './penguinModel';

export interface FishRun3DAudioHooks {
  onSwimStep?: (step: number, totalSteps: number) => void;
  onPredatorChomp?: () => void;
  onCashOut?: (multiplier: number) => void;
}

interface StylizedFishRig {
  group: THREE.Group;
  tailPivot: THREE.Group;
  jawPivot?: THREE.Group;
  leftFin: THREE.Mesh;
  rightFin: THREE.Mesh;
}

interface LaneVisual {
  buoyMat: THREE.MeshStandardMaterial;
  stripMat: THREE.MeshBasicMaterial;
  signMesh: THREE.Mesh;
  buoyGroup: THREE.Group;
  baseY: number;
  x: number;
}

interface BubbleParticle {
  x: number;
  y: number;
  z: number;
  speed: number;
  scale: number;
  phase: number;
  burstLife: number;
}

const CHANNEL_LEN = 4.6;
const CHANNEL_DEPTH = 1.42;
const WATER_FLOOR_Y = 0.84;
const WATER_SURFACE_Y = 1.66;
const LANE_START_X = -2.0;
const LANE_END_X = 2.0;

function laneIndexToX(stepIndex: number): number {
  const t = stepIndex / FISH_RUN_TOTAL_STEPS;
  return THREE.MathUtils.lerp(LANE_START_X, LANE_END_X, t);
}

/** Builds a lightweight stylized 3D fish with articulated tail and optional biting lower jaw. */
function buildStylizedFish(options: {
  bodyColor: number;
  bellyColor: number;
  finColor: number;
  scale: number;
  predatorSpecies?: PredatorSpecies;
}): StylizedFishRig {
  const { bodyColor, bellyColor, finColor, scale, predatorSpecies } = options;
  const group = new THREE.Group();
  group.scale.setScalar(scale);

  const matBody = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.28,
    metalness: 0.12,
  });
  const matBelly = new THREE.MeshStandardMaterial({
    color: bellyColor,
    roughness: 0.35,
    metalness: 0.08,
  });
  const matFin = new THREE.MeshStandardMaterial({
    color: finColor,
    roughness: 0.32,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const matEyeWhite = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const matPupil = new THREE.MeshBasicMaterial({ color: 0x090d16 });

  const isPuffer = predatorSpecies === 'puffer';
  const isShark = predatorSpecies === 'shark';
  const isOrca = predatorSpecies === 'orca';

  // Main body (aligned along +X facing forward)
  const bodyGeo = new THREE.SphereGeometry(0.16, 16, 12);
  if (isPuffer) {
    bodyGeo.scale(1.25, 1.12, 1.05);
  } else if (isShark || isOrca) {
    bodyGeo.scale(2.15, 0.92, 0.85);
  } else {
    bodyGeo.scale(1.65, 0.95, 0.72);
  }
  const body = new THREE.Mesh(bodyGeo, matBody);
  group.add(body);

  // Belly patch
  const bellyGeo = new THREE.SphereGeometry(0.145, 12, 10);
  if (isPuffer) {
    bellyGeo.scale(1.1, 0.9, 0.95);
  } else if (isShark || isOrca) {
    bellyGeo.scale(1.85, 0.62, 0.75);
  } else {
    bellyGeo.scale(1.38, 0.65, 0.64);
  }
  const belly = new THREE.Mesh(bellyGeo, matBelly);
  belly.position.set(0.02, -0.052, 0);
  group.add(belly);

  // Orca signature white eye patches
  if (isOrca) {
    const patchGeo = new THREE.SphereGeometry(0.045, 8, 8);
    patchGeo.scale(1.5, 0.7, 0.4);
    for (const side of [-1, 1]) {
      const patch = new THREE.Mesh(patchGeo, matBelly);
      patch.position.set(0.14, 0.04, side * 0.11);
      group.add(patch);
    }
  }

  // Puffer spines
  if (isPuffer) {
    const spineGeo = new THREE.ConeGeometry(0.022, 0.09, 6);
    const dirs: Array<[number, number, number]> = [
      [0, 1, 0],
      [0.45, 0.8, 0.4],
      [0.45, 0.8, -0.4],
      [-0.45, 0.8, 0.4],
      [-0.45, 0.8, -0.4],
      [0, 0.25, 1],
      [0, 0.25, -1],
      [-0.5, 0.1, 0.85],
      [-0.5, 0.1, -0.85],
    ];
    for (const [dx, dy, dz] of dirs) {
      const v = new THREE.Vector3(dx, dy, dz).normalize();
      const spine = new THREE.Mesh(spineGeo, matFin);
      spine.position.copy(v).multiplyScalar(0.19);
      spine.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      group.add(spine);
    }
  }

  // Dorsal fin
  const dorsalGeo = new THREE.ConeGeometry(
    isShark || isOrca ? 0.09 : 0.055,
    isOrca ? 0.28 : isShark ? 0.22 : 0.12,
    4
  );
  dorsalGeo.scale(1.3, 1.0, 0.28);
  const dorsal = new THREE.Mesh(dorsalGeo, matFin);
  dorsal.position.set(isShark || isOrca ? -0.02 : -0.03, isPuffer ? 0.18 : 0.17, 0);
  dorsal.rotation.z = 0.28;
  group.add(dorsal);

  // Side pectoral fins
  const finGeo = new THREE.ConeGeometry(0.045, 0.14, 4);
  finGeo.scale(1.0, 1.0, 0.26);
  const leftFin = new THREE.Mesh(finGeo, matFin);
  leftFin.position.set(0.03, -0.03, 0.12);
  leftFin.rotation.set(0.95, 0.2, 0.45);
  const rightFin = new THREE.Mesh(finGeo, matFin);
  rightFin.position.set(0.03, -0.03, -0.12);
  rightFin.rotation.set(-0.95, -0.2, 0.45);
  group.add(leftFin, rightFin);

  // Articulated Tail Pivot (swings sinusoidally around Y)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(isShark || isOrca ? -0.32 : isPuffer ? -0.19 : -0.24, 0, 0);

  const tailTopGeo = new THREE.ConeGeometry(0.055, isShark || isOrca ? 0.24 : 0.15, 4);
  tailTopGeo.scale(0.85, 1.0, 0.24);
  const tailTop = new THREE.Mesh(tailTopGeo, matFin);
  tailTop.position.set(-0.08, 0.06, 0);
  tailTop.rotation.z = 0.92;

  const tailBotGeo = new THREE.ConeGeometry(0.048, isShark || isOrca ? 0.19 : 0.13, 4);
  tailBotGeo.scale(0.85, 1.0, 0.24);
  const tailBot = new THREE.Mesh(tailBotGeo, matFin);
  tailBot.position.set(-0.08, -0.05, 0);
  tailBot.rotation.z = 2.22;

  tailPivot.add(tailTop, tailBot);
  group.add(tailPivot);

  // Eyes (both sides)
  const eyeX = isShark || isOrca ? 0.22 : isPuffer ? 0.12 : 0.16;
  const eyeY = isPuffer ? 0.055 : 0.042;
  const eyeZ = isPuffer ? 0.125 : 0.088;
  const eyeGeo = new THREE.SphereGeometry(predatorSpecies ? 0.034 : 0.032, 10, 8);
  const pupilGeo = new THREE.SphereGeometry(predatorSpecies ? 0.019 : 0.018, 8, 6);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, matEyeWhite);
    eye.position.set(eyeX, eyeY, side * eyeZ);
    const pupil = new THREE.Mesh(pupilGeo, matPupil);
    pupil.position.set(eyeX + 0.014, eyeY, side * (eyeZ + 0.018));
    group.add(eye, pupil);
  }

  // Articulated Jaw + Teeth for predators
  let jawPivot: THREE.Group | undefined;
  if (predatorSpecies) {
    jawPivot = new THREE.Group();
    jawPivot.position.set(isPuffer ? 0.08 : 0.16, -0.055, 0);

    const jawMesh = new THREE.Mesh(
      new THREE.BoxGeometry(isPuffer ? 0.16 : 0.22, 0.055, 0.15),
      matBelly
    );
    jawMesh.position.set(0.08, -0.015, 0);
    jawPivot.add(jawMesh);

    const matMouth = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
    const innerMouth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.12), matMouth);
    innerMouth.position.set(0.06, 0.015, 0);
    jawPivot.add(innerMouth);

    const toothGeo = new THREE.ConeGeometry(0.015, 0.042, 4);
    const matTooth = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const tz of [-0.048, -0.016, 0.016, 0.048]) {
      const tooth = new THREE.Mesh(toothGeo, matTooth);
      tooth.position.set(0.15, 0.025, tz);
      jawPivot.add(tooth);
    }

    group.add(jawPivot);
  }

  return { group, tailPivot, jawPivot, leftFin, rightFin };
}

function createMultiplierSignTexture(text: string, bgColor: string, borderColor: string, textColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 128, 64);
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(4, 6, 120, 52, 14);
  ctx.fill();

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = 'bold 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class FishRunTank3D {
  public readonly group = new THREE.Group();
  private readonly audioHooks: FishRun3DAudioHooks;

  // Marquee scoreboard canvas
  private readonly marqueeCanvas: HTMLCanvasElement;
  private readonly marqueeCtx: CanvasRenderingContext2D;
  private readonly marqueeTex: THREE.CanvasTexture;

  // Lane visuals (steps 1..10)
  private readonly lanes: LaneVisual[] = [];
  private currentRisk: FishRunRisk = 'normal';
  private currentStep = 0;
  private currentStatus: 'idle' | 'active' | 'cashed_out' | 'eaten' = 'idle';

  // Fish actors
  private readonly playerFish: StylizedFishRig;
  private readonly ambientFish: Array<{
    rig: StylizedFishRig;
    baseY: number;
    z: number;
    speed: number;
    dir: number;
    phase: number;
  }> = [];
  private readonly predators: Record<PredatorSpecies, StylizedFishRig>;
  private activePredatorSpecies: PredatorSpecies = 'shark';

  // Player fish motion state
  private fishX = LANE_START_X;
  private fishTargetX = LANE_START_X;
  private fishY = 1.24;
  private fishVisible = true;
  private fishDashBoost = 0;

  // Predator ambush animation state
  private predatorAnimActive = false;
  private predatorAnimTime = 0;
  private predatorTargetX = 0;
  private predatorChompFired = false;
  private predatorOnComplete: (() => void) | null = null;
  private cameraShakeTime = 0;

  // Rising bubbles (InstancedMesh)
  private readonly bubbleInst: THREE.InstancedMesh;
  private readonly bubbles: BubbleParticle[] = [];
  private readonly dummyObj = new THREE.Object3D();

  // Animated water surface
  private readonly waterSurfaceMesh: THREE.Mesh;

  // Chibi Vinyl Host + 2 Spectators
  private readonly hostPenguin: PenguinModel;
  private readonly spectators: PenguinModel[];
  private readonly npcMeta = [
    { seatIndex: 0, seatLabel: 'Acuario Izq.', npcName: 'Capitán Aleta', occupied: true },
    { seatIndex: 1, seatLabel: 'Acuario Der.', npcName: 'Sra. Coral', occupied: true },
  ];
  private readonly npcChairLocalPositions = [
    new THREE.Vector3(-2.65, 0, 0.85),
    new THREE.Vector3(2.65, 0, 0.85),
  ];

  constructor(audioHooks: FishRun3DAudioHooks = {}) {
    this.audioHooks = audioHooks;

    // Shared materials
    const matPedestal = new THREE.MeshStandardMaterial({
      color: 0x0b1f30,
      roughness: 0.4,
      metalness: 0.28,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.28,
      metalness: 0.84,
    });
    const matIceTrim = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      roughness: 0.2,
      metalness: 0.15,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.4,
    });
    const matGlass = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.08,
      metalness: 0.12,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const matWaterVolume = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });

    // 1. Base Pedestal
    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(CHANNEL_LEN + 0.28, WATER_FLOOR_Y, CHANNEL_DEPTH + 0.22),
      matPedestal
    );
    pedestal.position.set(0, WATER_FLOOR_Y / 2, 0);
    this.group.add(pedestal);

    // Pedestal brass rails & cyan neon accent
    const topRim = new THREE.Mesh(
      new THREE.BoxGeometry(CHANNEL_LEN + 0.36, 0.07, CHANNEL_DEPTH + 0.3),
      matBrass
    );
    topRim.position.set(0, WATER_FLOOR_Y + 0.02, 0);
    this.group.add(topRim);

    const frontNeon = new THREE.Mesh(
      new THREE.BoxGeometry(CHANNEL_LEN + 0.16, 0.05, 0.05),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    frontNeon.position.set(0, 0.22, (CHANNEL_DEPTH + 0.22) / 2 + 0.02);
    this.group.add(frontNeon);

    // Tank sandy/icy seabed
    const seabed = new THREE.Mesh(
      new THREE.BoxGeometry(CHANNEL_LEN, 0.06, CHANNEL_DEPTH),
      new THREE.MeshStandardMaterial({
        color: 0x0c344d,
        roughness: 0.65,
        metalness: 0.1,
      })
    );
    seabed.position.set(0, WATER_FLOOR_Y + 0.03, 0);
    this.group.add(seabed);

    // 2. Water Volume + Surface + Glass Walls
    const waterHeight = WATER_SURFACE_Y - WATER_FLOOR_Y;
    const waterBox = new THREE.Mesh(
      new THREE.BoxGeometry(CHANNEL_LEN - 0.06, waterHeight, CHANNEL_DEPTH - 0.06),
      matWaterVolume
    );
    waterBox.position.set(0, WATER_FLOOR_Y + waterHeight / 2, 0);
    this.group.add(waterBox);

    this.waterSurfaceMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(CHANNEL_LEN - 0.06, CHANNEL_DEPTH - 0.06, 12, 4),
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        roughness: 0.12,
        metalness: 0.2,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
      })
    );
    this.waterSurfaceMesh.rotation.x = -Math.PI / 2;
    this.waterSurfaceMesh.position.set(0, WATER_SURFACE_Y, 0);
    this.group.add(this.waterSurfaceMesh);

    // Front & side glass panels + brass corner posts
    const glassHeight = waterHeight + 0.18;
    const frontGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(CHANNEL_LEN, glassHeight),
      matGlass
    );
    frontGlass.position.set(0, WATER_FLOOR_Y + glassHeight / 2, CHANNEL_DEPTH / 2 + 0.01);
    const backGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(CHANNEL_LEN, glassHeight),
      matGlass
    );
    backGlass.position.set(0, WATER_FLOOR_Y + glassHeight / 2, -CHANNEL_DEPTH / 2 - 0.01);
    backGlass.rotation.y = Math.PI;
    this.group.add(frontGlass, backGlass);

    const postGeo = new THREE.CylinderGeometry(0.05, 0.05, glassHeight + 0.08, 10);
    for (const px of [-CHANNEL_LEN / 2, CHANNEL_LEN / 2]) {
      for (const pz of [-CHANNEL_DEPTH / 2, CHANNEL_DEPTH / 2]) {
        const post = new THREE.Mesh(postGeo, matBrass);
        post.position.set(px, WATER_FLOOR_Y + glassHeight / 2, pz);
        this.group.add(post);
      }
    }

    // 3. Overhead Luminous Marquee & Multiplier Scoreboard
    const archPoleGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.35, 10);
    for (const px of [-CHANNEL_LEN / 2 + 0.15, CHANNEL_LEN / 2 - 0.15]) {
      const pole = new THREE.Mesh(archPoleGeo, matIceTrim);
      pole.position.set(px, WATER_FLOOR_Y + glassHeight + 0.62, -CHANNEL_DEPTH / 2);
      this.group.add(pole);
    }

    this.marqueeCanvas = document.createElement('canvas');
    this.marqueeCanvas.width = 768;
    this.marqueeCanvas.height = 160;
    this.marqueeCtx = this.marqueeCanvas.getContext('2d')!;
    this.marqueeTex = new THREE.CanvasTexture(this.marqueeCanvas);

    const marqueeFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.85, 0.72, 0.14),
      matPedestal
    );
    marqueeFrame.position.set(0, 2.78, -CHANNEL_DEPTH / 2);
    this.group.add(marqueeFrame);

    const marqueeScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(3.7, 0.62),
      new THREE.MeshBasicMaterial({ map: this.marqueeTex })
    );
    marqueeScreen.position.set(0, 2.78, -CHANNEL_DEPTH / 2 + 0.08);
    this.group.add(marqueeScreen);

    // 4. Start Gate (Lane 0) & 10 Multiplier Lanes + Buoys
    const startPad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.2, 0.04, 16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    startPad.position.set(LANE_START_X, WATER_FLOOR_Y + 0.07, 0.05);
    this.group.add(startPad);

    const buoySphereGeo = new THREE.SphereGeometry(0.065, 10, 8);
    const buoyPinGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.14, 6);
    const stripGeo = new THREE.BoxGeometry(0.035, 0.025, CHANNEL_DEPTH - 0.18);
    const signPlaneGeo = new THREE.PlaneGeometry(0.36, 0.18);

    for (let step = 1; step <= FISH_RUN_TOTAL_STEPS; step++) {
      const x = laneIndexToX(step);
      const stripMat = new THREE.MeshBasicMaterial({
        color: 0x1e4e68,
        transparent: true,
        opacity: 0.55,
      });
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(x, WATER_FLOOR_Y + 0.07, 0);
      this.group.add(strip);

      const buoyGroup = new THREE.Group();
      buoyGroup.position.set(x, WATER_SURFACE_Y, -0.32);

      const buoyMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0c4a6e,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      });
      const buoySphere = new THREE.Mesh(buoySphereGeo, buoyMat);
      const pin = new THREE.Mesh(buoyPinGeo, matBrass);
      pin.position.y = 0.09;

      const signMesh = new THREE.Mesh(
        signPlaneGeo,
        new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide })
      );
      signMesh.position.set(0, 0.23, 0.02);

      buoyGroup.add(buoySphere, pin, signMesh);
      this.group.add(buoyGroup);

      this.lanes.push({
        buoyMat,
        stripMat,
        signMesh,
        buoyGroup,
        baseY: WATER_SURFACE_Y,
        x,
      });
    }

    // 5. Player Fish (bright golden-coral hero fish)
    this.playerFish = buildStylizedFish({
      bodyColor: 0xf59e0b,
      bellyColor: 0xfef3c7,
      finColor: 0xfb7185,
      scale: 0.78,
    });
    this.playerFish.group.position.set(LANE_START_X, this.fishY, 0.14);
    this.group.add(this.playerFish.group);

    // 6. Ambient background mid-size fish
    const ambientSpecs = [
      { bodyColor: 0x38bdf8, bellyColor: 0xe0f2fe, finColor: 0x818cf8, scale: 0.52, y: 1.05, z: -0.35, speed: 0.42, dir: 1 },
      { bodyColor: 0x2dd4bf, bellyColor: 0xccfbf1, finColor: 0x34d399, scale: 0.48, y: 1.44, z: -0.42, speed: 0.36, dir: -1 },
    ];
    ambientSpecs.forEach((spec, i) => {
      const rig = buildStylizedFish({
        bodyColor: spec.bodyColor,
        bellyColor: spec.bellyColor,
        finColor: spec.finColor,
        scale: spec.scale,
      });
      rig.group.position.set(-1.2 + i * 2.2, spec.y, spec.z);
      rig.group.rotation.y = spec.dir > 0 ? 0 : Math.PI;
      this.group.add(rig.group);
      this.ambientFish.push({
        rig,
        baseY: spec.y,
        z: spec.z,
        speed: spec.speed,
        dir: spec.dir,
        phase: i * 2.3,
      });
    });

    // 7. Giant Predators (hidden below tank until ambush!)
    this.predators = {
      puffer: buildStylizedFish({
        bodyColor: 0x7c3aed,
        bellyColor: 0xddd6fe,
        finColor: 0xf43f5e,
        scale: 2.1,
        predatorSpecies: 'puffer',
      }),
      shark: buildStylizedFish({
        bodyColor: 0x334155,
        bellyColor: 0xe2e8f0,
        finColor: 0x1e293b,
        scale: 2.15,
        predatorSpecies: 'shark',
      }),
      orca: buildStylizedFish({
        bodyColor: 0x0f172a,
        bellyColor: 0xf8fafc,
        finColor: 0x1e293b,
        scale: 2.35,
        predatorSpecies: 'orca',
      }),
    };
    for (const species of Object.keys(this.predators) as PredatorSpecies[]) {
      const p = this.predators[species];
      p.group.visible = false;
      this.group.add(p.group);
    }

    // 8. Rising Bubbles InstancedMesh
    const bubbleCount = 38;
    this.bubbleInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.032, 8, 6),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.62,
      }),
      bubbleCount
    );
    for (let i = 0; i < bubbleCount; i++) {
      this.bubbles.push({
        x: (Math.random() - 0.5) * (CHANNEL_LEN - 0.3),
        y: WATER_FLOOR_Y + 0.08 + Math.random() * (waterHeight - 0.14),
        z: (Math.random() - 0.5) * (CHANNEL_DEPTH - 0.3),
        speed: 0.24 + Math.random() * 0.34,
        scale: 0.55 + Math.random() * 0.85,
        phase: Math.random() * Math.PI * 2,
        burstLife: 0,
      });
    }
    this.group.add(this.bubbleInst);

    // 9. Chibi Vinyl Host Penguin (behind tank) + 2 Spectators on stools
    this.hostPenguin = new PenguinModel('dealer', 0.4, 0.94, false);
    this.hostPenguin.group.position.set(0, 0.34, -CHANNEL_DEPTH / 2 - 0.55);
    this.hostPenguin.group.rotation.y = 0; // Facing +Z (toward the tank & player)
    this.group.add(this.hostPenguin.group);

    const matVelvet = new THREE.MeshStandardMaterial({
      color: 0x0f2e42,
      roughness: 0.78,
      metalness: 0.06,
    });
    this.npcChairLocalPositions.forEach((pos) => {
      const stool = new THREE.Group();
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.14, 0.52, 10), matBrass);
      ped.position.y = 0.26;
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.12, 14), matVelvet);
      cushion.position.y = 0.54;
      stool.add(ped, cushion);
      stool.position.copy(pos);
      this.group.add(stool);
    });

    const specLeft = new PenguinModel('scarf', 1.4, 0.9, false);
    specLeft.group.position.set(this.npcChairLocalPositions[0].x, 0.48, this.npcChairLocalPositions[0].z);
    specLeft.group.rotation.y = Math.PI * 0.35;

    const specRight = new PenguinModel('monocle', 2.9, 0.9, false);
    specRight.group.position.set(this.npcChairLocalPositions[1].x, 0.48, this.npcChairLocalPositions[1].z);
    specRight.group.rotation.y = -Math.PI * 0.35;

    this.spectators = [specLeft, specRight];
    this.group.add(specLeft.group, specRight.group);

    this.rebuildLaneSigns('normal');
    this.redrawMarquee('GLACIAL FISH RUN', 'LISTO PARA NADAR · ×1.00', '#38bdf8');
  }

  public getNpcSeats() {
    return this.npcMeta.map((m) => ({ ...m }));
  }

  public setNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    const meta = this.npcMeta[seatIndex];
    const model = this.spectators[seatIndex];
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
      worldPos: this.npcChairLocalPositions[idx].clone().applyMatrix4(this.group.matrixWorld),
    }));
  }

  public getCameraWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    return {
      pos: new THREE.Vector3(0, 2.38, 3.62).applyMatrix4(this.group.matrixWorld),
      lookAt: new THREE.Vector3(0, 1.48, -0.05).applyMatrix4(this.group.matrixWorld),
    };
  }

  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const pos = new THREE.Vector3(0, 0, 2.18).applyMatrix4(this.group.matrixWorld);
    const rotY = this.group.rotation.y;
    return {
      pos,
      facingYaw: rotY + Math.PI,
      cameraYaw: rotY,
    };
  }

  public getCameraShakeOffset(out: THREE.Vector3): THREE.Vector3 {
    if (this.cameraShakeTime <= 0) {
      return out.set(0, 0, 0);
    }
    const mag = Math.min(1, this.cameraShakeTime / 0.4) * 0.085;
    out.set(
      (Math.random() - 0.5) * mag * 2,
      (Math.random() - 0.5) * mag * 2,
      (Math.random() - 0.5) * mag
    );
    return out;
  }

  public isAnimatingPredator(): boolean {
    return this.predatorAnimActive;
  }

  public rebuildLaneSigns(risk: FishRunRisk): void {
    this.currentRisk = risk;
    const multipliers = FISH_RUN_DIFFICULTIES[risk].multipliers;
    const borderByRisk: Record<FishRunRisk, string> = {
      calm: '#34d399',
      normal: '#38bdf8',
      voracious: '#fb7185',
    };

    for (let i = 0; i < this.lanes.length; i++) {
      const lane = this.lanes[i];
      const m = multipliers[i];
      const label = m >= 10 ? `${m.toFixed(0)}×` : `${m.toFixed(2)}×`;
      const mat = lane.signMesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.map = createMultiplierSignTexture(label, 'rgba(6, 22, 36, 0.9)', borderByRisk[risk], '#f0f9ff');
      mat.needsUpdate = true;
    }
    this.updateLaneHighlights();
  }

  public startRoundVisual(risk: FishRunRisk): void {
    if (risk !== this.currentRisk) {
      this.rebuildLaneSigns(risk);
    }
    this.currentStatus = 'active';
    this.currentStep = 0;
    this.predatorAnimActive = false;
    for (const species of Object.keys(this.predators) as PredatorSpecies[]) {
      this.predators[species].group.visible = false;
    }
    this.fishVisible = true;
    this.playerFish.group.visible = true;
    this.fishX = LANE_START_X;
    this.fishTargetX = LANE_START_X;
    this.fishY = 1.24;
    this.fishDashBoost = 0.35;

    this.hostPenguin.triggerGesture('bet');
    this.triggerSpectatorGestures('thinking');
    this.updateLaneHighlights();
    this.redrawMarquee(
      `GLACIAL FISH RUN · ${FISH_RUN_DIFFICULTIES[risk].label.toUpperCase()}`,
      'CARRIL 0 · ¡AVANZA O RETÍRATE!',
      '#38bdf8'
    );
  }

  public triggerSafeStepVisual(step: number, multiplier: number, isMaxWin: boolean): void {
    this.currentStep = step;
    this.currentStatus = isMaxWin ? 'cashed_out' : 'active';
    this.fishTargetX = laneIndexToX(step);
    this.fishDashBoost = 1.0;
    this.spawnBubbleBurst(this.fishTargetX, 1.2, 0.14, 10);

    this.audioHooks.onSwimStep?.(step, FISH_RUN_TOTAL_STEPS);

    if (isMaxWin) {
      this.hostPenguin.triggerGesture('win');
      this.triggerSpectatorGestures('win');
      this.audioHooks.onCashOut?.(multiplier);
      this.redrawMarquee(
        '¡CRUCE COMPLETADO!',
        `PREMIO MÁXIMO ×${multiplier.toFixed(2)}`,
        '#fbbf24'
      );
    } else {
      this.hostPenguin.triggerGesture('check');
      this.triggerSpectatorGestures('check');
      this.redrawMarquee(
        `CARRIL ${step}/${FISH_RUN_TOTAL_STEPS} · ¡A SALVO!`,
        `MULTIPLICADOR ACTUAL ×${multiplier.toFixed(2)}`,
        '#34d399'
      );
    }
    this.updateLaneHighlights();
  }

  public triggerCashOutVisual(step: number, multiplier: number, payout: number): void {
    this.currentStatus = 'cashed_out';
    this.currentStep = step;
    this.fishDashBoost = 0.8;
    this.spawnBubbleBurst(this.fishX, 1.35, 0.14, 14);

    this.audioHooks.onCashOut?.(multiplier);
    this.hostPenguin.triggerGesture('win');
    this.triggerSpectatorGestures(multiplier >= 2.2 ? 'win' : 'check');
    this.updateLaneHighlights();
    this.redrawMarquee(
      `¡RETIRADO EN CARRIL ${step}!`,
      `×${multiplier.toFixed(2)} · +${payout.toLocaleString('es-ES')} 🐟`,
      '#fbbf24'
    );
  }

  public triggerPredatorDefeatVisual(
    failedStep: number,
    species: PredatorSpecies,
    onComplete?: () => void
  ): void {
    this.currentStep = failedStep;
    this.currentStatus = 'eaten';
    this.fishTargetX = laneIndexToX(failedStep);
    this.fishDashBoost = 1.0;

    this.activePredatorSpecies = species;
    for (const sp of Object.keys(this.predators) as PredatorSpecies[]) {
      this.predators[sp].group.visible = sp === species;
    }

    this.predatorAnimActive = true;
    this.predatorAnimTime = 0;
    this.predatorTargetX = this.fishTargetX;
    this.predatorChompFired = false;
    this.predatorOnComplete = onComplete ?? null;

    this.spawnBubbleBurst(this.predatorTargetX, WATER_FLOOR_Y + 0.12, -0.25, 16);
    this.updateLaneHighlights();

    const predatorName =
      species === 'orca' ? 'ORCA ÁRTICA' : species === 'shark' ? 'TIBURÓN GLACIAL' : 'PEZ GLOBO GIGANTE';
    this.redrawMarquee('¡EMBOSCADA!', `${predatorName} DEVORA TU PEZ`, '#fb7185');
  }

  private triggerSpectatorGestures(gesture: 'thinking' | 'check' | 'win' | 'lose'): void {
    this.spectators.forEach((s, idx) => {
      if (this.npcMeta[idx]?.occupied) {
        s.triggerGesture(gesture);
      }
    });
  }

  private spawnBubbleBurst(x: number, y: number, z: number, count: number): void {
    let spawned = 0;
    for (const b of this.bubbles) {
      if (spawned >= count) break;
      if (b.burstLife <= 0) {
        b.x = x + (Math.random() - 0.5) * 0.36;
        b.y = y + (Math.random() - 0.5) * 0.16;
        b.z = z + (Math.random() - 0.5) * 0.28;
        b.speed = 0.72 + Math.random() * 0.65;
        b.scale = 0.9 + Math.random() * 1.1;
        b.burstLife = 0.85;
        spawned++;
      }
    }
  }

  private updateLaneHighlights(): void {
    const riskColor =
      this.currentRisk === 'calm'
        ? 0x34d399
        : this.currentRisk === 'normal'
        ? 0xf59e0b
        : 0xfb7185;

    for (let i = 0; i < this.lanes.length; i++) {
      const stepNum = i + 1;
      const lane = this.lanes[i];

      if (this.currentStatus === 'eaten' && stepNum === this.currentStep) {
        lane.buoyMat.color.setHex(0xf43f5e);
        lane.buoyMat.emissive.setHex(0xbe123c);
        lane.buoyMat.emissiveIntensity = 1.25;
        lane.stripMat.color.setHex(0xf43f5e);
        lane.stripMat.opacity = 0.9;
      } else if (stepNum <= this.currentStep && this.currentStatus !== 'eaten') {
        lane.buoyMat.color.setHex(0x34d399);
        lane.buoyMat.emissive.setHex(0x059669);
        lane.buoyMat.emissiveIntensity = 0.9;
        lane.stripMat.color.setHex(0x34d399);
        lane.stripMat.opacity = 0.8;
      } else if (this.currentStatus === 'active' && stepNum === this.currentStep + 1) {
        lane.buoyMat.color.setHex(riskColor);
        lane.buoyMat.emissive.setHex(riskColor);
        lane.buoyMat.emissiveIntensity = 1.1;
        lane.stripMat.color.setHex(riskColor);
        lane.stripMat.opacity = 0.85;
      } else {
        lane.buoyMat.color.setHex(0x38bdf8);
        lane.buoyMat.emissive.setHex(0x0c4a6e);
        lane.buoyMat.emissiveIntensity = 0.35;
        lane.stripMat.color.setHex(0x1e4e68);
        lane.stripMat.opacity = 0.45;
      }
    }
  }

  private redrawMarquee(title: string, subtitle: string, accent: string): void {
    const ctx = this.marqueeCtx;
    const w = this.marqueeCanvas.width;
    const h = this.marqueeCanvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#041220');
    grad.addColorStop(0.5, '#082238');
    grad.addColorStop(1, '#041220');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = accent;
    ctx.font = 'bold 40px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w / 2, 56);

    ctx.fillStyle = '#f0f9ff';
    ctx.font = 'bold 30px "JetBrains Mono", monospace';
    ctx.fillText(subtitle, w / 2, 114);

    this.marqueeTex.needsUpdate = true;
  }

  public update(elapsed: number, dt: number): void {
    // 1. Update penguins (host + spectators)
    this.hostPenguin.setLookTarget(
      THREE.MathUtils.clamp((this.fishX / CHANNEL_LEN) * 0.9, -0.5, 0.5),
      -0.14
    );
    this.hostPenguin.update(elapsed, dt);
    for (const s of this.spectators) {
      s.update(elapsed, dt);
    }

    // 2. Subtle water surface shimmer & buoy bobbing
    this.waterSurfaceMesh.position.y = WATER_SURFACE_Y + Math.sin(elapsed * 2.1) * 0.012;
    for (let i = 0; i < this.lanes.length; i++) {
      const lane = this.lanes[i];
      lane.buoyGroup.position.y = lane.baseY + Math.sin(elapsed * 2.6 + i * 0.65) * 0.018;
    }

    // 3. Player fish smooth swimming + sinusoidal tail wave
    this.fishDashBoost = Math.max(0, this.fishDashBoost - dt * 2.4);
    const swimAlpha = 1 - Math.exp(-dt * 9.5);
    this.fishX = THREE.MathUtils.lerp(this.fishX, this.fishTargetX, swimAlpha);
    const bobY = Math.sin(elapsed * 4.2) * 0.045;
    this.playerFish.group.position.set(this.fishX, this.fishY + bobY, 0.14);
    this.playerFish.group.visible = this.fishVisible;

    const tailSpeed = 9.0 + this.fishDashBoost * 16.0;
    const tailAmp = 0.28 + this.fishDashBoost * 0.25;
    this.playerFish.tailPivot.rotation.y = Math.sin(elapsed * tailSpeed) * tailAmp;
    this.playerFish.group.rotation.z = Math.cos(elapsed * 4.2) * 0.06;

    // 4. Ambient fish patrolling deeper lanes
    for (const af of this.ambientFish) {
      af.rig.group.position.x += af.dir * af.speed * dt;
      if (af.rig.group.position.x > CHANNEL_LEN * 0.44) {
        af.dir = -1;
        af.rig.group.rotation.y = Math.PI;
      } else if (af.rig.group.position.x < -CHANNEL_LEN * 0.44) {
        af.dir = 1;
        af.rig.group.rotation.y = 0;
      }
      af.rig.group.position.y = af.baseY + Math.sin(elapsed * 2.8 + af.phase) * 0.04;
      af.rig.tailPivot.rotation.y = Math.sin(elapsed * 8.5 + af.phase) * 0.3;
    }

    // 5. Predator ambush sequence (~1.25s total)
    if (this.cameraShakeTime > 0) {
      this.cameraShakeTime = Math.max(0, this.cameraShakeTime - dt);
    }

    if (this.predatorAnimActive) {
      this.predatorAnimTime += dt;
      const t = this.predatorAnimTime;
      const pred = this.predators[this.activePredatorSpecies];
      pred.tailPivot.rotation.y = Math.sin(elapsed * 18.0) * 0.42;

      if (t < 0.42) {
        // Phase A: Emerge swiftly from the deep icy back-bottom toward the player fish, jaws wide open
        const p = THREE.MathUtils.clamp(t / 0.42, 0, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        const startX = this.predatorTargetX + 1.05;
        const px = THREE.MathUtils.lerp(startX, this.predatorTargetX + 0.12, eased);
        const py = THREE.MathUtils.lerp(WATER_FLOOR_Y - 0.15, this.fishY + 0.02, eased);
        const pz = THREE.MathUtils.lerp(-0.55, 0.12, eased);

        pred.group.position.set(px, py, pz);
        pred.group.rotation.set(0, Math.PI, THREE.MathUtils.lerp(0.38, 0.04, eased));
        if (pred.jawPivot) {
          pred.jawPivot.rotation.z = THREE.MathUtils.lerp(-0.1, -0.78, eased);
        }
      } else if (t < 0.72) {
        // Phase B: CHOMP! Snap jaws shut & swallow player fish
        if (!this.predatorChompFired) {
          this.predatorChompFired = true;
          this.fishVisible = false;
          this.playerFish.group.visible = false;
          this.cameraShakeTime = 0.38;
          this.spawnBubbleBurst(this.predatorTargetX, this.fishY, 0.14, 22);
          this.audioHooks.onPredatorChomp?.();
          this.hostPenguin.triggerGesture('lose');
          this.triggerSpectatorGestures('lose');
        }
        const p = (t - 0.42) / 0.3;
        pred.group.position.set(
          this.predatorTargetX + 0.12 - p * 0.25,
          this.fishY + 0.02 + Math.sin(p * Math.PI) * 0.08,
          0.12
        );
        if (pred.jawPivot) {
          pred.jawPivot.rotation.z = THREE.MathUtils.lerp(-0.78, 0.04, Math.min(1, p * 2.4));
        }
      } else if (t < 1.32) {
        // Phase C: Glide back down into the icy depths
        const p = (t - 0.72) / 0.6;
        const eased = p * p;
        pred.group.position.set(
          this.predatorTargetX - 0.13 - eased * 1.1,
          THREE.MathUtils.lerp(this.fishY + 0.02, WATER_FLOOR_Y - 0.35, eased),
          THREE.MathUtils.lerp(0.12, -0.52, eased)
        );
        pred.group.rotation.set(0, Math.PI, -0.35 * eased);
        if (pred.jawPivot) {
          pred.jawPivot.rotation.z = 0;
        }
      } else {
        pred.group.visible = false;
        this.predatorAnimActive = false;
        const cb = this.predatorOnComplete;
        this.predatorOnComplete = null;
        cb?.();
      }
    }

    // 6. Update rising bubbles InstancedMesh
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      b.y += b.speed * dt;
      if (b.burstLife > 0) {
        b.burstLife = Math.max(0, b.burstLife - dt);
      }
      if (b.y > WATER_SURFACE_Y - 0.04) {
        b.y = WATER_FLOOR_Y + 0.08;
        b.x = (Math.random() - 0.5) * (CHANNEL_LEN - 0.3);
        b.z = (Math.random() - 0.5) * (CHANNEL_DEPTH - 0.3);
        b.speed = 0.24 + Math.random() * 0.34;
        b.scale = 0.55 + Math.random() * 0.85;
        b.burstLife = 0;
      }
      const wobbleX = Math.sin(elapsed * 3.0 + b.phase) * 0.025;
      this.dummyObj.position.set(b.x + wobbleX, b.y, b.z);
      this.dummyObj.scale.setScalar(b.scale);
      this.dummyObj.updateMatrix();
      this.bubbleInst.setMatrixAt(i, this.dummyObj.matrix);
    }
    this.bubbleInst.instanceMatrix.needsUpdate = true;
  }
}
