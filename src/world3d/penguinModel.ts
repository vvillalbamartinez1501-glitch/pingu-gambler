import * as THREE from 'three';
import { PenguinAccessory } from '../poker/types';
import {
  ChibiPenguinPreset,
  ChibiPenguinRig,
  PENGUIN_RIG_LIMITS,
  PenguinChibiBuilder,
  PenguinVariant,
  variantForPreset,
} from './penguinChibiBuilder';

export type { ChibiPenguinPreset, PenguinVariant };

export type PenguinGesture =
  | 'idle'
  | 'thinking'
  | 'check'
  | 'bet'
  | 'fold'
  | 'win'
  | 'lose';

export function variantForAccessory(accessory: PenguinAccessory | ChibiPenguinPreset): PenguinVariant {
  return variantForPreset(accessory);
}

/**
 * Animated Chibi Vinyl Penguin actor used across Poker, Blackjack, Roulette, Plinko, Slots, and Lounge.
 * Supports periodic micro-blinking, articulated beak, idle breathing, thinking tilt, check tap,
 * bet push, joyful celebration bounce/flap, and soft defeat/fold shrink.
 */
export class PenguinModel {
  public readonly rig: ChibiPenguinRig;
  public readonly group: THREE.Group;
  public readonly bodyPivot: THREE.Group;
  public readonly head: THREE.Group;
  public readonly leftWing: THREE.Group;
  public readonly rightWing: THREE.Group;
  private readonly eyelidsMesh: THREE.Mesh;
  private readonly lowerBeak: THREE.Group;

  private gesture: PenguinGesture = 'idle';
  private gestureTimer = 0;
  private isFoldedState = false;
  private readonly phaseOffset: number;
  private nextBlinkAt = 2.0;
  private lookYawTarget = 0;
  private lookPitchTarget = 0;
  private readonly baseScale: number;
  private targetOccupied = true;
  private seatPresence = 1;

  constructor(
    preset: ChibiPenguinPreset,
    phaseOffset = 0,
    scale = 0.96,
    castShadow = false
  ) {
    this.phaseOffset = phaseOffset;
    this.baseScale = scale;
    this.nextBlinkAt = 1.5 + Math.random() * 3.0;

    this.rig = PenguinChibiBuilder.build(preset, {
      seated: true,
      scale,
      castShadow,
    });

    this.group = this.rig.group;
    this.bodyPivot = this.rig.bodyPivot;
    this.head = this.rig.head;
    this.leftWing = this.rig.leftWing;
    this.rightWing = this.rig.rightWing;
    this.eyelidsMesh = this.rig.eyelidsMesh;
    this.lowerBeak = this.rig.lowerBeak;
  }

  public setFolded(folded: boolean): void {
    this.isFoldedState = folded;
  }

  public isOccupied(): boolean {
    return this.targetOccupied;
  }

  public setOccupied(occupied: boolean, immediate = false): void {
    if (this.targetOccupied === occupied && !immediate) return;
    this.targetOccupied = occupied;
    if (immediate) {
      this.seatPresence = occupied ? 1 : 0;
      this.group.visible = occupied;
      this.group.scale.setScalar(occupied ? this.baseScale : 0.001);
      return;
    }
    if (occupied) {
      this.group.visible = true;
      this.triggerGesture('check');
    } else {
      this.triggerGesture('fold');
    }
  }

  public setLookTarget(yawOffset: number, pitchOffset = 0): void {
    this.lookYawTarget = THREE.MathUtils.clamp(
      yawOffset,
      -PENGUIN_RIG_LIMITS.maxHeadYaw,
      PENGUIN_RIG_LIMITS.maxHeadYaw
    );
    this.lookPitchTarget = THREE.MathUtils.clamp(
      pitchOffset,
      PENGUIN_RIG_LIMITS.minHeadPitch,
      PENGUIN_RIG_LIMITS.maxHeadPitch
    );
  }

  public triggerGesture(gesture: PenguinGesture): void {
    this.gesture = gesture;
    this.gestureTimer = 0;
  }

