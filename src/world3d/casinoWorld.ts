import * as THREE from 'three';
import { SoundEngine } from '../audio/soundEngine';
import { buildIcebergLounge } from './loungeEnvironment';
import { PlayerController } from './playerController';
import { LoungeSceneData, WorldMode } from './types';

export interface CasinoWorldCallbacks {
  onModeChange: (mode: WorldMode) => void;
  onProximityChange: (nearPokerTable: boolean) => void;
}

export class CasinoWorld {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly lounge: LoungeSceneData;
  private readonly player: PlayerController;
  private readonly sound: SoundEngine;
  private readonly callbacks: CasinoWorldCallbacks;

  private mode: WorldMode = 'explore';
  private isNearPoker = false;
  private animFrameId = 0;
  private clock = new THREE.Clock();

  // Smooth camera transition state
  private transitionProgress = 0;
  private transitionDuration = 0.85;
  private camStartPos = new THREE.Vector3();
  private camStartLook = new THREE.Vector3();
  private camTargetPos = new THREE.Vector3();
  private camTargetLook = new THREE.Vector3();
  private currentLook = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    sound: SoundEngine,
    callbacks: CasinoWorldCallbacks
  ) {
    this.container = container;
    this.sound = sound;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040d17);
    this.scene.fog = new THREE.FogExp2(0x05111d, 0.024);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.1, 90);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.className = 'casino-canvas';
    this.container.appendChild(this.renderer.domElement);

    this.lounge = buildIcebergLounge(this.scene);

    this.player = new PlayerController(this.scene, this.renderer.domElement, {
      onFootstep: () => {
        if (this.mode === 'explore') {
          this.sound.playFootstep();
        }
      },
      onInteract: () => {
        if (this.mode === 'explore' && this.isNearPoker) {
          this.sitAtPokerTable();
        }
      },
    });

    this.player.syncCameraInstant(this.camera);
    this.currentLook.copy(this.player.getDesiredCameraState().lookAt);

    window.addEventListener('resize', this.handleResize);
    this.animate();
  }

  public getMode(): WorldMode {
    return this.mode;
  }

  public setTouchMove(x: number, y: number): void {
    this.player.setTouchMove(x, y);
  }

  public sitAtPokerTable(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.mode = 'transition_to_poker';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.isNearPoker = false;
    this.callbacks.onProximityChange(false);

    this.transitionProgress = 0;
    this.transitionDuration = 0.85;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(this.lounge.pokerCameraPos);
    this.camTargetLook.copy(this.lounge.pokerCameraLookAt);

    // Hide player mesh right as we zoom into first-person table view so it never obstructs the cards
    this.player.setVisible(false);
    this.lounge.beaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public standUpFromPokerTable(): void {
    if (this.mode !== 'poker' && this.mode !== 'transition_to_poker') return;
    this.sound.playFootstep();

    this.mode = 'transition_to_explore';
    this.player.placeStandingAt(new THREE.Vector3(0, 0, 4.35), Math.PI);
    this.player.cameraYaw = 0;
    this.player.cameraPitch = 0.34;
    this.player.setVisible(true);
    this.lounge.beaconRing.visible = true;

    const desired = this.player.getDesiredCameraState();
    this.transitionProgress = 0;
    this.transitionDuration = 0.72;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(desired.pos);
    this.camTargetLook.copy(desired.lookAt);

    this.callbacks.onModeChange(this.mode);
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private easeInOutCubic(t: number): number {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  private animate = (): void => {
    this.animFrameId = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // Update all ambient lounge animations (aurora, snow, bartender, seated bots, strolling guests)
    for (const entity of this.lounge.animatedEntities) {
      entity.update(elapsed, dt);
    }

    if (this.mode === 'explore') {
      this.player.update(
        dt,
        elapsed,
        this.camera,
        this.lounge.colliders,
        this.lounge.arenaRadius
      );
      this.currentLook.copy(this.player.getDesiredCameraState().lookAt);

      // Check proximity to the VIP Poker Table
      const dist = this.player.position.distanceTo(this.lounge.pokerTableCenter);
      const near = dist <= this.lounge.pokerInteractRadius;
      if (near !== this.isNearPoker) {
        this.isNearPoker = near;
        this.player.setNearInteractable(near);
        this.callbacks.onProximityChange(near);
      }
    } else if (this.mode === 'transition_to_poker' || this.mode === 'transition_to_explore') {
      this.transitionProgress = Math.min(1, this.transitionProgress + dt / this.transitionDuration);
      const eased = this.easeInOutCubic(this.transitionProgress);

      this.camera.position.lerpVectors(this.camStartPos, this.camTargetPos, eased);
      this.currentLook.lerpVectors(this.camStartLook, this.camTargetLook, eased);
      this.camera.lookAt(this.currentLook);

      if (this.transitionProgress >= 1) {
        if (this.mode === 'transition_to_poker') {
          this.mode = 'poker';
        } else {
          this.mode = 'explore';
          this.player.syncCameraInstant(this.camera);
        }
        this.callbacks.onModeChange(this.mode);
      }
    } else if (this.mode === 'poker') {
      // Subtle living camera breath while seated at the poker table
      this.camera.position.set(
        this.lounge.pokerCameraPos.x + Math.sin(elapsed * 0.45) * 0.06,
        this.lounge.pokerCameraPos.y + Math.sin(elapsed * 0.7) * 0.025,
        this.lounge.pokerCameraPos.z
      );
      this.camera.lookAt(this.lounge.pokerCameraLookAt);
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
