import * as THREE from 'three';
import { createPenguin3D, PenguinRig } from './penguinMesh';
import { Collider } from './types';

export interface TouchInputVector {
  x: number; // -1..1
  y: number; // -1..1 (forward is -1 or +1; we'll use +1 = forward)
}

export class PlayerController {
  public readonly rig: PenguinRig;
  public readonly position = new THREE.Vector3(0, 0, 8.4);
  public facingAngle = Math.PI; // Facing -Z (toward the center poker table)
  public cameraYaw = 0; // Camera behind player (+Z looking toward -Z)
  public cameraPitch = 0.34;

  private readonly keys = new Set<string>();
  private readonly playerRadius = 0.52;
  private readonly moveSpeed = 4.6;
  private readonly turnSpeed = 2.0;
  private waddlePhase = 0;
  private lastStepHalf = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private touchMove: TouchInputVector = { x: 0, y: 0 };
  private nearInteractable = false;

  private onFootstep?: () => void;
  private onInteract?: () => void;

  private readonly currentCamPos = new THREE.Vector3(0, 3.6, 13.8);
  private readonly currentCamLook = new THREE.Vector3(0, 1.2, 6.0);

  constructor(
    scene: THREE.Scene,
    domElement: HTMLElement,
    callbacks: { onFootstep?: () => void; onInteract?: () => void } = {}
  ) {
    this.onFootstep = callbacks.onFootstep;
    this.onInteract = callbacks.onInteract;

    this.rig = createPenguin3D('vip_player', { scale: 0.96 });
    this.rig.group.position.copy(this.position);
    this.rig.group.rotation.y = this.facingAngle;
    scene.add(this.rig.group);

    this.bindInputs(domElement);
  }

  public setNearInteractable(near: boolean): void {
    this.nearInteractable = near;
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMove.x = x;
    this.touchMove.y = y;
  }

  public clearInputs(): void {
    this.keys.clear();
    this.touchMove.x = 0;
    this.touchMove.y = 0;
    this.isDragging = false;
  }

  public setVisible(visible: boolean): void {
    this.rig.group.visible = visible;
  }

  public placeStandingAt(pos: THREE.Vector3, facingYaw: number): void {
    this.position.copy(pos);
    this.facingAngle = facingYaw;
    this.rig.group.position.copy(this.position);
    this.rig.group.rotation.y = this.facingAngle;
    this.rig.bodyPivot.rotation.z = 0;
    this.rig.bodyPivot.position.y = 0;
  }

  public getDesiredCameraState(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    const camDist = 5.2;
    const camHeight = 2.2 + Math.sin(this.cameraPitch) * 3.1;
    const horizDist = Math.cos(this.cameraPitch) * camDist;

    const desiredPos = new THREE.Vector3(
      this.position.x + Math.sin(this.cameraYaw) * horizDist,
      camHeight,
      this.position.z + Math.cos(this.cameraYaw) * horizDist
    );

    const desiredLook = new THREE.Vector3(
      this.position.x - Math.sin(this.cameraYaw) * 1.4,
      1.18,
      this.position.z - Math.cos(this.cameraYaw) * 1.4
    );

    return { pos: desiredPos, lookAt: desiredLook };
  }

  public syncCameraInstant(camera: THREE.PerspectiveCamera): void {
    const { pos, lookAt } = this.getDesiredCameraState();
    this.currentCamPos.copy(pos);
    this.currentCamLook.copy(lookAt);
    camera.position.copy(pos);
    camera.lookAt(lookAt);
  }