  public getHeadWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    this.head.getWorldPosition(out);
    out.y += 0.44;
    return out;
  }

  public update(elapsed: number, dt: number): void {
    // 0. Smooth sit-down / hop-off chair transition
    const targetP = this.targetOccupied ? 1 : 0;
    if (Math.abs(this.seatPresence - targetP) > 0.002) {
      const step = Math.min(1, dt * 4.8);
      this.seatPresence = THREE.MathUtils.lerp(this.seatPresence, targetP, step);
      if (Math.abs(this.seatPresence - targetP) <= 0.01) {
        this.seatPresence = targetP;
      }
      const s = Math.max(0.001, this.seatPresence * this.baseScale);
      this.group.scale.setScalar(s);
      if (!this.targetOccupied && this.seatPresence <= 0.01) {
        this.group.visible = false;
      }
    }
    if (!this.group.visible) return;

    const transitionHopY =
      this.seatPresence > 0.02 && this.seatPresence < 0.98
        ? Math.sin(this.seatPresence * Math.PI) * 0.28
        : 0;

    this.gestureTimer += dt;

    // 1. Periodic micro-blink & sleepy/folded eyelids
    let lidClose = 0;
    if (elapsed >= this.nextBlinkAt) {
      const blinkElapsed = elapsed - this.nextBlinkAt;
      if (blinkElapsed < 0.14) {
        lidClose = Math.sin((blinkElapsed / 0.14) * Math.PI);
      } else {
        this.nextBlinkAt = elapsed + 2.4 + Math.random() * 3.4;
      }
    }
    const baseLidAngle =
      this.isFoldedState || this.gesture === 'lose' ? -Math.PI * 0.24 : -Math.PI * 0.68;
    this.eyelidsMesh.rotation.x = THREE.MathUtils.lerp(baseLidAngle, 0.1, lidClose);

    // 2. Base idle posture with gentle chibi breathing & subtle squash-stretch
    const breath = Math.sin(elapsed * 2.2 + this.phaseOffset);
    let bodyY = this.rig.baseBodyY + breath * 0.016;
    let bodyScaleY = 1 + breath * 0.018;
    let bodyScaleXZ = 1 - breath * 0.009;
    let bodyPitch = this.isFoldedState ? 0.14 : 0;
    let bodyRoll = Math.sin(elapsed * 1.15 + this.phaseOffset) * 0.026;
    let headYaw = this.lookYawTarget + Math.sin(elapsed * 0.85 + this.phaseOffset) * 0.085;
    let headPitch =
      (this.isFoldedState ? 0.22 : this.lookPitchTarget) +
      Math.sin(elapsed * 1.35 + this.phaseOffset) * 0.028;
    let headRoll = 0;
    let lWingX = -0.22;
    let lWingZ = 0.28;
    let rWingX = -0.22;
    let rWingZ = -0.28;
    let beakOpen = 0;

    // 3. Active gesture overrides connected to casino games
    if (this.gesture === 'thinking') {
      // Curious head tilt + alternating glance toward cards/chips/wheel
      headRoll = Math.sin(elapsed * 2.1 + this.phaseOffset) * 0.17;
      headYaw = this.lookYawTarget * 0.5 + Math.sin(elapsed * 1.55 + this.phaseOffset) * 0.28;
      headPitch = 0.13 + Math.sin(elapsed * 2.6) * 0.07;
      rWingX = -0.74 + Math.abs(Math.sin(elapsed * 5.8)) * 0.22;
      rWingZ = -0.26;
      beakOpen = Math.max(0, Math.sin(elapsed * 3.8)) * 0.08;
    } else if (this.gesture === 'check') {
      // Clean double flipper tap on the felt
      const t = this.gestureTimer / 0.65;
      if (t < 1) {
        const tap = Math.sin(t * Math.PI * 4);
        rWingX = -0.82 - Math.max(0, tap) * 0.36;
        bodyPitch = 0.08;
        headPitch = 0.12;
        beakOpen = Math.max(0, tap) * 0.14;
      } else {
        this.gesture = 'idle';
      }
    } else if (this.gesture === 'bet') {
      // Confident forward push with both flippers (kept clear of coat/vest sides)
      const t = this.gestureTimer / 0.72;
      if (t < 1) {
        const push = Math.sin(t * Math.PI);
        bodyPitch = push * 0.19;
        bodyScaleY = 1 + push * 0.04;
        bodyScaleXZ = 1 - push * 0.02;
        lWingX = -0.32 - push * 0.78;
        rWingX = -0.32 - push * 0.78;
        lWingZ = 0.3 - push * 0.05;
        rWingZ = -0.3 + push * 0.05;
        beakOpen = push * 0.22;
      } else {
        this.gesture = 'idle';
      }
    } else if (this.gesture === 'fold') {
      // Gentle head-shake + soft shrink back
      const t = this.gestureTimer / 0.78;
      if (t < 1) {
        headYaw = Math.sin(t * Math.PI * 4) * 0.36;
        const push = Math.sin(t * Math.PI);
        rWingX = -0.26 - push * 0.58;
        bodyPitch = 0.12;
        bodyScaleY = 1 - push * 0.07;
        bodyScaleXZ = 1 + push * 0.04;
      } else {
        this.gesture = 'idle';
      }
    } else if (this.gesture === 'win') {
      // Joyful vinyl-toy hop + rapid flipper flap + happy open beak
      const hop = Math.abs(Math.sin(elapsed * 9.5 + this.phaseOffset));
      bodyY = this.rig.baseBodyY + hop * 0.17;
      bodyScaleY = 1 + hop * 0.07 - (1 - hop) * 0.04;
      bodyScaleXZ = 1 - hop * 0.035 + (1 - hop) * 0.025;
      bodyRoll = Math.sin(elapsed * 9.5 + this.phaseOffset) * 0.11;
      headPitch = -0.15 + hop * 0.09;
      lWingZ = 0.78 + Math.sin(elapsed * 16.5) * 0.44;
      rWingZ = -0.78 - Math.sin(elapsed * 16.5) * 0.44;
      lWingX = -0.38;
      rWingX = -0.38;
      beakOpen = 0.24 + Math.abs(Math.sin(elapsed * 9.5)) * 0.16;
    } else if (this.gesture === 'lose') {
      // Soft adorable shrink & head droop (clamped so chin stays clear of scarf/bowtie)
      bodyY = this.rig.baseBodyY - 0.04;
      bodyScaleY = 0.91;
      bodyScaleXZ = 1.05;
      bodyPitch = 0.18;
      headPitch = 0.24;
      lWingX = -0.05;
      rWingX = -0.05;
      lWingZ = PENGUIN_RIG_LIMITS.minWingOutZ;
      rWingZ = -PENGUIN_RIG_LIMITS.minWingOutZ;
      beakOpen = 0;
    }

    // Clamp head and wing rotations so accessories/neckwear and coat sides never clip
    headYaw = THREE.MathUtils.clamp(
      headYaw,
      -PENGUIN_RIG_LIMITS.maxHeadYaw,
      PENGUIN_RIG_LIMITS.maxHeadYaw
    );
    headPitch = THREE.MathUtils.clamp(
      headPitch,
      PENGUIN_RIG_LIMITS.minHeadPitch,
      PENGUIN_RIG_LIMITS.maxHeadPitch
    );
    headRoll = THREE.MathUtils.clamp(
      headRoll,
      -PENGUIN_RIG_LIMITS.maxHeadRoll,
      PENGUIN_RIG_LIMITS.maxHeadRoll
    );
    lWingZ = THREE.MathUtils.clamp(
      lWingZ,
      PENGUIN_RIG_LIMITS.minWingOutZ,
      PENGUIN_RIG_LIMITS.maxWingOutZ
    );
    rWingZ = THREE.MathUtils.clamp(
      rWingZ,
      -PENGUIN_RIG_LIMITS.maxWingOutZ,
      -PENGUIN_RIG_LIMITS.minWingOutZ
    );

    const lerp = Math.min(1, dt * 12);
    this.bodyPivot.position.y = THREE.MathUtils.lerp(
      this.bodyPivot.position.y,
      bodyY + transitionHopY,
      lerp
    );
    this.bodyPivot.scale.y = THREE.MathUtils.lerp(this.bodyPivot.scale.y, bodyScaleY, lerp);
    this.bodyPivot.scale.x = THREE.MathUtils.lerp(this.bodyPivot.scale.x, bodyScaleXZ, lerp);
    this.bodyPivot.scale.z = THREE.MathUtils.lerp(this.bodyPivot.scale.z, bodyScaleXZ, lerp);
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, bodyPitch, lerp);
    this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, bodyRoll, lerp);

    this.head.rotation.y = THREE.MathUtils.lerp(this.head.rotation.y, headYaw, lerp);
    this.head.rotation.x = THREE.MathUtils.lerp(this.head.rotation.x, headPitch, lerp);
    this.head.rotation.z = THREE.MathUtils.lerp(this.head.rotation.z, headRoll, lerp);

    this.lowerBeak.rotation.x = THREE.MathUtils.lerp(this.lowerBeak.rotation.x, beakOpen, lerp);

    this.leftWing.rotation.x = THREE.MathUtils.lerp(this.leftWing.rotation.x, lWingX, lerp);
    this.leftWing.rotation.z = THREE.MathUtils.lerp(this.leftWing.rotation.z, lWingZ, lerp);
    this.rightWing.rotation.x = THREE.MathUtils.lerp(this.rightWing.rotation.x, rWingX, lerp);
    this.rightWing.rotation.z = THREE.MathUtils.lerp(this.rightWing.rotation.z, rWingZ, lerp);
  }
}
