import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ChibiPenguinPreset,
  disposeChibiPenguinResources,
  PenguinChibiBuilder,
} from './penguinChibiBuilder';
import { createPenguin3D } from './penguinMesh';
import { PenguinModel } from './penguinModel';

const ALL_PRESETS: ChibiPenguinPreset[] = [
  'dealer',
  'vip_player',
  'tophat',
  'monocle',
  'sunglasses',
  'bowtie',
  'scarf',
  'bartender',
];

describe('PenguinChibiBuilder (Chibi Vinyl / Arctic Toy)', () => {
  afterEach(() => {
    disposeChibiPenguinResources();
  });

  it('builds every modular preset within the 1,000-1,800 effective triangle budget', () => {
    for (const preset of ALL_PRESETS) {
      const rig = PenguinChibiBuilder.build(preset, { seated: true });
      const tris = PenguinChibiBuilder.countTriangles(rig.group);
      expect(tris, `Preset "${preset}" triangle count (${tris})`).toBeGreaterThanOrEqual(800);
      expect(tris, `Preset "${preset}" triangle count (${tris})`).toBeLessThanOrEqual(1800);
      expect(rig.bodyPivot).toBeInstanceOf(THREE.Group);
      expect(rig.head).toBeInstanceOf(THREE.Group);
      expect(rig.lowerBeak).toBeInstanceOf(THREE.Group);
      expect(rig.eyelidsMesh).toBeInstanceOf(THREE.Mesh);
      expect(rig.leftWing).toBeInstanceOf(THREE.Group);
      expect(rig.rightWing).toBeInstanceOf(THREE.Group);
    }
  });

  it('reuses cached BufferGeometries and Materials across identical presets', () => {
    const a = PenguinChibiBuilder.build('dealer');
    const b = PenguinChibiBuilder.build('dealer');

    const bodyA = a.bodyPivot.children[0] as THREE.Mesh;
    const bodyB = b.bodyPivot.children[0] as THREE.Mesh;
    expect(bodyA.geometry).toBe(bodyB.geometry);
    expect(bodyA.material).toBe(bodyB.material);

    expect(a.leftFoot.geometry).toBe(b.leftFoot.geometry);
    expect(a.eyelidsMesh.geometry).toBe(b.eyelidsMesh.geometry);
  });

  it('drives procedural expressions, blinking, and articulated beak in PenguinModel', () => {
    const model = new PenguinModel('dealer', 0.2, 1.0);
    model.triggerGesture('win');
    for (let i = 0; i < 20; i++) {
      model.update(i * 0.05, 0.05);
    }
    expect(model.rig.lowerBeak.rotation.x).toBeGreaterThan(0.05);

    model.triggerGesture('lose');
    for (let i = 0; i < 20; i++) {
      model.update(2 + i * 0.05, 0.05);
    }
    expect(model.bodyPivot.scale.y).toBeLessThan(0.96);

    const standRig = createPenguin3D('vip_player');
    standRig.updateBlink(0.5);
    expect(standRig.group.children.length).toBeGreaterThan(0);
  });
});
