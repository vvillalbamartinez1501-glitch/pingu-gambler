import * as THREE from 'three';
import { SoundEngine } from '../audio/soundEngine';
import { GameEvent, GameState } from '../poker/types';
import { buildIcebergLounge } from './loungeEnvironment';
import { PlayerController } from './playerController';
import { SeatScreenAnchor } from './pokerTable3D';
import { LoungeSceneData, WorldMode } from './types';

export interface CasinoWorldCallbacks {
  onModeChange: (mode: WorldMode) => void;
  onProximityChange: (nearPokerTable: boolean) => void;
  onSeatAnchorsUpdate?: (anchors: SeatScreenAnchor[]) => void;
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

  // First-person mouse parallax state (normalized -1..1)
  private mouseNormX = 0;
  private mouseNormY = 0;
  private smoothParallaxX = 0;
  private smoothParallaxY = 0;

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
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 90);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.domElement.className = 'casino-canvas';
    this.container.appendChild(this.renderer.domElement);

    // Build lounge with 3D PokerTable synced directly to Web Audio SFX
    this.lounge = buildIcebergLounge(this.scene, {
      onCardSlide: () => this.sound.playCardDeal(),
      onChipLand: () => this.sound.playChipBet(),
      onCheck: () => this.sound.playCheck(),
      onFold: () => this.sound.playFold(),
      onShowdown: () => this.sound.playShowdown(),
      onWin: () => this.sound.playWin(),
    });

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
    window.addEventListener('pointermove', this.handlePointerParallax);
    this.animate();
  }

  public getMode(): WorldMode {
    return this.mode;
  }

  public setTouchMove(x: number, y: number): void {
    this.player.setTouchMove(x, y);
  }

  public syncPokerState(state: GameState, event?: GameEvent): void {
    this.lounge.pokerTable.syncState(state, event, this.mode === 'poker');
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

    // Hide our 3D body so we sit cleanly in first-person eye view
    this.player.setVisible(false);
    this.lounge.beaconRing.visible = false;
    this.lounge.pokerTable.setPlayerSeated(true);

    this.callbacks.onModeChange(this.mode);
  }

  public standUpFromPokerTable(): void {
    if (this.mode !== 'poker' && this.mode !== 'transition_to_poker') return;
    this.sound.playFootstep();

    this.mode = 'transition_to_explore';
    this.lounge.pokerTable.setPlayerSeated(false);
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

  private handlePointerParallax = (e: PointerEvent): void => {
    if (this.mode !== 'poker') return;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    this.mouseNormX = (e.clientX / w - 0.5) * 2; // -1..1
    this.mouseNormY = (e.clientY / h - 0.5) * 2; // -1..1
  };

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
      // Smooth first-person mouse parallax + subtle natural breathing
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      this.camera.position.set(
        this.lounge.pokerCameraPos.x + this.smoothParallaxX * 0.12 + Math.sin(elapsed * 0.55) * 0.015,
        this.lounge.pokerCameraPos.y - this.smoothParallaxY * 0.06 + Math.sin(elapsed * 0.8) * 0.012,
        this.lounge.pokerCameraPos.z
      );

      this.currentLook.set(
        this.lounge.pokerCameraLookAt.x + this.smoothParallaxX * 0.55,
        this.lounge.pokerCameraLookAt.y - this.smoothParallaxY * 0.22,
        this.lounge.pokerCameraLookAt.z
      );
      this.camera.lookAt(this.currentLook);

      // Update projected 2D screen positions for diegetic rival nameplates
      if (this.callbacks.onSeatAnchorsUpdate) {
        const anchors = this.lounge.pokerTable.getProjectedSeatAnchors(
          this.camera,
          this.container.clientWidth || window.innerWidth,
          this.container.clientHeight || window.innerHeight
        );
        this.callbacks.onSeatAnchorsUpdate(anchors);
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerParallax);
    this.renderer.dispose();
  }
}
