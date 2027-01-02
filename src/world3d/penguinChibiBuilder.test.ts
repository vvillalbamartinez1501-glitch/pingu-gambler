import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ChibiPenguinPreset,
  disposeChibiPenguinResources,
  GARMENT_LAYER_OFFSETS,
  PENGUIN_RIG_LIMITS,
  PenguinChibiBuilder,
  torsoRadiusAt,
} from './penguinChibiBuilder';
import { createPenguin3D } from './penguinMesh';
import { PenguinGesture, PenguinModel } from './penguinModel';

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

  it('builds every modular preset within the 800-1,800 effective triangle budget', () => {
    for (const preset of ALL_PRESETS) {
      const rig = PenguinChibiBuilder.build(preset, { seated: true });
      const tris = PenguinChibiBuilder.countTriangles(rig.group);
      expect(tris, `Preset "${preset}" triangle count (${tris})`).toBeGreaterThanOrEqual(800);
      expect(tris, `Preset "${preset}" triangle count (${tris})`).toBeLessThanOrEqual(1800);
      expect(rig.bodyPivot).toBeInstanceOf(THREE.Group);
      expect(rig.head).toBeInstanceOf(THREE.Group);
      expect(rig.headAnchor).toBeInstanceOf(THREE.Group);
      expect(rig.headAnchor.parent).toBe(rig.head);
      expect(rig.lowerBeak).toBeInstanceOf(THREE.Group);
      expect(rig.eyelidsMesh).toBeInstanceOf(THREE.Mesh);
      expect(rig.leftWing).toBeInstanceOf(THREE.Group);
      expect(rig.rightWing).toBeInstanceOf(THREE.Group);
    }
  });

  it('enforces strictly increasing garment layer clearances and wing shoulder offset', () => {
    expect(GARMENT_LAYER_OFFSETS.belly).toBeLessThan(GARMENT_LAYER_OFFSETS.shirt);
    expect(GARMENT_LAYER_OFFSETS.shirt).toBeLessThan(GARMENT_LAYER_OFFSETS.coat);
    expect(GARMENT_LAYER_OFFSETS.coat).toBeLessThan(GARMENT_LAYER_OFFSETS.belt);
    expect(GARMENT_LAYER_OFFSETS.belt).toBeLessThan(GARMENT_LAYER_OFFSETS.trim);
    expect(GARMENT_LAYER_OFFSETS.trim).toBeLessThan(GARMENT_LAYER_OFFSETS.neckwear);
    expect(GARMENT_LAYER_OFFSETS.neckwear).toBeLessThan(GARMENT_LAYER_OFFSETS.wingShoulder);

    const rig = PenguinChibiBuilder.build('dealer');
    const shoulderR = torsoRadiusAt(0.73);
    expect(Math.abs(rig.leftWing.position.x)).toBeGreaterThan(shoulderR + GARMENT_LAYER_OFFSETS.coat);
    expect(rig.rightWing.position.x).toBeGreaterThan(shoulderR + GARMENT_LAYER_OFFSETS.coat);
  });

  it('mounts eyewear & headwear on headAnchor clear of eyes/skull with anti-Z-fighting materials', () => {
    const headwearPresets: ChibiPenguinPreset[] = [
      'dealer',
      'vip_player',
      'tophat',
      'monocle',
      'sunglasses',
      'bowtie',
      'scarf',
    ];
    for (const preset of headwearPresets) {
      const rig = PenguinChibiBuilder.build(preset);
      expect(rig.headAnchor.children.length, `Preset "${preset}" headAnchor`).toBeGreaterThan(0);
      for (const child of rig.headAnchor.children) {
        if (child instanceof THREE.Mesh) {
          const mat = child.material as THREE.MeshStandardMaterial;
          expect(mat.polygonOffset).toBe(true);
          if (mat.transparent) {
            expect(mat.depthWrite).toBe(false);
          }
        }
      }
    }

    // Verify sunglasses dark lenses sit strictly in front of the button eyes (z = 0.2985)
    const shadesRig = PenguinChibiBuilder.build('sunglasses');
    const darkLensMesh = shadesRig.headAnchor.children.find(
      (c) => c instanceof THREE.Mesh && (c.material as THREE.MeshStandardMaterial).color.getHex() === 0x0b1220
    ) as THREE.Mesh | undefined;
    expect(darkLensMesh).toBeDefined();
    darkLensMesh!.geometry.computeBoundingBox();
    expect(darkLensMesh!.geometry.boundingBox!.min.z).toBeGreaterThan(0.305);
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

  it('drives procedural expressions and clamps head/wing rotations across every gesture', () => {
    const model = new PenguinModel('dealer', 0.2, 1.0);
    const gestures: PenguinGesture[] = ['idle', 'thinking', 'check', 'bet', 'fold', 'win', 'lose'];
    let t = 0;
    for (const g of gestures) {
      model.triggerGesture(g);
      for (let i = 0; i < 18; i++) {
        t += 0.05;
        model.update(t, 0.05);
        expect(model.leftWing.rotation.z).toBeGreaterThanOrEqual(
          PENGUIN_RIG_LIMITS.minWingOutZ - 0.02
        );
        expect(model.rightWing.rotation.z).toBeLessThanOrEqual(
          -PENGUIN_RIG_LIMITS.minWingOutZ + 0.02
        );
        expect(model.head.rotation.x).toBeLessThanOrEqual(PENGUIN_RIG_LIMITS.maxHeadPitch + 0.02);
        expect(model.head.rotation.x).toBeGreaterThanOrEqual(
          PENGUIN_RIG_LIMITS.minHeadPitch - 0.02
        );
      }
    }

    model.triggerGesture('win');
    for (let i = 0; i < 20; i++) {
      model.update(10 + i * 0.05, 0.05);
    }
    expect(model.rig.lowerBeak.rotation.x).toBeGreaterThan(0.05);

    model.triggerGesture('lose');
    for (let i = 0; i < 20; i++) {
      model.update(12 + i * 0.05, 0.05);
    }
    expect(model.bodyPivot.scale.y).toBeLessThan(0.96);

    const standRig = createPenguin3D('vip_player');
    standRig.updateBlink(0.5);
    expect(standRig.group.children.length).toBeGreaterThan(0);
  });
});
