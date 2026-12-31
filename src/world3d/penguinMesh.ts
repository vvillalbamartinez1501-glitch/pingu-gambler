import * as THREE from 'three';
import { PenguinAccessory } from '../poker/types';

export type Penguin3DAccessory = PenguinAccessory | 'bartender' | 'vip_player';

export interface PenguinRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  head: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftFoot: THREE.Mesh;
  rightFoot: THREE.Mesh;
}

// Shared materials to keep draw calls and memory lightweight
const matFeathers = new THREE.MeshStandardMaterial({
  color: 0x0f1f33,
  roughness: 0.62,
  metalness: 0.08,
});

const matBelly = new THREE.MeshStandardMaterial({
  color: 0xeaf6ff,
  roughness: 0.55,
  metalness: 0.04,
});

const matBeak = new THREE.MeshStandardMaterial({
  color: 0xf59e0b,
  roughness: 0.35,
  metalness: 0.12,
});

const matEyeWhite = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.2,
});

const matEyePupil = new THREE.MeshStandardMaterial({
  color: 0x07111c,
  roughness: 0.1,
  metalness: 0.2,
});

const matGold = new THREE.MeshStandardMaterial({
  color: 0xf5b841,
  roughness: 0.26,
  metalness: 0.78,
});

const matHatDark = new THREE.MeshStandardMaterial({
  color: 0x162030,
  roughness: 0.5,
  metalness: 0.15,
});

const matEmerald = new THREE.MeshStandardMaterial({
  color: 0x10b981,
  roughness: 0.35,
  metalness: 0.2,
});

const matCrimson = new THREE.MeshStandardMaterial({
  color: 0xe11d48,
  roughness: 0.38,
  metalness: 0.18,
});

const matAmberScarf = new THREE.MeshStandardMaterial({
  color: 0xd97706,
  roughness: 0.65,
  metalness: 0.08,
});

const matShades = new THREE.MeshStandardMaterial({
  color: 0x090e17,
  roughness: 0.12,
  metalness: 0.85,
});

const matIceLens = new THREE.MeshStandardMaterial({
  color: 0x7dd3fc,
  roughness: 0.1,
  metalness: 0.2,
  transparent: true,
  opacity: 0.45,
});

function attachAccessory(
  accessory: Penguin3DAccessory,
  head: THREE.Group,
  bodyPivot: THREE.Group,
  rightWing: THREE.Group
): void {
  if (accessory === 'tophat' || accessory === 'vip_player') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 18), matHatDark);
    brim.position.y = 0.25;
    brim.castShadow = true;
    head.add(brim);

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.34, 18), matHatDark);
    crown.position.y = 0.43;
    crown.castShadow = true;
    head.add(crown);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.234, 0.234, 0.06, 18), matGold);
    band.position.y = 0.31;
    head.add(band);
  }

  if (accessory === 'vip_player' || accessory === 'scarf') {
    const scarfRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.27, 0.065, 10, 20),
      accessory === 'vip_player' ? matGold : matAmberScarf
    );
    scarfRing.rotation.x = Math.PI / 2;
    scarfRing.position.y = 1.07;
    bodyPivot.add(scarfRing);

    const scarfTail = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.32, 0.05),
      accessory === 'vip_player' ? matAmberScarf : matGold
    );
    scarfTail.position.set(0.16, 0.9, 0.27);
    scarfTail.rotation.z = -0.18;
    bodyPivot.add(scarfTail);
  }

  if (accessory === 'monocle') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.014, 8, 18), matGold);
    ring.position.set(0.11, 0.04, 0.26);
    head.add(ring);

    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.075, 16), matIceLens);
    lens.position.set(0.11, 0.04, 0.26);
    head.add(lens);

    // Subtle ice crystal tiara
    const tiara = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), matIceLens);
    tiara.position.set(0, 0.31, 0.08);
    head.add(tiara);
  }

  if (accessory === 'sunglasses') {
    const frameGeo = new THREE.BoxGeometry(0.14, 0.085, 0.04);
    const leftLens = new THREE.Mesh(frameGeo, matShades);
    leftLens.position.set(-0.1, 0.04, 0.255);
    const rightLens = new THREE.Mesh(frameGeo, matShades);
    rightLens.position.set(0.1, 0.04, 0.255);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.03), matGold);
    bridge.position.set(0, 0.055, 0.26);
    head.add(leftLens, rightLens, bridge);
  }

  if (accessory === 'bowtie' || accessory === 'bartender') {
    const matTie = accessory === 'bartender' ? matCrimson : matEmerald;
    const leftBow = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.13, 6), matTie);
    leftBow.rotation.z = -Math.PI / 2;
    leftBow.position.set(-0.065, 1.02, 0.33);
    const rightBow = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.13, 6), matTie);
    rightBow.rotation.z = Math.PI / 2;
    rightBow.position.set(0.065, 1.02, 0.33);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), matGold);
    knot.position.set(0, 1.02, 0.34);
    bodyPivot.add(leftBow, rightBow, knot);
  }

  if (accessory === 'bartender') {
    // Silver cocktail shaker in right wing
    const shaker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.045, 0.22, 12),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.18, metalness: 0.9 })
    );
    shaker.position.set(0.06, -0.32, 0.14);
    shaker.rotation.x = 0.4;
    rightWing.add(shaker);
  }
}

