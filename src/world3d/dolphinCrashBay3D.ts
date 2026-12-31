import * as THREE from 'three';
import { DolphinCrashPhase } from '../dolphin/dolphinCrashEngine';
import { PenguinModel } from './penguinModel';

export interface DolphinCrash3DAudioHooks {
  onPulse?: (multiplier: number) => void;
  onCashOut?: (multiplier: number) => void;
  onCrash?: () => void;
}

interface IcebergProp {
  mesh: THREE.Group;
  x: number;
  baseY: number;
  z: number;
  speedFactor: number;
  bobPhase: number;
}

interface BubbleParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface DolphinRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  tailPivot: THREE.Group;
  flukePivot: THREE.Group;
  leftFlipper: THREE.Mesh;
  rightFlipper: THREE.Mesh;
  glowMat: THREE.MeshBasicMaterial;
}

const TANK_WIDTH = 4.3;
const TANK_HEIGHT = 2.05;
const TANK_DEPTH = 1.38;
const TANK_CENTER_Y = 1.98;
const TRAIL_POINTS = 48;

export class DolphinCrashBay3D {
  public readonly group = new THREE.Group();

  private readonly audioHooks: DolphinCrash3DAudioHooks;

  // Dynamic marquee canvas
  private readonly marqueeCanvas: HTMLCanvasElement;
  private readonly marqueeCtx: CanvasRenderingContext2D;
  private readonly marqueeTex: THREE.CanvasTexture;
  private lastMarqueeKey = '';

  // Dolphin rig & trail
  private readonly dolphin: DolphinRig;
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailPositions: Float32Array;
  private readonly trailMat: THREE.LineBasicMaterial;
  private readonly trailGlowMeshes: THREE.Mesh[] = [];
  private readonly trailGlowMat: THREE.MeshBasicMaterial;

  // Aquatic environment
  private readonly waterMat: THREE.MeshStandardMaterial;
  private readonly causticShafts: Array<{ mesh: THREE.Mesh; baseX: number; phase: number }> = [];
  private readonly icebergs: IcebergProp[] = [];
  private readonly bubbles: BubbleParticle[] = [];
  private readonly splashParticles: BubbleParticle[] = [];
  private readonly consoleAccentMat: THREE.MeshBasicMaterial;

  // Chibi Vinyl Penguins (Host + 2 Spectators)
  private readonly hostPenguin: PenguinModel;
  private readonly spectators: PenguinModel[] = [];
  private readonly npcMeta = [
    { seatIndex: 0, seatLabel: 'Mirador Izq.', npcName: 'Capitán Glaciar', occupied: true },
    { seatIndex: 1, seatLabel: 'Mirador Der.', npcName: 'Duquesa Coral', occupied: true },
  ];
  private readonly npcLocalPositions = [
    new THREE.Vector3(-2.65, 0, 1.35),
    new THREE.Vector3(2.65, 0, 1.35),
  ];

  // Live visual state synced from engine
  private phase: DolphinCrashPhase = 'betting';
  private focused = false;
  private multiplier = 1.0;
  private rawMultiplier = 1.0;
  private cashedOut = false;
  private crashAnimTime = 0;
  private crashShake = 0;
  private cashOutFlash = 0;
  private scrollDistance = 0;
  private bubbleSpawnTimer = 0;
  private pulseAudioTimer = 0;
  private trailSampleTimer = 0;
  private dolphinPos = new THREE.Vector3(-1.35, TANK_CENTER_Y - 0.15, 0.05);

  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpColorOut = new THREE.Color();

  constructor(audioHooks: DolphinCrash3DAudioHooks = {}) {
    this.audioHooks = audioHooks;

    // Shared materials
    const matDarkWood = new THREE.MeshStandardMaterial({
      color: 0x132231,
      roughness: 0.45,
      metalness: 0.22,
    });
    const matIceFrame = new THREE.MeshStandardMaterial({
      color: 0x0d2a3d,
      roughness: 0.28,
      metalness: 0.3,
    });
    const matBrass = new THREE.MeshStandardMaterial({
      color: 0xe5b14a,
      roughness: 0.26,
      metalness: 0.85,
    });
    this.consoleAccentMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    // ===== 1. Sculpted Glacial Base & Curved Console =====
    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(TANK_WIDTH + 0.55, 0.94, TANK_DEPTH + 0.45),
      matIceFrame
    );
    pedestal.position.set(0, 0.47, 0);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    this.group.add(pedestal);