  private bindInputs(domElement: HTMLElement): void {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'KeyQ' ||
        code === 'KeyE'
      ) {
        if (code === 'KeyE' && this.nearInteractable && !e.repeat) {
          this.onInteract?.();
          return;
        }
        this.keys.add(code);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.clearInputs();
    });

    domElement.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      this.cameraYaw -= dx * 0.0055;
      this.cameraPitch = Math.max(0.14, Math.min(0.68, this.cameraPitch + dy * 0.0038));
    });

    window.addEventListener('pointerup', () => {
      this.isDragging = false;
    });
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    colliders: Collider[],
    arenaRadius: number
  ): void {
    // Q / E camera orbit (E only orbits when not prompting to sit)
    if (this.keys.has('KeyQ')) {
      this.cameraYaw += this.turnSpeed * dt;
    }
    if (this.keys.has('KeyE') && !this.nearInteractable) {
      this.cameraYaw -= this.turnSpeed * dt;
    }

    // Movement input relative to camera yaw
    let forward = this.touchMove.y;
    let strafe = this.touchMove.x;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;

    const inputLen = Math.hypot(forward, strafe);
    const isMoving = inputLen > 0.08;

    if (isMoving) {
      const nf = forward / Math.max(1, inputLen);
      const ns = strafe / Math.max(1, inputLen);

      // Camera forward vector on XZ plane
      const fwdX = -Math.sin(this.cameraYaw);
      const fwdZ = -Math.cos(this.cameraYaw);
      const rightX = Math.cos(this.cameraYaw);
      const rightZ = -Math.sin(this.cameraYaw);

      const moveX = (fwdX * nf + rightX * ns) * this.moveSpeed * dt;
      const moveZ = (fwdZ * nf + rightZ * ns) * this.moveSpeed * dt;

      this.position.x += moveX;
      this.position.z += moveZ;

      this.resolveCollisions(colliders, arenaRadius);

      // Smoothly turn penguin toward movement direction
      const targetAngle = Math.atan2(moveX, moveZ);
      let diff = targetAngle - this.facingAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.facingAngle += diff * Math.min(1, dt * 11);

      // Classic penguin waddle animation
      this.waddlePhase += dt * 11.5;
      const sway = Math.sin(this.waddlePhase);
      this.rig.bodyPivot.rotation.z = sway * 0.14;
      this.rig.bodyPivot.position.y = Math.abs(sway) * 0.065;
      this.rig.leftWing.rotation.z = 0.25 + sway * 0.22;
      this.rig.rightWing.rotation.z = -0.25 + sway * 0.22;
      this.rig.leftFoot.position.y = 0.04 + Math.max(0, sway) * 0.06;
      this.rig.rightFoot.position.y = 0.04 + Math.max(0, -sway) * 0.06;

      // Trigger subtle footstep audio on each half-cycle
      const stepHalf = Math.floor(this.waddlePhase / Math.PI);
      if (stepHalf !== this.lastStepHalf) {
        this.lastStepHalf = stepHalf;
        this.onFootstep?.();
      }
    } else {
      // Gentle idle settle
      this.rig.bodyPivot.rotation.z *= Math.max(0, 1 - dt * 10);
      this.rig.bodyPivot.position.y = Math.sin(elapsed * 2.4) * 0.016;
      this.rig.leftWing.rotation.z = 0.22;
      this.rig.rightWing.rotation.z = -0.22;
      this.rig.leftFoot.position.y = 0.04;
      this.rig.rightFoot.position.y = 0.04;
    }

    this.rig.group.position.copy(this.position);
    this.rig.group.rotation.y = this.facingAngle;

    // Smooth 3rd-person follow camera
    const { pos: desiredPos, lookAt: desiredLook } = this.getDesiredCameraState();
    // Clamp camera inside the octagonal hall so it never clips behind walls
    const camDistFromCenter = Math.hypot(desiredPos.x, desiredPos.z);
    const maxCamR = arenaRadius - 0.5;
    if (camDistFromCenter > maxCamR) {
      const scale = maxCamR / camDistFromCenter;
      desiredPos.x *= scale;
      desiredPos.z *= scale;
    }

    const alpha = 1 - Math.exp(-dt * 7.5);
    this.currentCamPos.lerp(desiredPos, alpha);
    this.currentCamLook.lerp(desiredLook, alpha);

    camera.position.copy(this.currentCamPos);
    camera.lookAt(this.currentCamLook);
  }

  private resolveCollisions(colliders: Collider[], arenaRadius: number): void {
    // Keep inside octagonal hall
    const distFromOrigin = Math.hypot(this.position.x, this.position.z);
    const maxR = arenaRadius - this.playerRadius;
    if (distFromOrigin > maxR) {
      const scale = maxR / distFromOrigin;
      this.position.x *= scale;
      this.position.z *= scale;
    }

    for (const col of colliders) {
      if (col.kind === 'circle') {
        const dx = this.position.x - col.x;
        const dz = this.position.z - col.z;
        const dist = Math.hypot(dx, dz);
        const minDist = col.radius + this.playerRadius;
        if (dist < minDist && dist > 0.0001) {
          const push = (minDist - dist) / dist;
          this.position.x += dx * push;
          this.position.z += dz * push;
        }
      } else {
        // Circle vs AABB
        const closestX = Math.max(col.minX, Math.min(this.position.x, col.maxX));
        const closestZ = Math.max(col.minZ, Math.min(this.position.z, col.maxZ));
        const dx = this.position.x - closestX;
        const dz = this.position.z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < this.playerRadius * this.playerRadius) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = (this.playerRadius - dist) / dist;
            this.position.x += dx * push;
            this.position.z += dz * push;
          } else {
            this.position.z = col.maxZ + this.playerRadius;
          }
        }
      }
    }
  }
}
