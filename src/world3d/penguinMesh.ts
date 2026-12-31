import * as THREE from 'three';
import {
  ChibiPenguinBuildOptions,
  ChibiPenguinPreset,
  ChibiPenguinRig,
  PenguinChibiBuilder,
} from './penguinChibiBuilder';

export type Penguin3DAccessory = ChibiPenguinPreset;

export interface PenguinRig extends ChibiPenguinRig {
  /** Updates periodic micro-blink & optional idle breathing for standalone rigs */
  updateBlink: (elapsed: number) => void;
}

/**
 * Creates a Chibi Vinyl 3D penguin rig backed by PenguinChibiBuilder's shared geometry/material cache.
 */
export function createPenguin3D(
  accessory: Penguin3DAccessory,
  options: ChibiPenguinBuildOptions = {}
): PenguinRig {
  const baseRig = PenguinChibiBuilder.build(accessory, options);
  let nextBlinkAt = 1.6 + Math.random() * 3.2;

  const updateBlink = (elapsed: number): void => {
    let lidClose = 0;
    if (elapsed >= nextBlinkAt) {
      const blinkElapsed = elapsed - nextBlinkAt;
      if (blinkElapsed < 0.14) {
        lidClose = Math.sin((blinkElapsed / 0.14) * Math.PI);
      } else {
        nextBlinkAt = elapsed + 2.5 + Math.random() * 3.5;
      }
    }
    baseRig.eyelidsMesh.rotation.x = THREE.MathUtils.lerp(-Math.PI * 0.68, 0.1, lidClose);
  };

  return {
    ...baseRig,
    updateBlink,
  };
}
