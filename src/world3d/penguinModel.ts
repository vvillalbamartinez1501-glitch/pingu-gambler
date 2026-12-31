import * as THREE from 'three';
import { PenguinAccessory } from '../poker/types';

export type PenguinVariant = 'emperor' | 'royal' | 'rockhopper' | 'gentoo';

export type PenguinGesture =
  | 'idle'
  | 'thinking'
  | 'check'
  | 'bet'
  | 'fold'
  | 'win'
  | 'lose';

interface VariantProportions {
  torsoScale: [number, number, number];
  headScale: number;
  headY: number;
  featherColor: number;
}

const VARIANT_PROFILES: Record<PenguinVariant, VariantProportions> = {
  emperor: {
    torsoScale: [0.9, 1.38, 0.84],
    headScale: 0.98,
    headY: 1.36,
    featherColor: 0x0c1a2b,
  },
  royal: {
    torsoScale: [0.84, 1.28, 0.8],
    headScale: 0.95,
    headY: 1.29,
    featherColor: 0x13283f,
  },
  rockhopper: {
    torsoScale: [1.08, 1.15, 0.95],
    headScale: 1.04,
    headY: 1.21,
    featherColor: 0x0a1624,
  },
  gentoo: {
    torsoScale: [1.02, 1.24, 0.92],
    headScale: 1.0,
    headY: 1.26,
    featherColor: 0x112438,
  },
};

export function variantForAccessory(accessory: PenguinAccessory): PenguinVariant {
  switch (accessory) {
    case 'tophat':
      return 'emperor';
    case 'monocle':
      return 'royal';
    case 'sunglasses':
      return 'rockhopper';
    case 'bowtie':
    case 'scarf':
    default:
      return 'gentoo';
  }
}

// Shared reusable materials for crisp 60 FPS performance
const matBelly = new THREE.MeshStandardMaterial({ color: 0xeaf6ff, roughness: 0.55, metalness: 0.04 });
const matBeak = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.34, metalness: 0.14 });
const matEyeWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18 });
const matEyePupil = new THREE.MeshStandardMaterial({ color: 0x07111c, roughness: 0.1, metalness: 0.2 });
const matGold = new THREE.MeshStandardMaterial({ color: 0xf5b841, roughness: 0.24, metalness: 0.82 });
const matHatDark = new THREE.MeshStandardMaterial({ color: 0x141d2c, roughness: 0.48, metalness: 0.16 });
const matEmerald = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.35, metalness: 0.2 });
const matScarf = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.62, metalness: 0.08 });
const matShades = new THREE.MeshStandardMaterial({ color: 0x080d16, roughness: 0.1, metalness: 0.88 });
const matIceLens = new THREE.MeshStandardMaterial({
  color: 0x7dd3fc,
  roughness: 0.1,
  metalness: 0.2,
  transparent: true,
  opacity: 0.48,
});
const matCigarBody = new THREE.MeshStandardMaterial({ color: 0x3b2f2f, roughness: 0.72 });
const matCigarEmber = new THREE.MeshStandardMaterial({
  color: 0x38bdf8,
  emissive: 0x38bdf8,
  emissiveIntensity: 1.9,
  roughness: 0.2,
});

export class PenguinModel {
  public readonly group = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  public readonly head = new THREE.Group();
  public readonly leftWing = new THREE.Group();
  public readonly rightWing = new THREE.Group();
  private readonly eyelids: THREE.Mesh[] = [];

  private gesture: PenguinGesture = 'idle';
  private gestureTimer = 0;
  private isFoldedState = false;
  private readonly phaseOffset: number;
  private nextBlinkAt = 2.0;
  private lookYawTarget = 0;
  private lookPitchTarget = 0;