    // Front angled console lip
    const consoleDeck = new THREE.Mesh(
      new THREE.BoxGeometry(TANK_WIDTH + 0.2, 0.14, 0.55),
      matDarkWood
    );
    consoleDeck.position.set(0, 0.96, TANK_DEPTH * 0.5 + 0.28);
    consoleDeck.rotation.x = 0.22;
    this.group.add(consoleDeck);

    const consoleTrim = new THREE.Mesh(
      new THREE.BoxGeometry(TANK_WIDTH + 0.24, 0.045, 0.06),
      this.consoleAccentMat
    );
    consoleTrim.position.set(0, 0.93, TANK_DEPTH * 0.5 + 0.54);
    this.group.add(consoleTrim);

    // Brass corner pillars around the panoramic bay
    const pillarGeo = new THREE.CylinderGeometry(0.08, 0.095, TANK_HEIGHT + 0.28, 10);
    for (const px of [-TANK_WIDTH * 0.5 - 0.12, TANK_WIDTH * 0.5 + 0.12]) {
      for (const pz of [-TANK_DEPTH * 0.5 - 0.08, TANK_DEPTH * 0.5 + 0.08]) {
        const pillar = new THREE.Mesh(pillarGeo, matBrass);
        pillar.position.set(px, TANK_CENTER_Y, pz);
        this.group.add(pillar);
      }
    }