export function createPenguin3D(
  accessory: Penguin3DAccessory,
  options: { seated?: boolean; scale?: number } = {}
): PenguinRig {
  const { seated = false, scale = 1 } = options;
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 16), matFeathers);
  torso.scale.set(0.92, 1.28, 0.86);
  torso.position.y = 0.66;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  // White Belly
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 14), matBelly);
  belly.scale.set(0.84, 1.15, 0.62);
  belly.position.set(0, 0.63, 0.17);
  bodyPivot.add(belly);

  // Head
  const head = new THREE.Group();
  head.position.set(0, 1.28, 0.02);
  bodyPivot.add(head);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.29, 16, 14), matFeathers);
  skull.castShadow = true;
  head.add(skull);

  // Cheeks
  const cheekGeo = new THREE.SphereGeometry(0.14, 12, 10);
  const leftCheek = new THREE.Mesh(cheekGeo, matBelly);
  leftCheek.scale.set(0.85, 1.0, 0.55);
  leftCheek.position.set(-0.1, -0.02, 0.2);
  const rightCheek = new THREE.Mesh(cheekGeo, matBelly);
  rightCheek.scale.set(0.85, 1.0, 0.55);
  rightCheek.position.set(0.1, -0.02, 0.2);
  head.add(leftCheek, rightCheek);

  // Eyes
  const eyeGeo = new THREE.SphereGeometry(0.052, 10, 10);
  const pupilGeo = new THREE.SphereGeometry(0.028, 8, 8);
  const leftEye = new THREE.Mesh(eyeGeo, matEyeWhite);
  leftEye.position.set(-0.1, 0.05, 0.235);
  const rightEye = new THREE.Mesh(eyeGeo, matEyeWhite);
  rightEye.position.set(0.1, 0.05, 0.235);
  const leftPupil = new THREE.Mesh(pupilGeo, matEyePupil);
  leftPupil.position.set(-0.1, 0.05, 0.275);
  const rightPupil = new THREE.Mesh(pupilGeo, matEyePupil);
  rightPupil.position.set(0.1, 0.05, 0.275);
  head.add(leftEye, rightEye, leftPupil, rightPupil);

  // Beak
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.2, 10), matBeak);
  beak.rotation.x = Math.PI / 2 + 0.14;
  beak.position.set(0, -0.03, 0.31);
  beak.castShadow = true;
  head.add(beak);

  // Flippers
  const wingGeo = new THREE.SphereGeometry(0.12, 12, 10);
  wingGeo.scale(0.45, 2.2, 0.85);

  const leftWing = new THREE.Group();
  leftWing.position.set(-0.37, 0.96, 0.02);
  const leftWingMesh = new THREE.Mesh(wingGeo, matFeathers);
  leftWingMesh.position.set(-0.04, -0.22, 0);
  leftWingMesh.castShadow = true;
  leftWing.add(leftWingMesh);
  leftWing.rotation.z = 0.22;
  bodyPivot.add(leftWing);

  const rightWing = new THREE.Group();
  rightWing.position.set(0.37, 0.96, 0.02);
  const rightWingMesh = new THREE.Mesh(wingGeo, matFeathers);
  rightWingMesh.position.set(0.04, -0.22, 0);
  rightWingMesh.castShadow = true;
  rightWing.add(rightWingMesh);
  rightWing.rotation.z = -0.22;
  bodyPivot.add(rightWing);

  // Feet
  const footGeo = new THREE.BoxGeometry(0.16, 0.06, 0.26);
  const leftFoot = new THREE.Mesh(footGeo, matBeak);
  leftFoot.position.set(-0.15, 0.04, seated ? 0.24 : 0.08);
  leftFoot.castShadow = true;
  const rightFoot = new THREE.Mesh(footGeo, matBeak);
  rightFoot.position.set(0.15, 0.04, seated ? 0.24 : 0.08);
  rightFoot.castShadow = true;
  group.add(leftFoot, rightFoot);

  attachAccessory(accessory, head, bodyPivot, rightWing);

  if (seated) {
    bodyPivot.position.y = 0.12;
  }

  group.scale.setScalar(scale);

  return {
    group,
    bodyPivot,
    head,
    leftWing,
    rightWing,
    leftFoot,
    rightFoot,
  };
}
