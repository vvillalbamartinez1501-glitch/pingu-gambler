import * as THREE from 'three';
import { SoundEngine } from '../audio/soundEngine';
import { BlackjackEvent, BlackjackState } from '../blackjack/blackjackEngine';
import {
  PlinkoBall,
  PlinkoLandingResult,
  PlinkoPeg,
  PlinkoPegHitEvent,
} from '../plinko/plinkoEngine';
import { GameEvent, GameState } from '../poker/types';
import { PlacedBet, RouletteBetSpot, RouletteSpinResult } from '../roulette/rouletteEngine';
import { SpinOutcome } from '../slots/slotsEngine';
import { buildIcebergLounge } from './loungeEnvironment';
import { PlayerController } from './playerController';
import { SeatScreenAnchor } from './pokerTable3D';
import { RouletteCameraFocus, RouletteHitInfo } from './rouletteTable3D';
import { InteractZone, LoungeSceneData, WorldMode } from './types';

export interface CasinoWorldCallbacks {
  onModeChange: (mode: WorldMode) => void;
  onProximityChange: (zone: InteractZone) => void;
  onSeatAnchorsUpdate?: (anchors: SeatScreenAnchor[]) => void;
  onSlotLeverPull?: () => void;
  onRouletteSpotClick?: (spot: RouletteBetSpot, button: 'left' | 'right') => void;
  onRouletteSpotHover?: (spot: RouletteBetSpot | null) => void;
  onPlinkoDropClick?: (dropXNorm: number) => void;
  onPlinkoFrame?: (dt: number) => void;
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
  private activeZone: InteractZone = null;
  private returnFromZone: InteractZone = 'poker';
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

  // Raycaster for interactive 3D slot lever & roulette felt
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly shakeVec = new THREE.Vector3();
  private leverDragStartY: number | null = null;
  private rouletteFocus: RouletteCameraFocus = 'table';
  private rouletteCamPos = new THREE.Vector3();
  private rouletteCamLook = new THREE.Vector3();
  private lastHoveredSpotId: string | null = null;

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

    // Build lounge with both PokerTable3D and Glacial Slots 3D synced to Web Audio
    this.lounge = buildIcebergLounge(
      this.scene,
      {
        onCardSlide: () => this.sound.playCardDeal(),
        onChipLand: () => this.sound.playChipBet(),
        onCheck: () => this.sound.playCheck(),
        onFold: () => this.sound.playFold(),
        onShowdown: () => this.sound.playShowdown(),
        onWin: () => this.sound.playWin(),
      },
      {
        onLeverPull: () => this.sound.playLeverPull(),
        onReelTick: () => this.sound.playReelTick(),
        onReelStop: (idx) => this.sound.playReelStop(idx),
        onWin: (tier) => this.sound.playSlotWin(tier),
        onCoinClatter: (count) => this.sound.playCoinClatter(count),
      },
      {
        onCardSlide: () => this.sound.playCardDeal(),
        onChipLand: () => this.sound.playChipBet(),
        onWin: () => this.sound.playWin(),
        onLose: () => this.sound.playFold(),
      },
      {
        onBallTick: (intensity) => this.sound.playBallTick(intensity),
        onWin: () => this.sound.playWin(),
        onLose: () => this.sound.playFold(),
      },
      {
        onPegHit: (row, totalRows) => this.sound.playPlinkoPeg(row, totalRows),
        onWin: (tier) => this.sound.playSlotWin(tier),
        onLose: () => this.sound.playFold(),
      }
    );

    this.player = new PlayerController(this.scene, this.renderer.domElement, {
      onFootstep: () => {
        if (this.mode === 'explore') {
          this.sound.playFootstep();
        }
      },
      onInteract: () => {
        if (this.mode !== 'explore') return;
        this.interactWithActiveZone();
      },
    });