    // Top canopy frame
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(TANK_WIDTH + 0.58, 0.28, TANK_DEPTH + 0.46),
      matIceFrame
    );
    canopy.position.set(0, TANK_CENTER_Y + TANK_HEIGHT * 0.5 + 0.16, 0);
    this.group.add(canopy);

    const canopyBrass = new THREE.Mesh(
      new THREE.BoxGeometry(TANK_WIDTH + 0.62, 0.06, TANK_DEPTH + 0.5),
      matBrass
    );
    canopyBrass.position.set(0, TANK_CENTER_Y + TANK_HEIGHT * 0.5 + 0.03, 0);
    this.group.add(canopyBrass);

    // ===== 2. Dynamic Illuminated Marquee =====
    this.marqueeCanvas = document.createElement('canvas');
    this.marqueeCanvas.width = 768;
    this.marqueeCanvas.height = 128;
    this.marqueeCtx = this.marqueeCanvas.getContext('2d')!;
    this.marqueeTex = new THREE.CanvasTexture(this.marqueeCanvas);
    this.marqueeTex.colorSpace = THREE.SRGBColorSpace;

    const marqueeFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.54, 0.12),
      matBrass
    );
    marqueeFrame.position.set(0, TANK_CENTER_Y + TANK_HEIGHT * 0.5 + 0.52, TANK_DEPTH * 0.5 + 0.08);
    this.group.add(marqueeFrame);

    const marqueePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.26, 0.44),
      new THREE.MeshBasicMaterial({ map: this.marqueeTex })
    );
    marqueePlane.position.set(
      0,
      TANK_CENTER_Y + TANK_HEIGHT * 0.5 + 0.52,
      TANK_DEPTH * 0.5 + 0.145
    );
    this.group.add(marqueePlane);

    // ===== 3. Panoramic Deep Arctic Water & Glass =====
    // Deep ocean backdrop panel
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(TANK_WIDTH, TANK_HEIGHT),
      new THREE.MeshBasicMaterial({ color: 0x041a2e })
    );
    backdrop.position.set(0, TANK_CENTER_Y, -TANK_DEPTH * 0.5 + 0.03);
    this.group.add(backdrop);

    // Water floor (icy sand/glacier bed)
    const seabed = new THREE.Mesh(
      new THREE.BoxGeometry(TANK_WIDTH, 0.08, TANK_DEPTH - 0.06),
      new THREE.MeshStandardMaterial({
        color: 0x0a2e46,
        roughness: 0.7,
        metalness: 0.1,
      })
    );
    seabed.position.set(0, TANK_CENTER_Y - TANK_HEIGHT * 0.5 + 0.04, 0);
    this.group.add(seabed);

    // Translucent water volume
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0c4a6e,
      emissive: 0x062c47,
      emissiveIntensity: 0.45,
      roughness: 0.15,
      metalness: 0.08,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const waterBox = new THREE.Mesh(
      new THREE.BoxGeometry(TANK_WIDTH - 0.04, TANK_HEIGHT - 0.1, TANK_DEPTH - 0.08),
      this.waterMat
    );
    waterBox.position.set(0, TANK_CENTER_Y - 0.02, 0);
    this.group.add(waterBox);

    // Shimmering water surface plane near the top
    const surfacePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(TANK_WIDTH - 0.06, TANK_DEPTH - 0.1),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    surfacePlane.rotation.x = -Math.PI / 2;
    surfacePlane.position.set(0, TANK_CENTER_Y + TANK_HEIGHT * 0.5 - 0.16, 0);
    this.group.add(surfacePlane);

    // Caustic light shafts
    const shaftGeo = new THREE.PlaneGeometry(0.42, TANK_HEIGHT * 0.92);
    for (let i = 0; i < 6; i++) {
      const baseX = -1.65 + i * 0.66;
      const shaftMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.09,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      shaft.position.set(baseX, TANK_CENTER_Y, -0.22 + (i % 2) * 0.16);
      shaft.rotation.z = -0.22;
      this.group.add(shaft);
      this.causticShafts.push({ mesh: shaft, baseX, phase: i * 1.15 });
    }

    // Front panoramic glass
    const frontGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(TANK_WIDTH, TANK_HEIGHT),
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        roughness: 0.08,
        metalness: 0.12,
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
      })
    );
    frontGlass.position.set(0, TANK_CENTER_Y, TANK_DEPTH * 0.5);
    this.group.add(frontGlass);

    // ===== 4. Scrolling Background Ice Floes / Icebergs =====
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.1,
    });
    const iceDeepMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.35,
      metalness: 0.12,
      transparent: true,
      opacity: 0.68,
    });

    for (let i = 0; i < 7; i++) {
      const berg = new THREE.Group();
      const scale = 0.55 + (i % 3) * 0.28;
      const topPeak = new THREE.Mesh(
        new THREE.ConeGeometry(0.26 * scale, 0.32 * scale, 5),
        iceMat
      );
      topPeak.position.y = 0.12 * scale;
      const submerged = new THREE.Mesh(
        new THREE.ConeGeometry(0.32 * scale, 0.52 * scale, 5),
        iceDeepMat
      );
      submerged.rotation.x = Math.PI;
      submerged.position.y = -0.24 * scale;
      berg.add(topPeak, submerged);

      const x = -1.9 + i * 0.68;
      const baseY = TANK_CENTER_Y + TANK_HEIGHT * 0.5 - 0.24;
      const z = -0.42 + (i % 2) * 0.16;
      berg.position.set(x, baseY, z);
      this.group.add(berg);
      this.icebergs.push({
        mesh: berg,
        x,
        baseY,
        z,
        speedFactor: 0.65 + (i % 3) * 0.28,
        bobPhase: i * 0.9,
      });
    }

    // ===== 5. Stylized 3D Dolphin =====
    this.dolphin = this.createDolphinRig();
    this.dolphin.root.position.copy(this.dolphinPos);
    this.group.add(this.dolphin.root);

    // ===== 6. Glowing Dynamic Trail Curve Behind Dolphin =====
    this.trailPositions = new Float32Array(TRAIL_POINTS * 3);
    this.resetTrailPositions();
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPositions, 3));
    this.trailMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
    });
    const trailLine = new THREE.Line(this.trailGeo, this.trailMat);
    trailLine.frustumCulled = false;
    this.group.add(trailLine);

    this.trailGlowMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beadGeo = new THREE.SphereGeometry(0.036, 8, 6);
    for (let i = 0; i < 16; i++) {
      const bead = new THREE.Mesh(beadGeo, this.trailGlowMat);
      bead.visible = false;
      this.group.add(bead);
      this.trailGlowMeshes.push(bead);
    }

    // ===== 7. Bubble Wake & Crash Splash Pools =====
    const bubbleGeo = new THREE.SphereGeometry(0.032, 8, 6);
    const bubbleMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.65,
    });
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(bubbleGeo, bubbleMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.bubbles.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        active: false,
      });
    }

    const splashGeo = new THREE.SphereGeometry(0.052, 8, 6);
    const splashMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 22; i++) {
      const mesh = new THREE.Mesh(splashGeo, splashMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.splashParticles.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        active: false,
      });
    }

    // ===== 8. Chibi Vinyl Host Penguin & Spectators =====
    this.hostPenguin = new PenguinModel('dealer', 0.4, 0.92, false);
    this.hostPenguin.group.position.set(2.55, 0, 0.15);
    this.hostPenguin.group.rotation.y = -Math.PI * 0.25;
    this.group.add(this.hostPenguin.group);

    const spec1 = new PenguinModel('scarf', 1.3, 0.88, false);
    spec1.group.position.copy(this.npcLocalPositions[0]);
    spec1.group.rotation.y = Math.PI * 0.68;
    const spec2 = new PenguinModel('tophat', 2.6, 0.88, false);
    spec2.group.position.copy(this.npcLocalPositions[1]);
    spec2.group.rotation.y = -Math.PI * 0.68;
    this.spectators.push(spec1, spec2);
    this.group.add(spec1.group, spec2.group);

    this.drawMarquee('DOLPHIN CRASH · GLACIAL DIVE', '#38bdf8', '#0ea5e9');
  }

  private createDolphinRig(): DolphinRig {
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const matSkin = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.28,
      roughness: 0.22,
      metalness: 0.14,
    });
    const matBelly = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.28,
      metalness: 0.05,
    });
    const matEye = new THREE.MeshStandardMaterial({
      color: 0x081521,
      roughness: 0.1,
      metalness: 0.2,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.72,
    });

    // Streamlined hydrodynamic torso (+X is forward)
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), matSkin);
    torso.scale.set(2.15, 0.82, 0.78);
    bodyPivot.add(torso);

    // Cream/ice belly
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), matBelly);
    belly.scale.set(1.85, 0.56, 0.66);
    belly.position.set(0.03, -0.055, 0);
    bodyPivot.add(belly);

    // Rounded melon forehead
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10), matSkin);
    head.scale.set(1.15, 0.92, 0.86);
    head.position.set(0.28, 0.025, 0);
    bodyPivot.add(head);

    // Classic dolphin rostrum / snout
    const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.058, 0.18, 10), matSkin);
    snout.rotation.z = -Math.PI / 2;
    snout.position.set(0.45, -0.012, 0);
    bodyPivot.add(snout);

    // Glossy eyes
    const eyeGeo = new THREE.SphereGeometry(0.022, 8, 8);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, matEye);
      eye.position.set(0.32, 0.04, side * 0.095);
      bodyPivot.add(eye);
    }

    // Swept-back dorsal fin
    const dorsalGeo = new THREE.ConeGeometry(0.068, 0.21, 6);
    const dorsal = new THREE.Mesh(dorsalGeo, matSkin);
    dorsal.scale.set(1.15, 1.0, 0.32);
    dorsal.position.set(-0.02, 0.175, 0);
    dorsal.rotation.z = 0.42;
    bodyPivot.add(dorsal);

    // Left & Right Pectoral Flippers
    const flipperGeo = new THREE.SphereGeometry(0.08, 10, 8);
    flipperGeo.scale(1.35, 0.18, 0.55);
    const leftFlipper = new THREE.Mesh(flipperGeo, matSkin);
    leftFlipper.position.set(0.09, -0.075, 0.13);
    leftFlipper.rotation.set(0.25, -0.45, -0.35);
    bodyPivot.add(leftFlipper);

    const rightFlipper = new THREE.Mesh(flipperGeo, matSkin);
    rightFlipper.position.set(0.09, -0.075, -0.13);
    rightFlipper.rotation.set(-0.25, 0.45, -0.35);
    bodyPivot.add(rightFlipper);

    // Articulated tail peduncle
    const tailPivot = new THREE.Group();
    tailPivot.position.set(-0.32, 0, 0);
    bodyPivot.add(tailPivot);

    const peduncle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.11, 0.28, 10), matSkin);
    peduncle.rotation.z = Math.PI / 2;
    peduncle.position.set(-0.12, 0, 0);
    tailPivot.add(peduncle);

    // Horizontal tail flukes
    const flukePivot = new THREE.Group();
    flukePivot.position.set(-0.25, 0, 0);
    tailPivot.add(flukePivot);

    const flukeGeo = new THREE.SphereGeometry(0.095, 10, 6);
    flukeGeo.scale(0.85, 0.14, 1.45);
    const leftFluke = new THREE.Mesh(flukeGeo, matSkin);
    leftFluke.position.set(-0.04, 0, 0.09);
    leftFluke.rotation.y = 0.32;
    const rightFluke = new THREE.Mesh(flukeGeo, matSkin);
    rightFluke.position.set(-0.04, 0, -0.09);
    rightFluke.rotation.y = -0.32;
    flukePivot.add(leftFluke, rightFluke);

    // Subtle energy ring on the tail base that shifts with multiplier color
    const tailRing = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.012, 8, 16), glowMat);
    tailRing.rotation.y = Math.PI / 2;
    tailRing.position.set(-0.16, 0, 0);
    tailPivot.add(tailRing);

    return {
      root,
      bodyPivot,
      tailPivot,
      flukePivot,
      leftFlipper,
      rightFlipper,
      glowMat,
    };
  }

  private drawMarquee(text: string, primaryHex: string, borderHex: string): void {
    const key = `${text}|${primaryHex}|${borderHex}`;
    if (key === this.lastMarqueeKey) return;
    this.lastMarqueeKey = key;

    const ctx = this.marqueeCtx;
    const w = this.marqueeCanvas.width;
    const h = this.marqueeCanvas.height;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#041320');
    grad.addColorStop(0.5, '#0b273d');
    grad.addColorStop(1, '#041320');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    ctx.fillStyle = primaryHex;
    ctx.font = '800 44px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 2);

    this.marqueeTex.needsUpdate = true;
  }

  private resetTrailPositions(): void {
    for (let i = 0; i < TRAIL_POINTS; i++) {
      this.trailPositions[i * 3] = this.dolphinPos.x - 0.55;
      this.trailPositions[i * 3 + 1] = this.dolphinPos.y;
      this.trailPositions[i * 3 + 2] = this.dolphinPos.z;
    }
  }

  private computeMultiplierColor(mult: number, out: THREE.Color): THREE.Color {
    if (mult < 2.0) {
      const t = Math.max(0, Math.min(1, (mult - 1.0) / 1.0));
      this.tmpColorA.setHex(0x38bdf8); // Ice cyan
      this.tmpColorB.setHex(0x2dd4bf); // Arctic teal
      return out.copy(this.tmpColorA).lerp(this.tmpColorB, t);
    }
    if (mult < 5.0) {
      const t = Math.max(0, Math.min(1, (mult - 2.0) / 3.0));
      this.tmpColorA.setHex(0x2dd4bf);
      this.tmpColorB.setHex(0xf5b841); // Warm VIP gold
      return out.copy(this.tmpColorA).lerp(this.tmpColorB, t);
    }
    const t = Math.max(0, Math.min(1, (mult - 5.0) / 7.0));
    this.tmpColorA.setHex(0xf5b841);
    this.tmpColorB.setHex(0xe879f9); // Electric magenta
    return out.copy(this.tmpColorA).lerp(this.tmpColorB, t);
  }

  /** Syncs continuous engine state into the 3D bay */
  public syncState(
    phase: DolphinCrashPhase,
    multiplier: number,
    rawMultiplier: number,
    cashedOut: boolean
  ): void {
    const prevPhase = this.phase;
    this.phase = phase;
    this.multiplier = multiplier;
    this.rawMultiplier = rawMultiplier;
    this.cashedOut = cashedOut;

    if (prevPhase !== 'running' && phase === 'running') {
      this.crashAnimTime = 0;
      this.pulseAudioTimer = 0.28;
      this.dolphinPos.set(-1.45, TANK_CENTER_Y - 0.35, 0.05);
      this.resetTrailPositions();
      this.hostPenguin.triggerGesture('bet');
      for (const s of this.spectators) {
        if (s.group.visible) s.triggerGesture('bet');
      }
      this.drawMarquee('🐬 NADANDO EN VIVO · ¡PULSA RETIRAR!', '#38bdf8', '#2dd4bf');
    } else if (prevPhase !== 'betting' && phase === 'betting') {
      this.crashAnimTime = 0;
      this.waterMat.color.setHex(0x0c4a6e);
      this.waterMat.emissive.setHex(0x062c47);
      this.drawMarquee('DOLPHIN CRASH · APORTA TU APUESTA', '#38bdf8', '#0ea5e9');
    }
  }

  public triggerCashOutVisual(multiplier: number): void {
    this.cashOutFlash = 1.0;
    this.audioHooks.onCashOut?.(multiplier);
    this.hostPenguin.triggerGesture('win');
    for (const s of this.spectators) {
      if (s.group.visible) s.triggerGesture('win');
    }
    this.drawMarquee(
      `¡COBRADO ×${multiplier.toFixed(2)}! SIGUE MIRANDO...`,
      '#34d399',
      '#10b981'
    );
  }

  public triggerCrashVisual(crashPoint: number): void {
    this.crashAnimTime = 0.001;
    this.crashShake = 0.45;
    this.audioHooks.onCrash?.();
    this.spawnCrashSplash(this.dolphinPos);

    this.hostPenguin.triggerGesture('lose');
    for (const s of this.spectators) {
      if (s.group.visible) s.triggerGesture('lose');
    }

    this.waterMat.color.setHex(0x4c1224);
    this.waterMat.emissive.setHex(0x3f0a1a);
    this.consoleAccentMat.color.setHex(0xf43f5e);
    this.drawMarquee(
      `CRASHED @ ${crashPoint.toFixed(2)}x · ¡INMERSIÓN!`,
      '#fda4af',
      '#f43f5e'
    );
  }

  private spawnBubble(origin: THREE.Vector3, speedScale: number): void {
    const slot = this.bubbles.find((b) => !b.active);
    if (!slot) return;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.75 + Math.random() * 0.7;
    slot.mesh.position.set(
      origin.x - 0.52 + (Math.random() - 0.5) * 0.12,
      origin.y + (Math.random() - 0.5) * 0.12,
      origin.z + (Math.random() - 0.5) * 0.18
    );
    const s = 0.55 + Math.random() * 0.95;
    slot.mesh.scale.setScalar(s);
    slot.vx = -(0.85 + Math.random() * 0.65) * speedScale;
    slot.vy = 0.35 + Math.random() * 0.55;
    slot.vz = (Math.random() - 0.5) * 0.22;
    slot.mesh.visible = true;
  }

  private spawnCrashSplash(origin: THREE.Vector3): void {
    for (const p of this.splashParticles) {
      p.active = true;
      p.life = 0;
      p.maxLife = 0.65 + Math.random() * 0.55;
      p.mesh.position.copy(origin);
      const angle = Math.random() * Math.PI * 2;
      const spd = 0.9 + Math.random() * 1.9;
      p.vx = Math.cos(angle) * spd;
      p.vy = 0.8 + Math.random() * 1.8;
      p.vz = (Math.random() - 0.5) * 0.65;
      p.mesh.scale.setScalar(0.7 + Math.random() * 0.8);
      p.mesh.visible = true;
    }
  }

  public getCameraShakeOffset(out: THREE.Vector3): THREE.Vector3 {
    if (this.crashShake <= 0.001) {
      return out.set(0, 0, 0);
    }
    const amp = this.crashShake * 0.075;
    return out.set(
      (Math.random() - 0.5) * amp,
      (Math.random() - 0.5) * amp,
      0
    );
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
      worldPos: this.npcLocalPositions[idx].clone().applyMatrix4(this.group.matrixWorld),
    }));
  }

  /** Panoramic side-angled camera framing the aquatic bay + dolphin + penguins */
  public getCameraWorld(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    const localPos = new THREE.Vector3(0.0, 2.08, 4.35);
    const localLook = new THREE.Vector3(0.0, 1.94, 0.0);
    return {
      pos: localPos.applyMatrix4(this.group.matrixWorld),
      lookAt: localLook.applyMatrix4(this.group.matrixWorld),
    };
  }

  public getStandPosWorld(): { pos: THREE.Vector3; facingYaw: number; cameraYaw: number } {
    this.group.updateMatrixWorld(true);
    const pos = new THREE.Vector3(0, 0, 3.35).applyMatrix4(this.group.matrixWorld);
    const facingYaw = this.group.rotation.y + Math.PI;
    const cameraYaw = this.group.rotation.y;
    return { pos, facingYaw, cameraYaw };
  }

  public setFocused(focused: boolean): void {
    this.focused = focused;
  }

  public update(elapsed: number, dt: number, isFocused?: boolean): void {
    const audioFocused = isFocused ?? this.focused;
    const safeDt = Math.min(dt, 0.08);

    // Decay camera shake & cash-out flash
    if (this.crashShake > 0) {
      this.crashShake = Math.max(0, this.crashShake - safeDt * 1.35);
    }
    if (this.cashOutFlash > 0) {
      this.cashOutFlash = Math.max(0, this.cashOutFlash - safeDt * 1.4);
    }

    // Determine effective swimming speed
    const multProgress = Math.min(1, Math.log2(Math.max(1, this.rawMultiplier)) / 3.6);
    const scrollSpeed =
      this.phase === 'running'
        ? 0.95 + multProgress * 3.1
        : this.phase === 'crashed'
        ? 0.2
        : 0.35;
    this.scrollDistance += scrollSpeed * safeDt;

    // 1. Animate caustic shafts
    for (const c of this.causticShafts) {
      c.mesh.position.x = c.baseX + Math.sin(elapsed * 0.75 + c.phase) * 0.22;
      const mat = c.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.065 + Math.sin(elapsed * 1.4 + c.phase) * 0.035;
    }

    // 2. Scroll background ice floes right-to-left to convey forward dolphin velocity
    for (const berg of this.icebergs) {
      berg.x -= scrollSpeed * berg.speedFactor * safeDt;
      if (berg.x < -TANK_WIDTH * 0.52) {
        berg.x += TANK_WIDTH * 1.06;
      }
      berg.mesh.position.x = berg.x;
      berg.mesh.position.y = berg.baseY + Math.sin(elapsed * 1.8 + berg.bobPhase) * 0.035;
      berg.mesh.rotation.z = Math.sin(elapsed * 1.2 + berg.bobPhase) * 0.06;
    }

    // 3. Dolphin kinematics & trail color
    if (this.phase === 'running') {
      const targetX = -1.3 + multProgress * 2.15;
      const targetY =
        TANK_CENTER_Y - 0.38 + multProgress * 0.88 + Math.sin(elapsed * (3.5 + multProgress * 4)) * 0.065;
      this.dolphinPos.x += (targetX - this.dolphinPos.x) * Math.min(1, safeDt * 4.5);
      this.dolphinPos.y += (targetY - this.dolphinPos.y) * Math.min(1, safeDt * 4.5);
      this.dolphinPos.z = Math.sin(elapsed * 1.7) * 0.14;

      const tailFreq = 6.5 + multProgress * 12.5;
      const tailWave = Math.sin(elapsed * tailFreq);
      this.dolphin.root.position.copy(this.dolphinPos);
      this.dolphin.bodyPivot.rotation.z = 0.12 + multProgress * 0.28 + tailWave * 0.05;
      this.dolphin.bodyPivot.rotation.y = Math.cos(elapsed * 1.7) * 0.08;
      this.dolphin.tailPivot.rotation.z = tailWave * (0.22 + multProgress * 0.14);
      this.dolphin.flukePivot.rotation.z = Math.sin(elapsed * tailFreq - 0.7) * 0.38;
      this.dolphin.leftFlipper.rotation.x = 0.25 + tailWave * 0.18;
      this.dolphin.rightFlipper.rotation.x = -0.25 - tailWave * 0.18;

      const color = this.computeMultiplierColor(this.rawMultiplier, this.tmpColorOut);
      this.trailMat.color.copy(color);
      this.trailGlowMat.color.copy(color);
      this.dolphin.glowMat.color.copy(color);
      if (this.cashOutFlash > 0.05) {
        this.consoleAccentMat.color.setHex(0x34d399);
      } else {
        this.consoleAccentMat.color.copy(color);
      }

      // Dynamic marquee color upgrade at high multipliers
      if (!this.cashedOut && this.multiplier >= 5.0) {
        this.drawMarquee(`🔥 ¡MEGA RACHA ×${this.multiplier.toFixed(2)}!`, '#f0abfc', '#d946ef');
      } else if (!this.cashedOut && this.multiplier >= 2.0) {
        this.drawMarquee(`⚡ SUBIENDO ×${this.multiplier.toFixed(2)} · ¡RETIRA!`, '#fde68a', '#f5b841');
      }

      // Shift trail left as water scrolls and append current tail tip
      this.trailSampleTimer += safeDt;
      const shiftX = scrollSpeed * safeDt * 0.72;
      for (let i = 0; i < TRAIL_POINTS; i++) {
        this.trailPositions[i * 3] = Math.max(
          -TANK_WIDTH * 0.49,
          this.trailPositions[i * 3] - shiftX
        );
      }
      if (this.trailSampleTimer >= 0.028) {
        this.trailSampleTimer = 0;
        for (let i = TRAIL_POINTS - 1; i > 0; i--) {
          this.trailPositions[i * 3] = this.trailPositions[(i - 1) * 3];
          this.trailPositions[i * 3 + 1] = this.trailPositions[(i - 1) * 3 + 1];
          this.trailPositions[i * 3 + 2] = this.trailPositions[(i - 1) * 3 + 2];
        }
        this.trailPositions[0] = this.dolphinPos.x - 0.54;
        this.trailPositions[1] = this.dolphinPos.y;
        this.trailPositions[2] = this.dolphinPos.z;
      }
      this.trailGeo.attributes.position.needsUpdate = true;

      for (let i = 0; i < this.trailGlowMeshes.length; i++) {
        const sampleIdx = Math.min(TRAIL_POINTS - 1, i * 3);
        const bead = this.trailGlowMeshes[i];
        bead.visible = true;
        bead.position.set(
          this.trailPositions[sampleIdx * 3],
          this.trailPositions[sampleIdx * 3 + 1],
          this.trailPositions[sampleIdx * 3 + 2]
        );
        const s = (1 - i / this.trailGlowMeshes.length) * (0.7 + multProgress * 0.7);
        bead.scale.setScalar(Math.max(0.15, s));
      }

      // Spawn bubble trail faster at higher multipliers
      this.bubbleSpawnTimer -= safeDt;
      if (this.bubbleSpawnTimer <= 0) {
        this.bubbleSpawnTimer = Math.max(0.032, 0.14 - multProgress * 0.1);
        this.spawnBubble(this.dolphinPos, 0.9 + multProgress * 1.6);
      }

      // Rhythmic ascending sonar/bubble audio pulse while focused
      if (audioFocused) {
        this.pulseAudioTimer -= safeDt;
        if (this.pulseAudioTimer <= 0) {
          this.pulseAudioTimer = Math.max(0.24, 0.62 - multProgress * 0.34);
          this.audioHooks.onPulse?.(this.rawMultiplier);
        }
      }
    } else if (this.phase === 'crashed') {
      this.crashAnimTime += safeDt;
      // Sharp upward breach then steep dive down into the abyss
      const t = this.crashAnimTime;
      const diveY = t < 0.16 ? 0.25 * (t / 0.16) : 0.25 - Math.pow((t - 0.16) * 2.4, 2);
      const y = Math.max(TANK_CENTER_Y - TANK_HEIGHT * 0.52, this.dolphinPos.y + diveY * safeDt * 6.5);
      this.dolphinPos.y = y;
      this.dolphinPos.x = Math.min(TANK_WIDTH * 0.44, this.dolphinPos.x + safeDt * 0.9);
      this.dolphin.root.position.copy(this.dolphinPos);
      this.dolphin.bodyPivot.rotation.z = t < 0.16 ? 0.55 : -1.15;
      this.dolphin.tailPivot.rotation.z = Math.sin(elapsed * 22) * 0.42;
      this.dolphin.flukePivot.rotation.z = Math.sin(elapsed * 22 - 0.6) * 0.48;
      this.trailMat.color.setHex(0xf43f5e);
      this.trailGlowMat.color.setHex(0xf43f5e);
    } else {
      // Calm gliding in betting phase
      const idleX = -1.25 + Math.sin(elapsed * 0.9) * 0.28;
      const idleY = TANK_CENTER_Y - 0.12 + Math.sin(elapsed * 1.9) * 0.12;
      this.dolphinPos.x += (idleX - this.dolphinPos.x) * Math.min(1, safeDt * 3.5);
      this.dolphinPos.y += (idleY - this.dolphinPos.y) * Math.min(1, safeDt * 3.5);
      this.dolphinPos.z = Math.sin(elapsed * 1.1) * 0.08;
      this.dolphin.root.position.copy(this.dolphinPos);
      const tailWave = Math.sin(elapsed * 4.5);
      this.dolphin.bodyPivot.rotation.z = Math.cos(elapsed * 1.9) * 0.12;
      this.dolphin.bodyPivot.rotation.y = 0;
      this.dolphin.tailPivot.rotation.z = tailWave * 0.18;
      this.dolphin.flukePivot.rotation.z = Math.sin(elapsed * 4.5 - 0.6) * 0.24;
      this.consoleAccentMat.color.setHex(0x38bdf8);
      this.dolphin.glowMat.color.setHex(0x7dd3fc);

      for (const bead of this.trailGlowMeshes) {
        bead.visible = false;
      }
      this.resetTrailPositions();
      this.trailGeo.attributes.position.needsUpdate = true;
    }

    // 4. Update bubble wake & crash splash particles
    const tankTopY = TANK_CENTER_Y + TANK_HEIGHT * 0.46;
    for (const b of this.bubbles) {
      if (!b.active) continue;
      b.life += safeDt;
      if (b.life >= b.maxLife || b.mesh.position.y > tankTopY || b.mesh.position.x < -TANK_WIDTH * 0.48) {
        b.active = false;
        b.mesh.visible = false;
        continue;
      }
      b.mesh.position.x += b.vx * safeDt;
      b.mesh.position.y += b.vy * safeDt;
      b.mesh.position.z += b.vz * safeDt;
    }

    for (const p of this.splashParticles) {
      if (!p.active) continue;
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 4.2 * safeDt;
      p.mesh.position.x += p.vx * safeDt;
      p.mesh.position.y += p.vy * safeDt;
      p.mesh.position.z += p.vz * safeDt;
      const fade = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.08, fade));
    }

    // 5. Update Chibi Vinyl Penguins with progressive multiplier excitement!
    this.hostPenguin.update(elapsed, safeDt);
    for (const s of this.spectators) {
      s.update(elapsed, safeDt);
    }

    if (this.phase === 'running' && this.rawMultiplier > 1.35) {
      const hype = Math.min(1, (this.rawMultiplier - 1.35) / 4.5);
      const bounceFreq = 5.5 + hype * 6.0;
      const hop = Math.abs(Math.sin(elapsed * bounceFreq)) * (0.04 + hype * 0.11);
      this.hostPenguin.group.position.y = hop;
      this.spectators.forEach((s, idx) => {
        if (!s.group.visible) return;
        const specHop = Math.abs(Math.sin(elapsed * bounceFreq + idx * 1.1)) * (0.03 + hype * 0.1);
        s.group.position.y = specHop;
      });
    } else {
      this.hostPenguin.group.position.y *= Math.max(0, 1 - safeDt * 10);
      for (const s of this.spectators) {
        s.group.position.y *= Math.max(0, 1 - safeDt * 10);
      }
    }
  }
}
