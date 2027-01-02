import * as THREE from 'three';
import { CASINO_ROOM } from './casinoLayout';
import type { ChibiPenguinPreset } from './penguinChibiBuilder';
import { createPenguin3D, PenguinRig } from './penguinMesh';
import { Collider } from './types';

export interface TouchInputVector {
  x: number; // -1..1
  y: number; // -1..1 (forward is -1 or +1; we'll use +1 = forward)
}

function createLocalLabelTexture(name: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const clean = name.trim();
  if (!clean) return null;

  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = '700 28px Inter, system-ui, -apple-system, sans-serif';
  const metrics = ctx.measureText(clean);
  const padX = 28;
  const pillW = Math.min(canvas.width - 16, Math.max(128, Math.ceil(metrics.width + padX * 2)));
  const pillH = 54;
  const x = (canvas.width - pillW) / 2;
  const y = (canvas.height - pillH) / 2;
  const r = pillH / 2;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + pillW - r, y);
  ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + r);
  ctx.lineTo(x + pillW, y + pillH - r);
  ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - r, y + pillH);
  ctx.lineTo(x + r, y + pillH);
  ctx.quadraticCurveTo(x, y + pillH, x, y + pillH - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  ctx.fillStyle = 'rgba(11, 22, 34, 0.84)';
  ctx.strokeStyle = 'rgba(245, 189, 69, 0.9)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#fef3c7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(clean, canvas.width / 2, canvas.height / 2 + 1, pillW - 24);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export class PlayerController {
  public readonly root = new THREE.Group();
  public rig: PenguinRig;
  public readonly position = new THREE.Vector3(
    CASINO_ROOM.playerSpawn.x,
    0,
    CASINO_ROOM.playerSpawn.z
  );
  public facingAngle = Math.PI; // Facing -Z (toward the center poker table)
  public cameraYaw = 0; // Camera behind player (+Z looking toward -Z)
  public cameraPitch = 0.34;

  private readonly scene: THREE.Scene;
  private currentPreset: ChibiPenguinPreset;
  private displayName = '';
  private labelSprite: THREE.Sprite | null = null;
  private labelTexture: THREE.CanvasTexture | null = null;

  private readonly keys = new Set<string>();
  private readonly playerRadius = 0.52;
  private readonly moveSpeed = 5.4;
  private readonly turnSpeed = 2.0;
  private waddlePhase = 0;
  private lastStepHalf = 0;
  private isDragging = false;
  private dragPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private touchMove: TouchInputVector = { x: 0, y: 0 };
  private nearInteractable = false;

  private onFootstep?: () => void;
  private onInteract?: () => void;
  private onChairAction?: () => void;

  private readonly currentCamPos = new THREE.Vector3(0, 3.6, 13.8);
  private readonly currentCamLook = new THREE.Vector3(0, 1.2, 6.0);
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly desiredCamLook = new THREE.Vector3();
  private readonly desiredCamState: { pos: THREE.Vector3; lookAt: THREE.Vector3 };

  constructor(
    scene: THREE.Scene,
    domElement: HTMLElement,
    callbacks: {
      onFootstep?: () => void;
      onInteract?: () => void;
      onChairAction?: () => void;
      initialPreset?: ChibiPenguinPreset;
      initialName?: string;
    } = {}
  ) {
    this.scene = scene;
    this.onFootstep = callbacks.onFootstep;
    this.onInteract = callbacks.onInteract;
    this.onChairAction = callbacks.onChairAction;
    this.desiredCamState = { pos: this.desiredCamPos, lookAt: this.desiredCamLook };

    this.currentPreset = callbacks.initialPreset ?? 'vip_player';
    this.rig = this.buildRig(this.currentPreset);
    this.rig.group.rotation.y = this.facingAngle;

    this.root.name = 'LocalPlayerRoot';
    this.root.position.copy(this.position);
    this.root.add(this.rig.group);
    this.scene.add(this.root);

    if (callbacks.initialName) {
      this.setDisplayName(callbacks.initialName);
    }

    this.bindInputs(domElement);
  }

  private buildRig(preset: ChibiPenguinPreset): PenguinRig {
    const rig = createPenguin3D(preset, { scale: 0.96, castShadow: false });
    rig.group.traverse((obj) => {
      obj.castShadow = false;
      obj.receiveShadow = false;
    });
    return rig;
  }

  public getPreset(): ChibiPenguinPreset {
    return this.currentPreset;
  }

  public setPreset(preset: ChibiPenguinPreset): void {
    if (this.currentPreset === preset) return;
    this.root.remove(this.rig.group);
    this.rig = this.buildRig(preset);
    this.rig.group.rotation.y = this.facingAngle;
    this.root.add(this.rig.group);
    this.currentPreset = preset;
  }

  public setDisplayName(name: string): void {
    const clean = name.trim();
    if (!clean || clean === this.displayName) return;
    this.displayName = clean;

    const nextTex = createLocalLabelTexture(clean);
    if (!nextTex) return;

    if (!this.labelSprite) {
      const mat = new THREE.SpriteMaterial({
        map: nextTex,
        transparent: true,
        depthWrite: false,
      });
      this.labelSprite = new THREE.Sprite(mat);
      this.labelSprite.position.set(0, 1.84, 0);
      this.labelSprite.scale.set(1.56, 0.39, 1);
      this.root.add(this.labelSprite);
      this.labelTexture = nextTex;
      return;
    }

    const mat = this.labelSprite.material as THREE.SpriteMaterial;
    this.labelTexture?.dispose();
    this.labelTexture = nextTex;
    mat.map = nextTex;
    mat.needsUpdate = true;
  }

  public dispose(): void {
    if (this.labelSprite) {
      (this.labelSprite.material as THREE.SpriteMaterial).dispose();
      this.labelSprite = null;
    }
    this.labelTexture?.dispose();
    this.labelTexture = null;
    this.scene.remove(this.root);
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
    this.dragPointerId = null;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public placeStandingAt(pos: THREE.Vector3, facingYaw: number): void {
    this.position.copy(pos);
    this.facingAngle = facingYaw;
    this.root.position.copy(this.position);
    this.rig.group.rotation.y = this.facingAngle;
    this.rig.bodyPivot.rotation.z = 0;
    this.rig.bodyPivot.position.y = 0;
  }

  public getDesiredCameraState(): { pos: THREE.Vector3; lookAt: THREE.Vector3 } {
    const camDist = 5.2;
    const camHeight = 2.2 + Math.sin(this.cameraPitch) * 3.1;
    const horizDist = Math.cos(this.cameraPitch) * camDist;

    this.desiredCamPos.set(
      this.position.x + Math.sin(this.cameraYaw) * horizDist,
      camHeight,
      this.position.z + Math.cos(this.cameraYaw) * horizDist
    );

    this.desiredCamLook.set(
      this.position.x - Math.sin(this.cameraYaw) * 1.4,
      1.18,
      this.position.z - Math.cos(this.cameraYaw) * 1.4
    );

    return this.desiredCamState;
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
      } else if (code === 'KeyF' && !e.repeat) {
        this.onChairAction?.();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.clearInputs();
    });

    domElement.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this.dragPointerId !== null) return;
      this.isDragging = true;
      this.dragPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging || e.pointerId !== this.dragPointerId) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      const sens = e.pointerType === 'touch' ? 1.25 : 1.0;
      this.cameraYaw -= dx * 0.0055 * sens;
      this.cameraPitch = Math.max(0.14, Math.min(0.68, this.cameraPitch + dy * 0.0038 * sens));
    });

    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== this.dragPointerId) return;
      this.isDragging = false;
      this.dragPointerId = null;
    };

    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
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

      // Classic Chibi Vinyl penguin waddle animation
      this.waddlePhase += dt * 11.5;
      const sway = Math.sin(this.waddlePhase);
      const stepBounce = Math.abs(sway);
      this.rig.bodyPivot.rotation.z = sway * 0.15;
      this.rig.bodyPivot.position.y = stepBounce * 0.068;
      this.rig.bodyPivot.scale.set(
        1 - stepBounce * 0.025,
        1 + stepBounce * 0.045,
        1 - stepBounce * 0.025
      );
      this.rig.head.rotation.z = -sway * 0.06;
      this.rig.leftWing.rotation.z = 0.38 + sway * 0.14;
      this.rig.rightWing.rotation.z = -0.38 + sway * 0.14;
      this.rig.leftFoot.position.y = this.rig.baseFootY + Math.max(0, sway) * 0.065;
      this.rig.rightFoot.position.y = this.rig.baseFootY + Math.max(0, -sway) * 0.065;

      // Trigger subtle footstep audio on each half-cycle
      const stepHalf = Math.floor(this.waddlePhase / Math.PI);
      if (stepHalf !== this.lastStepHalf) {
        this.lastStepHalf = stepHalf;
        this.onFootstep?.();
      }
    } else {
      // Gentle chibi vinyl idle breathing & settle
      const breath = Math.sin(elapsed * 2.4);
      this.rig.bodyPivot.rotation.z *= Math.max(0, 1 - dt * 10);
      this.rig.bodyPivot.position.y = breath * 0.015;
      this.rig.bodyPivot.scale.set(
        1 - breath * 0.008,
        1 + breath * 0.016,
        1 - breath * 0.008
      );
      this.rig.head.rotation.z *= Math.max(0, 1 - dt * 10);
      this.rig.leftWing.rotation.z = 0.28;
      this.rig.rightWing.rotation.z = -0.28;
      this.rig.leftFoot.position.y = this.rig.baseFootY;
      this.rig.rightFoot.position.y = this.rig.baseFootY;
    }

    this.rig.updateBlink(elapsed);

    this.root.position.copy(this.position);
    this.rig.group.rotation.y = this.facingAngle;
    if (this.labelSprite) {
      this.labelSprite.position.y = 1.84 + this.rig.bodyPivot.position.y * 0.55;
    }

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