    this.player.syncCameraInstant(this.camera);
    this.currentLook.copy(this.player.getDesiredCameraState().lookAt);

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.renderer.domElement.addEventListener('contextmenu', this.handleCanvasContextMenu);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.animate();
  }

  public getMode(): WorldMode {
    return this.mode;
  }

  public getActiveZone(): InteractZone {
    return this.activeZone;
  }

  public setTouchMove(x: number, y: number): void {
    this.player.setTouchMove(x, y);
  }

  public syncPokerState(state: GameState, event?: GameEvent): void {
    this.lounge.pokerTable.syncState(state, event, this.mode === 'poker');
  }

  public syncBlackjackState(
    state: BlackjackState,
    humanChips: number,
    event?: BlackjackEvent
  ): void {
    this.lounge.blackjackTable.syncState(state, humanChips, event, this.mode === 'blackjack');
  }

  public syncRouletteBets(bets: PlacedBet[]): void {
    this.lounge.rouletteTable.syncBets(bets);
  }

  public rebuildPlinkoBoard(
    pegs: PlinkoPeg[],
    multipliers: number[],
    pegRadiusNorm: number,
    ballRadiusNorm: number
  ): void {
    this.lounge.plinkoBoard.rebuildLayout(pegs, multipliers, pegRadiusNorm, ballRadiusNorm);
  }

  public syncPlinkoStep(
    activeBalls: PlinkoBall[],
    pegHits: PlinkoPegHitEvent[],
    landings: PlinkoLandingResult[]
  ): void {
    this.lounge.plinkoBoard.syncBallsAndEvents(
      activeBalls,
      pegHits,
      landings,
      this.mode === 'plinko'
    );
  }

  public triggerRouletteSpin(
    result: RouletteSpinResult,
    onComplete: (res: RouletteSpinResult) => void
  ): void {
    this.lounge.rouletteTable.startWheelSpin(result, onComplete);
  }

  public toggleRouletteCameraFocus(): RouletteCameraFocus {
    this.rouletteFocus = this.rouletteFocus === 'table' ? 'wheel' : 'table';
    return this.rouletteFocus;
  }

  public setRouletteCameraFocus(focus: RouletteCameraFocus): void {
    this.rouletteFocus = focus;
  }

  public getRouletteCameraFocus(): RouletteCameraFocus {
    return this.rouletteFocus;
  }

  public triggerSlotSpinAnimation(
    outcome: SpinOutcome,
    onFinished: (outcome: SpinOutcome) => void
  ): void {
    this.lounge.slotMachine.startSpinAnimation(outcome, onFinished);
  }

  public interactWithActiveZone(): void {
    if (this.mode !== 'explore') return;
    if (this.activeZone === 'poker') {
      this.sitAtPokerTable();
    } else if (this.activeZone === 'slots') {
      this.focusSlotMachine();
    } else if (this.activeZone === 'blackjack') {
      this.sitAtBlackjackTable();
    } else if (this.activeZone === 'roulette') {
      this.sitAtRouletteTable();
    } else if (this.activeZone === 'plinko') {
      this.focusPlinkoBoard();
    }
  }

  public sitAtPokerTable(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'poker';
    this.mode = 'transition_to_poker';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    this.transitionProgress = 0;
    this.transitionDuration = 0.85;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(this.lounge.pokerCameraPos);
    this.camTargetLook.copy(this.lounge.pokerCameraLookAt);

    this.player.setVisible(false);
    this.lounge.beaconRing.visible = false;
    this.lounge.pokerTable.setPlayerSeated(true);

    this.callbacks.onModeChange(this.mode);
  }

  public focusSlotMachine(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'slots';
    this.mode = 'transition_to_slots';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    this.transitionProgress = 0;
    this.transitionDuration = 0.8;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(this.lounge.slotsCameraPos);
    this.camTargetLook.copy(this.lounge.slotsCameraLookAt);

    this.player.setVisible(false);
    this.lounge.slotsBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public sitAtBlackjackTable(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'blackjack';
    this.mode = 'transition_to_blackjack';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.blackjackTable.getFirstPersonCameraWorld();
    this.transitionProgress = 0;
    this.transitionDuration = 0.85;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.blackjackBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public sitAtRouletteTable(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'roulette';
    this.rouletteFocus = 'table';
    this.mode = 'transition_to_roulette';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.rouletteTable.getCameraWorld('table');
    this.rouletteCamPos.copy(cam.pos);
    this.rouletteCamLook.copy(cam.lookAt);

    this.transitionProgress = 0;
    this.transitionDuration = 0.85;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.rouletteBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public focusPlinkoBoard(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'plinko';
    this.mode = 'transition_to_plinko';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.plinkoBoard.getCameraWorld();
    this.transitionProgress = 0;
    this.transitionDuration = 0.85;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.plinkoBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public standUpToExplore(): void {
    if (
      this.mode !== 'poker' &&
      this.mode !== 'transition_to_poker' &&
      this.mode !== 'slots' &&
      this.mode !== 'transition_to_slots' &&
      this.mode !== 'blackjack' &&
      this.mode !== 'transition_to_blackjack' &&
      this.mode !== 'roulette' &&
      this.mode !== 'transition_to_roulette' &&
      this.mode !== 'plinko' &&
      this.mode !== 'transition_to_plinko'
    ) {
      return;
    }
    this.sound.playFootstep();

    this.mode = 'transition_to_explore';
    this.lounge.pokerTable.setPlayerSeated(false);
    this.lounge.rouletteTable.setHoverInfo(null);
    this.renderer.domElement.style.cursor = '';

    if (this.returnFromZone === 'slots') {
      this.player.placeStandingAt(this.lounge.slotsStandPos, Math.PI / 2);
      this.player.cameraYaw = -Math.PI / 2;
      this.player.cameraPitch = 0.32;
      this.lounge.slotsBeaconRing.visible = true;
    } else if (this.returnFromZone === 'blackjack') {
      const stand = this.lounge.blackjackTable.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.facingYaw);
      this.player.cameraYaw = stand.cameraYaw;
      this.player.cameraPitch = 0.34;
      this.lounge.blackjackBeaconRing.visible = true;
    } else if (this.returnFromZone === 'roulette') {
      const stand = this.lounge.rouletteTable.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.facingYaw);
      this.player.cameraYaw = stand.cameraYaw;
      this.player.cameraPitch = 0.34;
      this.lounge.rouletteBeaconRing.visible = true;
    } else if (this.returnFromZone === 'plinko') {
      const stand = this.lounge.plinkoBoard.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.facingYaw);
      this.player.cameraYaw = stand.cameraYaw;
      this.player.cameraPitch = 0.32;
      this.lounge.plinkoBeaconRing.visible = true;
    } else {
      this.player.placeStandingAt(new THREE.Vector3(0, 0, 4.35), Math.PI);
      this.player.cameraYaw = 0;
      this.player.cameraPitch = 0.34;
      this.lounge.beaconRing.visible = true;
    }

    this.player.setVisible(true);

    const desired = this.player.getDesiredCameraState();
    this.transitionProgress = 0;
    this.transitionDuration = 0.72;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(desired.pos);
    this.camTargetLook.copy(desired.lookAt);

    this.callbacks.onModeChange(this.mode);
  }

  private raycastLever(clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.lounge.slotMachine.leverHitTargets, false);
    return hits.length > 0;
  }

  private raycastRouletteSpot(clientX: number, clientY: number): RouletteHitInfo | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.lounge.rouletteTable.betHitMeshes, false);
    if (hits.length === 0) return null;
    // Pick highest yOffset seam/corner if multiple overlap
    return (hits[0].object.userData.hitInfo as RouletteHitInfo) ?? null;
  }

  private handleCanvasContextMenu = (e: MouseEvent): void => {
    if (this.mode === 'roulette') {
      e.preventDefault();
    }
  };

  private raycastPlinkoDropX(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.lounge.plinkoBoard.dropHitMesh, false);
    if (hits.length === 0) return null;
    return this.lounge.plinkoBoard.worldPointToDropNormX(hits[0].point);
  }

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    if (this.mode === 'slots' && e.button === 0) {
      if (this.raycastLever(e.clientX, e.clientY)) {
        this.leverDragStartY = e.clientY;
      }
      return;
    }

    if (this.mode === 'roulette' && (e.button === 0 || e.button === 2)) {
      const hit = this.raycastRouletteSpot(e.clientX, e.clientY);
      if (hit) {
        this.callbacks.onRouletteSpotClick?.(hit.spot, e.button === 2 ? 'right' : 'left');
      }
      return;
    }

    if (this.mode === 'plinko' && e.button === 0) {
      const dropX = this.raycastPlinkoDropX(e.clientX, e.clientY);
      if (dropX !== null) {
        this.callbacks.onPlinkoDropClick?.(dropX);
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    this.mouseNormX = (e.clientX / w - 0.5) * 2;
    this.mouseNormY = (e.clientY / h - 0.5) * 2;

    if (this.mode === 'slots') {
      if (this.leverDragStartY !== null) {
        if (e.clientY - this.leverDragStartY > 24) {
          this.leverDragStartY = null;
          this.callbacks.onSlotLeverPull?.();
        }
        return;
      }
      const hoveringLever = this.raycastLever(e.clientX, e.clientY);
      this.renderer.domElement.style.cursor = hoveringLever ? 'pointer' : 'default';
    } else if (this.mode === 'roulette') {
      const hit = this.raycastRouletteSpot(e.clientX, e.clientY);
      this.lounge.rouletteTable.setHoverInfo(hit);
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'default';
      const nextId = hit ? hit.spot.id : null;
      if (nextId !== this.lastHoveredSpotId) {
        this.lastHoveredSpotId = nextId;
        this.callbacks.onRouletteSpotHover?.(hit ? hit.spot : null);
      }
    } else if (this.mode === 'plinko') {
      const dropX = this.raycastPlinkoDropX(e.clientX, e.clientY);
      if (dropX !== null) {
        this.lounge.plinkoBoard.setDropIndicatorX(dropX);
        this.renderer.domElement.style.cursor = 'pointer';
      } else {
        this.renderer.domElement.style.cursor = 'default';
      }
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.mode === 'slots' && this.leverDragStartY !== null) {
      const dragged = Math.abs(e.clientY - this.leverDragStartY);
      this.leverDragStartY = null;
      // Direct click on the 3D lever triggers a pull too!
      if (dragged <= 24) {
        this.callbacks.onSlotLeverPull?.();
      }
    }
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

    // Step Plinko physics smoothly at 60 FPS whenever active
    this.callbacks.onPlinkoFrame?.(dt);

    if (this.mode === 'explore') {
      this.player.update(
        dt,
        elapsed,
        this.camera,
        this.lounge.colliders,
        this.lounge.arenaRadius
      );
      this.currentLook.copy(this.player.getDesiredCameraState().lookAt);

      const distPoker = this.player.position.distanceTo(this.lounge.pokerTableCenter);
      const distSlots = this.player.position.distanceTo(this.lounge.slotsCenter);
      const distBj = this.player.position.distanceTo(this.lounge.blackjackCenter);
      const distRl = this.player.position.distanceTo(this.lounge.rouletteCenter);
      const distPl = this.player.position.distanceTo(this.lounge.plinkoCenter);
      let nextZone: InteractZone = null;
      if (distSlots <= this.lounge.slotsInteractRadius) {
        nextZone = 'slots';
      } else if (distBj <= this.lounge.blackjackInteractRadius) {
        nextZone = 'blackjack';
      } else if (distRl <= this.lounge.rouletteInteractRadius) {
        nextZone = 'roulette';
      } else if (distPl <= this.lounge.plinkoInteractRadius) {
        nextZone = 'plinko';
      } else if (distPoker <= this.lounge.pokerInteractRadius) {
        nextZone = 'poker';
      }

      if (nextZone !== this.activeZone) {
        this.activeZone = nextZone;
        this.player.setNearInteractable(nextZone !== null);
        this.callbacks.onProximityChange(nextZone);
      }
    } else if (
      this.mode === 'transition_to_poker' ||
      this.mode === 'transition_to_slots' ||
      this.mode === 'transition_to_blackjack' ||
      this.mode === 'transition_to_roulette' ||
      this.mode === 'transition_to_plinko' ||
      this.mode === 'transition_to_explore'
    ) {
      this.transitionProgress = Math.min(1, this.transitionProgress + dt / this.transitionDuration);
      const eased = this.easeInOutCubic(this.transitionProgress);

      this.camera.position.lerpVectors(this.camStartPos, this.camTargetPos, eased);
      this.currentLook.lerpVectors(this.camStartLook, this.camTargetLook, eased);
      this.camera.lookAt(this.currentLook);

      if (this.transitionProgress >= 1) {
        if (this.mode === 'transition_to_poker') {
          this.mode = 'poker';
        } else if (this.mode === 'transition_to_slots') {
          this.mode = 'slots';
        } else if (this.mode === 'transition_to_blackjack') {
          this.mode = 'blackjack';
        } else if (this.mode === 'transition_to_roulette') {
          this.mode = 'roulette';
        } else if (this.mode === 'transition_to_plinko') {
          this.mode = 'plinko';
        } else {
          this.mode = 'explore';
          this.player.syncCameraInstant(this.camera);
        }
        this.callbacks.onModeChange(this.mode);
      }
    } else if (this.mode === 'poker') {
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

      if (this.callbacks.onSeatAnchorsUpdate) {
        const anchors = this.lounge.pokerTable.getProjectedSeatAnchors(
          this.camera,
          this.container.clientWidth || window.innerWidth,
          this.container.clientHeight || window.innerHeight
        );
        this.callbacks.onSeatAnchorsUpdate(anchors);
      }
    } else if (this.mode === 'slots') {
      // Full-screen Glacial Slots focus with subtle camera shake on Big Win / Jackpot
      this.lounge.slotMachine.getCameraShakeOffset(this.shakeVec);
      this.camera.position.set(
        this.lounge.slotsCameraPos.x,
        this.lounge.slotsCameraPos.y + Math.sin(elapsed * 0.9) * 0.006 + this.shakeVec.y,
        this.lounge.slotsCameraPos.z + this.shakeVec.x
      );
      this.currentLook.set(
        this.lounge.slotsCameraLookAt.x,
        this.lounge.slotsCameraLookAt.y + this.shakeVec.y * 0.6,
        this.lounge.slotsCameraLookAt.z + this.shakeVec.x * 0.6
      );
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'blackjack') {
      // First-person Blackjack camera with smooth local-right mouse parallax
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const base = this.lounge.blackjackTable.getFirstPersonCameraWorld();
      const rotY = this.lounge.blackjackTable.group.rotation.y;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);

      this.camera.position.set(
        base.pos.x + rightX * this.smoothParallaxX * 0.1,
        base.pos.y - this.smoothParallaxY * 0.05 + Math.sin(elapsed * 0.8) * 0.01,
        base.pos.z + rightZ * this.smoothParallaxX * 0.1
      );
      this.currentLook.set(
        base.lookAt.x + rightX * this.smoothParallaxX * 0.48,
        base.lookAt.y - this.smoothParallaxY * 0.2,
        base.lookAt.z + rightZ * this.smoothParallaxX * 0.48
      );
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'roulette') {
      // Smoothly lerp between 'table' overview and 'wheel' close-up with gentle mouse parallax
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const target = this.lounge.rouletteTable.getCameraWorld(this.rouletteFocus);
      const camAlpha = 1 - Math.exp(-dt * 5.5);
      this.rouletteCamPos.lerp(target.pos, camAlpha);
      this.rouletteCamLook.lerp(target.lookAt, camAlpha);

      const rotY = this.lounge.rouletteTable.group.rotation.y;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);

      this.camera.position.set(
        this.rouletteCamPos.x + rightX * this.smoothParallaxX * 0.08,
        this.rouletteCamPos.y - this.smoothParallaxY * 0.04,
        this.rouletteCamPos.z + rightZ * this.smoothParallaxX * 0.08
      );
      this.currentLook.set(
        this.rouletteCamLook.x + rightX * this.smoothParallaxX * 0.2,
        this.rouletteCamLook.y - this.smoothParallaxY * 0.08,
        this.rouletteCamLook.z + rightZ * this.smoothParallaxX * 0.2
      );
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'plinko') {
      // Front slightly inclined view of Glacial Plinko board with subtle mouse parallax
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const base = this.lounge.plinkoBoard.getCameraWorld();
      this.camera.position.set(
        base.pos.x + this.smoothParallaxX * 0.14,
        base.pos.y - this.smoothParallaxY * 0.08 + Math.sin(elapsed * 0.75) * 0.01,
        base.pos.z
      );
      this.currentLook.set(
        base.lookAt.x + this.smoothParallaxX * 0.22,
        base.lookAt.y - this.smoothParallaxY * 0.1,
        base.lookAt.z
      );
      this.camera.lookAt(this.currentLook);
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.dispose();
  }
}