  constructor(accessory: PenguinAccessory, phaseOffset = 0, scale = 0.96) {
    this.phaseOffset = phaseOffset;
    this.nextBlinkAt = 1.5 + Math.random() * 3.0;

    const variant = variantForAccessory(accessory);
    const profile = VARIANT_PROFILES[variant];

    const matFeathers = new THREE.MeshStandardMaterial({
      color: profile.featherColor,
      roughness: 0.58,
      metalness: 0.1,
    });

    this.group.add(this.bodyPivot);

    // Torso
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 16), matFeathers);
    torso.scale.set(...profile.torsoScale);
    torso.position.y = 0.66;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.bodyPivot.add(torso);

    // White belly
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 14), matBelly);
    belly.scale.set(
      profile.torsoScale[0] * 0.88,
      profile.torsoScale[1] * 0.88,
      profile.torsoScale[2] * 0.72
    );
    belly.position.set(0, 0.63, 0.18);
    this.bodyPivot.add(belly);

    // Head
    this.head.position.set(0, profile.headY, 0.03);
    this.head.scale.setScalar(profile.headScale);
    this.bodyPivot.add(this.head);

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.29, 16, 14), matFeathers);
    skull.castShadow = true;
    this.head.add(skull);

    // Cheeks
    const cheekGeo = new THREE.SphereGeometry(0.14, 12, 10);
    const lCheek = new THREE.Mesh(cheekGeo, matBelly);
    lCheek.scale.set(0.85, 1, 0.55);
    lCheek.position.set(-0.1, -0.02, 0.2);
    const rCheek = new THREE.Mesh(cheekGeo, matBelly);
    rCheek.scale.set(0.85, 1, 0.55);
    rCheek.position.set(0.1, -0.02, 0.2);
    this.head.add(lCheek, rCheek);

    // Eyes + Eyelids for natural blinking
    const eyeGeo = new THREE.SphereGeometry(0.052, 10, 10);
    const pupilGeo = new THREE.SphereGeometry(0.028, 8, 8);
    const lidGeo = new THREE.SphereGeometry(0.056, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, matEyeWhite);
      eye.position.set(side * 0.1, 0.05, 0.235);
      const pupil = new THREE.Mesh(pupilGeo, matEyePupil);
      pupil.position.set(side * 0.1, 0.05, 0.275);
      const lid = new THREE.Mesh(lidGeo, matFeathers);
      lid.position.set(side * 0.1, 0.05, 0.235);
      lid.rotation.x = -Math.PI * 0.65; // Open by default
      this.eyelids.push(lid);
      this.head.add(eye, pupil, lid);
    }

    // Beak
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.21, 10), matBeak);
    beak.rotation.x = Math.PI / 2 + 0.14;
    beak.position.set(0, -0.03, 0.31);
    beak.castShadow = true;
    this.head.add(beak);

    // Flippers
    const wingGeo = new THREE.SphereGeometry(0.12, 12, 10);
    wingGeo.scale(0.45, 2.25, 0.85);

    this.leftWing.position.set(-0.37 * profile.torsoScale[0], 0.96, 0.04);
    const lwMesh = new THREE.Mesh(wingGeo, matFeathers);
    lwMesh.position.set(-0.04, -0.22, 0);
    lwMesh.castShadow = true;
    this.leftWing.add(lwMesh);
    this.bodyPivot.add(this.leftWing);

    this.rightWing.position.set(0.37 * profile.torsoScale[0], 0.96, 0.04);
    const rwMesh = new THREE.Mesh(wingGeo, matFeathers);
    rwMesh.position.set(0.04, -0.22, 0);
    rwMesh.castShadow = true;
    this.rightWing.add(rwMesh);
    this.bodyPivot.add(this.rightWing);

    // Seated feet
    const footGeo = new THREE.BoxGeometry(0.16, 0.06, 0.24);
    const lFoot = new THREE.Mesh(footGeo, matBeak);
    lFoot.position.set(-0.15, 0.04, 0.22);
    const rFoot = new THREE.Mesh(footGeo, matBeak);
    rFoot.position.set(0.15, 0.04, 0.22);
    this.group.add(lFoot, rFoot);

    this.attachUniqueAccessories(accessory);

    this.bodyPivot.position.y = 0.12;
    this.group.scale.setScalar(scale);
  }

  private attachUniqueAccessories(accessory: PenguinAccessory): void {
    if (accessory === 'tophat') {
      // Sir Reginald: Tall aristocratic top hat + golden collar pin
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.04, 18), matHatDark);
      brim.position.y = 0.25;
      brim.castShadow = true;
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.38, 18), matHatDark);
      crown.position.y = 0.45;
      crown.castShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.234, 0.234, 0.06, 18), matGold);
      band.position.y = 0.31;
      this.head.add(brim, crown, band);

      const cravat = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 8), matGold);
      cravat.rotation.x = Math.PI;
      cravat.position.set(0, 1.02, 0.32);
      this.bodyPivot.add(cravat);
    } else if (accessory === 'monocle') {
      // Lady Frost: Golden monocle + crystal tiara + icy pearl necklace
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.015, 8, 18), matGold);
      ring.position.set(0.105, 0.045, 0.265);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.078, 16), matIceLens);
      lens.position.set(0.105, 0.045, 0.265);
      const tiara = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), matIceLens);
      tiara.position.set(0, 0.32, 0.08);
      this.head.add(ring, lens, tiara);

      for (let i = -3; i <= 3; i++) {
        const angle = i * 0.26;
        const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), matBelly);
        pearl.position.set(Math.sin(angle) * 0.28, 1.02, Math.cos(angle) * 0.29);
        this.bodyPivot.add(pearl);
      }
    } else if (accessory === 'sunglasses') {
      // Chill Bill: Aviator shades + golden rockhopper brows + glowing arctic cigar
      const frameGeo = new THREE.BoxGeometry(0.145, 0.088, 0.04);
      const lLens = new THREE.Mesh(frameGeo, matShades);
      lLens.position.set(-0.1, 0.045, 0.26);
      const rLens = new THREE.Mesh(frameGeo, matShades);
      rLens.position.set(0.1, 0.045, 0.26);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.03), matGold);
      bridge.position.set(0, 0.06, 0.265);

      // Rockhopper crests
      const crestGeo = new THREE.ConeGeometry(0.035, 0.16, 6);
      const lCrest = new THREE.Mesh(crestGeo, matGold);
      lCrest.position.set(-0.18, 0.17, 0.12);
      lCrest.rotation.z = 0.75;
      const rCrest = new THREE.Mesh(crestGeo, matGold);
      rCrest.position.set(0.18, 0.17, 0.12);
      rCrest.rotation.z = -0.75;

      // Arctic cigar with frosty cyan ember
      const cigar = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.24, 8), matCigarBody);
      stick.rotation.x = Math.PI / 2;
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.023, 8, 8), matCigarEmber);
      ember.position.z = 0.125;
      cigar.add(stick, ember);
      cigar.position.set(0.07, -0.055, 0.38);
      cigar.rotation.y = 0.26;
      cigar.rotation.x = 0.1;

      this.head.add(lLens, rLens, bridge, lCrest, rCrest, cigar);
    } else if (accessory === 'bowtie') {
      // Capitán Krill: Emerald bow tie + cozy amber scarf trim
      const lBow = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.14, 6), matEmerald);
      lBow.rotation.z = -Math.PI / 2;
      lBow.position.set(-0.07, 1.0, 0.36);
      const rBow = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.14, 6), matEmerald);
      rBow.rotation.z = Math.PI / 2;
      rBow.position.set(0.07, 1.0, 0.36);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), matGold);
      knot.position.set(0, 1.0, 0.37);

      const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 18), matScarf);
      scarfRing.rotation.x = Math.PI / 2;
      scarfRing.position.y = 1.07;

      this.bodyPivot.add(lBow, rBow, knot, scarfRing);
    }
  }

  public setFolded(folded: boolean): void {
    this.isFoldedState = folded;
  }

  public setLookTarget(yawOffset: number, pitchOffset = 0): void {
    this.lookYawTarget = THREE.MathUtils.clamp(yawOffset, -0.55, 0.55);
    this.lookPitchTarget = THREE.MathUtils.clamp(pitchOffset, -0.22, 0.28);
  }

  public triggerGesture(gesture: PenguinGesture): void {
    this.gesture = gesture;
    this.gestureTimer = 0;
  }

  public getHeadWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    this.head.getWorldPosition(out);
    out.y += 0.42;
    return out;
  }

  public update(elapsed: number, dt: number): void {
    this.gestureTimer += dt;

    // 1. Natural eyelid blinking
    let lidClose = 0;
    if (elapsed >= this.nextBlinkAt) {
      const blinkElapsed = elapsed - this.nextBlinkAt;
      if (blinkElapsed < 0.14) {
        lidClose = Math.sin((blinkElapsed / 0.14) * Math.PI);
      } else {
        this.nextBlinkAt = elapsed + 2.6 + Math.random() * 3.4;
      }
    }
    const targetLidRot = this.isFoldedState
      ? -Math.PI * 0.22
      : THREE.MathUtils.lerp(-Math.PI * 0.65, 0.08, lidClose);
    for (const lid of this.eyelids) {
      lid.rotation.x = targetLidRot;
    }

    // 2. Base idle posture
    let bodyY = 0.12 + Math.sin(elapsed * 2.1 + this.phaseOffset) * 0.018;
    let bodyPitch = this.isFoldedState ? 0.14 : 0;
    let bodyRoll = Math.sin(elapsed * 1.1 + this.phaseOffset) * 0.025;
    let headYaw = this.lookYawTarget + Math.sin(elapsed * 0.85 + this.phaseOffset) * 0.09;
    let headPitch = (this.isFoldedState ? 0.22 : this.lookPitchTarget) + Math.sin(elapsed * 1.3 + this.phaseOffset) * 0.03;
    let headRoll = 0;
    let lWingX = -0.25;
    let lWingZ = 0.24;
    let rWingX = -0.25;
    let rWingZ = -0.24;

    // 3. Active gesture overrides
    if (this.gesture === 'thinking') {
      headRoll = Math.sin(elapsed * 2.3) * 0.14;
      headYaw = Math.sin(elapsed * 1.6) * 0.26;
      headPitch = 0.14 + Math.sin(elapsed * 2.8) * 0.08;
      // Rhythmic flipper tap on table edge
      rWingX = -0.78 + Math.abs(Math.sin(elapsed * 6.5)) * 0.22;
      rWingZ = -0.18;
    } else if (this.gesture === 'check') {
      const t = this.gestureTimer / 0.65;
      if (t < 1) {
        // Double tap on table
        const tap = Math.sin(t * Math.PI * 4);
        rWingX = -0.88 - Math.max(0, tap) * 0.35;
        bodyPitch = 0.08;
        headPitch = 0.12;
      } else {
        this.gesture = 'idle';
      }
    } else if (this.gesture === 'bet') {
      const t = this.gestureTimer / 0.7;
      if (t < 1) {
        const push = Math.sin(t * Math.PI);
        bodyPitch = push * 0.2;
        lWingX = -0.35 - push * 0.75;
        rWingX = -0.35 - push * 0.75;
        lWingZ = 0.24 - push * 0.18;
        rWingZ = -0.24 + push * 0.18;
      } else {
        this.gesture = 'idle';
      }
    } else if (this.gesture === 'fold') {
      const t = this.gestureTimer / 0.75;
      if (t < 1) {
        headYaw = Math.sin(t * Math.PI * 4) * 0.38;
        const push = Math.sin(t * Math.PI);
        rWingX = -0.3 - push * 0.65;
        bodyPitch = 0.12;
      } else {
        this.gesture = 'idle';
      }
    } else if (this.gesture === 'win') {
      // Joyful celebration: chair bounce + rapid wing flap!
      bodyY = 0.12 + Math.abs(Math.sin(elapsed * 9.5)) * 0.16;
      bodyRoll = Math.sin(elapsed * 9.5) * 0.1;
      headPitch = -0.14 + Math.sin(elapsed * 9.5) * 0.1;
      lWingZ = 0.75 + Math.sin(elapsed * 16) * 0.42;
      rWingZ = -0.75 - Math.sin(elapsed * 16) * 0.42;
      lWingX = -0.4;
      rWingX = -0.4;
    } else if (this.gesture === 'lose') {
      bodyY = 0.08;
      bodyPitch = 0.18;
      headPitch = 0.28;
      lWingX = -0.05;
      rWingX = -0.05;
    }

    // Smoothly interpolate transforms for silky 60fps animation
    const lerp = Math.min(1, dt * 12);
    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, bodyY, lerp);
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, bodyPitch, lerp);
    this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, bodyRoll, lerp);

    this.head.rotation.y = THREE.MathUtils.lerp(this.head.rotation.y, headYaw, lerp);
    this.head.rotation.x = THREE.MathUtils.lerp(this.head.rotation.x, headPitch, lerp);
    this.head.rotation.z = THREE.MathUtils.lerp(this.head.rotation.z, headRoll, lerp);

    this.leftWing.rotation.x = THREE.MathUtils.lerp(this.leftWing.rotation.x, lWingX, lerp);
    this.leftWing.rotation.z = THREE.MathUtils.lerp(this.leftWing.rotation.z, lWingZ, lerp);
    this.rightWing.rotation.x = THREE.MathUtils.lerp(this.rightWing.rotation.x, rWingX, lerp);
    this.rightWing.rotation.z = THREE.MathUtils.lerp(this.rightWing.rotation.z, rWingZ, lerp);
  }
}
