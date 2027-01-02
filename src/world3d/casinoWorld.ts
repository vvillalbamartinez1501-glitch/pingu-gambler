import * as THREE from 'three';
import { SoundEngine } from '../audio/soundEngine';
import { BlackjackEvent, BlackjackState } from '../blackjack/blackjackEngine';
import { BoxesState } from '../boxes/boxesEngine';
import { DiceMetrics, DiceRollResult } from '../dice/diceEngine';
import { DolphinCrashState } from '../dolphin/dolphinCrashEngine';
import { FishRunRisk, PredatorSpecies } from '../fishrun/fishRunEngine';
import { MinesEngineState } from '../mines/minesEngine';
import {
  PlinkoBall,
  PlinkoLandingResult,
  PlinkoPeg,
  PlinkoPegHitEvent,
} from '../plinko/plinkoEngine';
import { PolarTowerEngineState } from '../polartower/polarTowerEngine';
import type { SharedPokerViewState } from '../multiplayer/sharedTableManager';
import type { SharedBlackjackSnapshot } from '../multiplayer/sharedTableSession';
import { GameEvent, GameState } from '../poker/types';
import { PrecisionMode, ShotResult } from '../precision/precisionTargetEngine';
import { PlacedBet, RouletteBetSpot, RouletteNpcSeat, RouletteSpinResult } from '../roulette/rouletteEngine';
import { ScratchTicket, ScratchTierId, ScratchWinTier } from '../scratch/scratchEngine';
import { SpinOutcome } from '../slots/slotsEngine';
import { buildIcebergLounge } from './loungeEnvironment';
import { Boxes3DSyncEvent } from './boxesTable3D';
import { PolarTower3DEvent } from './polarTower3D';
import type { ChibiPenguinPreset } from './penguinChibiBuilder';
import { disposeChibiPenguinResources } from './penguinChibiBuilder';
import {
  EffectiveTier,
  PerformanceManager,
  QualityPreset,
} from './perfManager';
import { PlayerController } from './playerController';
import { SeatScreenAnchor } from './pokerTable3D';
import { RouletteCameraFocus, RouletteHitInfo } from './rouletteTable3D';
import { PlayerActivity, PlayerAnimState, worldModeToActivity } from '../multiplayer/presence';
import { RemotePlayersManager } from './remotePlayersManager';
import { GameId, InteractZone, LoungeSceneData, WorldChairTarget, WorldMode } from './types';

export interface CasinoWorldCallbacks {
  onModeChange: (mode: WorldMode) => void;
  onProximityChange: (zone: InteractZone) => void;
  onNearbyChairChange?: (chair: WorldChairTarget | null) => void;
  onChairAction?: (chair: WorldChairTarget) => void;
  resolveChairState?: (game: GameId, seatIndex: number) => { npcName: string; occupied: boolean } | null;
  onSeatAnchorsUpdate?: (anchors: SeatScreenAnchor[]) => void;
  onSlotLeverPull?: () => void;
  onRouletteSpotClick?: (spot: RouletteBetSpot, button: 'left' | 'right') => void;
  onRouletteSpotHover?: (spot: RouletteBetSpot | null) => void;
  onPlinkoDropClick?: (dropXNorm: number) => void;
  onPlinkoFrame?: (dt: number) => void;
  onDolphinFrame?: (dt: number) => void;
  onScratchProgress?: (progress: number) => void;
  onMinesTileClick?: (tileIndex: number) => void;
  onBoxesBoxClick?: (boxIndex: number) => void;
  onPolarTowerTileClick?: (floor: number, col: number) => void;
  onQualityChange?: (preset: QualityPreset, tier: EffectiveTier) => void;
  onFrame?: (dt: number, elapsed: number) => void;
  initialPlayerProfile?: { name: string; preset: ChibiPenguinPreset };
}

export class CasinoWorld {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly lounge: LoungeSceneData;
  private readonly player: PlayerController;
  private readonly remotePlayers: RemotePlayersManager;
  private readonly sound: SoundEngine;
  private readonly callbacks: CasinoWorldCallbacks;
  private readonly perf: PerformanceManager;

  private mode: WorldMode = 'explore';
  private activeZone: InteractZone = null;
  private nearbyChair: WorldChairTarget | null = null;
  private lastNearbyChairKey = '';
  private readonly chairHighlightRing: THREE.Mesh;
  private returnFromZone: InteractZone = 'poker';
  private animFrameId = 0;
  private isTabHidden = false;
  private clock = new THREE.Clock();
  private viewportWidth = 1;
  private viewportHeight = 1;
  private canvasRect: DOMRect;
  private lastVisibilityMode: WorldMode | null = null;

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
  private leverPointerId: number | null = null;
  private rouletteFocus: RouletteCameraFocus = 'table';
  private rouletteCamPos = new THREE.Vector3();
  private rouletteCamLook = new THREE.Vector3();
  private golfDartsMode: PrecisionMode = 'golf';
  private golfDartsCamPos = new THREE.Vector3();
  private golfDartsCamLook = new THREE.Vector3();
  private lastHoveredSpotId: string | null = null;
  private scratchPointerId: number | null = null;
  private scratchDragging = false;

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

    this.viewportWidth = container.clientWidth || window.innerWidth;
    this.viewportHeight = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, this.viewportWidth / this.viewportHeight, 0.1, 75);
    this.updateResponsiveFov();

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      stencil: false,
      precision: 'mediump',
      powerPreference: 'default',
    });
    this.renderer.setSize(this.viewportWidth, this.viewportHeight);
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.domElement.className = 'casino-canvas';
    this.container.appendChild(this.renderer.domElement);
    this.canvasRect = this.renderer.domElement.getBoundingClientRect();

    // Build lounge with all 5 3D stations synced to Web Audio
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
      },
      {
        onScratchGrain: (intensity) => this.sound.playScratchGrain(intensity),
      },
      {
        onSwimStep: (step, totalSteps) => this.sound.playFishSwim(step, totalSteps),
        onPredatorChomp: () => this.sound.playFishPredatorChomp(),
        onCashOut: (mult) => this.sound.playFishCashOut(mult),
      },
      {
        onRollLaunch: () => this.sound.playDiceLaunch(),
        onDieBounce: (intensity) => this.sound.playDiceBounce(intensity),
        onRollTick: () => this.sound.playDiceSliderTick(),
        onWin: (tier) => this.sound.playDiceResult(true, tier),
        onLose: () => this.sound.playDiceResult(false),
      },
      {},
      {
        onGolfPutt: (power) => this.sound.playGolfPutt(power),
        onGolfCupDrop: () => this.sound.playGolfCupDrop(),
        onDartThrow: () => this.sound.playDartThrow(),
        onDartImpact: (isHit) => this.sound.playDartImpact(isHit),
        onResultChord: (mult) => this.sound.playPrecisionResult(mult),
      },
      {
        onBoxLevitate: () => this.sound.playBoxLevitate(),
        onBoxOpen: () => this.sound.playBoxOpen(),
        onPrizeReveal: (count, isCleared) => this.sound.playBoxPrizeDing(count, isCleared),
        onTrapBust: () => this.sound.playBoxTrapBust(),
        onCashOut: (mult) => this.sound.playBoxCashOut(mult),
      },
      {
        onPulse: (mult) => this.sound.playDolphinPulse(mult),
        onCashOut: (mult) => this.sound.playDolphinCashOut(mult),
        onCrash: () => this.sound.playDolphinCrash(),
      }
    );

    // Disable shadow casting/receiving across the entire scene for minimum GPU overhead
    this.scene.traverse((obj) => {
      obj.castShadow = false;
      obj.receiveShadow = false;
    });

    // Adaptive performance manager (ultra-lightweight DPR scaling, zero shadows/blur)
    this.perf = new PerformanceManager((_settings, tier) => {
      if (this.perf && this.renderer && this.lounge) {
        this.perf.applyToRenderer(this.renderer, this.lounge.tableSpot);
        this.callbacks.onQualityChange?.(this.perf.getPreset(), tier);
      }
    });
    this.perf.applyToRenderer(this.renderer, this.lounge.tableSpot);
    this.callbacks.onQualityChange?.(this.perf.getPreset(), this.perf.getEffectiveTier());

    this.player = new PlayerController(this.scene, this.renderer.domElement, {
      initialPreset: this.callbacks.initialPlayerProfile?.preset,
      initialName: this.callbacks.initialPlayerProfile?.name,
      onFootstep: () => {
        if (this.mode === 'explore') {
          this.sound.playFootstep();
        }
      },
      onInteract: () => {
        if (this.mode !== 'explore') return;
        this.interactWithActiveZone();
      },
      onChairAction: () => {
        if (this.mode !== 'explore') return;
        this.interactWithNearbyChair();
      },
    });

    this.remotePlayers = new RemotePlayersManager(this.scene);

    // Subtle glowing floor ring under the nearest NPC chair in explore mode
    this.chairHighlightRing = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.66, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      })
    );
    this.chairHighlightRing.rotation.x = -Math.PI / 2;
    this.chairHighlightRing.position.y = 0.025;
    this.chairHighlightRing.visible = false;
    this.scene.add(this.chairHighlightRing);

    this.player.syncCameraInstant(this.camera);
    this.currentLook.copy(this.player.getDesiredCameraState().lookAt);

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.renderer.domElement.addEventListener('contextmenu', this.handleCanvasContextMenu);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.animate();
  }

  private handleVisibilityChange = (): void => {
    this.isTabHidden = document.hidden;
    if (this.isTabHidden) {
      if (this.animFrameId) {
        cancelAnimationFrame(this.animFrameId);
        this.animFrameId = 0;
      }
    } else if (!this.animFrameId) {
      this.clock.getDelta(); // Discard accumulated background time
      this.animate();
    }
  };

  /**
   * Hides all inactive 3D minigame stations when focused on a single game,
   * eliminating off-screen draw calls and geometry overhead.
   */
  private updateStationVisibility(): void {
    if (this.lastVisibilityMode === this.mode) return;
    this.lastVisibilityMode = this.mode;

    const showAll = this.mode === 'explore' || this.mode.startsWith('transition_');
    const slotsRoot = this.lounge.slotMachine.group.parent ?? this.lounge.slotMachine.group;

    this.lounge.pokerTable.group.visible = showAll || this.mode === 'poker';
    slotsRoot.visible = showAll || this.mode === 'slots';
    this.lounge.blackjackTable.group.visible = showAll || this.mode === 'blackjack';
    this.lounge.rouletteTable.group.visible = showAll || this.mode === 'roulette';
    this.lounge.plinkoBoard.group.visible = showAll || this.mode === 'plinko';
    this.lounge.scratchKiosk.group.visible = showAll || this.mode === 'scratch';
    this.lounge.fishRunTank.group.visible = showAll || this.mode === 'fishrun';
    this.lounge.diceTable.group.visible = showAll || this.mode === 'dice';
    this.lounge.minesTable.group.visible = showAll || this.mode === 'mines';
    this.lounge.golfDartsZone.group.visible = showAll || this.mode === 'golfdarts';
    this.lounge.boxesTable.group.visible = showAll || this.mode === 'boxes';
    this.lounge.dolphinCrashBay.group.visible = showAll || this.mode === 'dolphin';
    this.lounge.polarTower.group.visible = showAll || this.mode === 'polartower';
  }

  public getMode(): WorldMode {
    return this.mode;
  }

  public getActiveZone(): InteractZone {
    return this.activeZone;
  }

  public getRemotePlayersManager(): RemotePlayersManager {
    return this.remotePlayers;
  }

  public getLocalPresenceSnapshot(): {
    position: { x: number; y: number; z: number };
    rotationY: number;
    activity: PlayerActivity;
    animState: PlayerAnimState;
  } {
    const activity = worldModeToActivity(this.mode);
    return {
      position: {
        x: this.player.position.x,
        y: this.player.position.y,
        z: this.player.position.z,
      },
      rotationY: this.player.facingAngle,
      activity,
      animState: activity === 'roaming' ? 'idle' : 'playing',
    };
  }

  public cycleQualityPreset(): QualityPreset {
    return this.perf.cyclePreset();
  }

  public getQualityPreset(): QualityPreset {
    return this.perf.getPreset();
  }

  public getEffectiveQualityTier(): EffectiveTier {
    return this.perf.getEffectiveTier();
  }

  public setTouchMove(x: number, y: number): void {
    this.player.setTouchMove(x, y);
  }

  public setLocalPlayerProfile(profile: { name: string; preset: ChibiPenguinPreset }): void {
    this.player.setPreset(profile.preset);
    this.player.setDisplayName(profile.name);
  }

  public syncPokerState(state: GameState, event?: GameEvent): void {
    this.lounge.pokerTable.syncState(state, event, this.mode === 'poker');
  }

  public syncSharedPokerState(
    view: SharedPokerViewState,
    localPlayerId: string,
    event?: GameEvent
  ): void {
    this.lounge.pokerTable.syncSharedState(view, localPlayerId, event, this.mode === 'poker');
  }

  public syncBlackjackState(
    state: BlackjackState,
    humanChips: number,
    event?: BlackjackEvent
  ): void {
    this.lounge.blackjackTable.syncState(state, humanChips, event, this.mode === 'blackjack');
  }

  public syncSharedBlackjackState(
    snapshot: SharedBlackjackSnapshot,
    localPlayerId: string,
    event?: BlackjackEvent
  ): void {
    this.lounge.blackjackTable.syncSharedState(
      snapshot,
      localPlayerId,
      event,
      this.mode === 'blackjack'
    );
  }

  public syncRouletteBets(bets: PlacedBet[]): void {
    this.lounge.rouletteTable.syncBets(bets);
  }

  public syncRouletteNpcSeats(seats: RouletteNpcSeat[]): void {
    this.lounge.rouletteTable.syncNpcSeats(seats);
  }

  public getSlotsNpcSeats() {
    return this.lounge.slotsNpcController.getNpcSeats();
  }

  public setSlotsNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    return this.lounge.slotsNpcController.setNpcOccupied(seatIndex, occupied);
  }

  public getPlinkoNpcSeats() {
    return this.lounge.plinkoBoard.getNpcSeats();
  }

  public setPlinkoNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    return this.lounge.plinkoBoard.setNpcOccupied(seatIndex, occupied);
  }

  public getFishRunNpcSeats() {
    return this.lounge.fishRunTank.getNpcSeats();
  }

  public setFishRunNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    return this.lounge.fishRunTank.setNpcOccupied(seatIndex, occupied);
  }

  public rebuildFishRunRisk(risk: FishRunRisk): void {
    this.lounge.fishRunTank.rebuildLaneSigns(risk);
  }

  public startFishRunVisual(risk: FishRunRisk): void {
    this.lounge.fishRunTank.startRoundVisual(risk);
  }

  public triggerFishRunSafeStep(step: number, multiplier: number, isMaxWin: boolean): void {
    this.lounge.fishRunTank.triggerSafeStepVisual(step, multiplier, isMaxWin);
  }

  public triggerFishRunCashOut(step: number, multiplier: number, payout: number): void {
    this.lounge.fishRunTank.triggerCashOutVisual(step, multiplier, payout);
  }

  public triggerFishRunPredatorDefeat(
    failedStep: number,
    species: PredatorSpecies,
    onComplete?: () => void
  ): void {
    this.lounge.fishRunTank.triggerPredatorDefeatVisual(failedStep, species, onComplete);
  }

  public isFishRunPredatorAnimating(): boolean {
    return this.lounge.fishRunTank.isAnimatingPredator();
  }

  public interactWithNearbyChair(): void {
    if (this.mode !== 'explore' || !this.nearbyChair) return;
    this.sound.unlock();
    this.callbacks.onChairAction?.(this.nearbyChair);
    this.lastNearbyChairKey = '';
  }

  private findNearestNpcChair(): WorldChairTarget | null {
    const candidates: Array<{
      game: GameId;
      gameLabel: string;
      seatIndex: number;
      seatLabel: string;
      worldPos: THREE.Vector3;
    }> = [];

    for (const c of this.lounge.pokerTable.getNpcChairWorldPositions()) {
      candidates.push({ game: 'poker', gameLabel: 'Póker', ...c });
    }
    for (const c of this.lounge.blackjackTable.getNpcChairWorldPositions()) {
      candidates.push({ game: 'blackjack', gameLabel: 'Blackjack', ...c });
    }
    for (const c of this.lounge.rouletteTable.getNpcChairWorldPositions()) {
      candidates.push({ game: 'roulette', gameLabel: 'Ruleta', ...c });
    }
    for (const c of this.lounge.slotsNpcController.getNpcChairWorldPositions()) {
      candidates.push({ game: 'slots', gameLabel: 'Slots', seatIndex: c.seatIndex, seatLabel: c.seatLabel, worldPos: c.worldPos });
    }
    for (const c of this.lounge.plinkoBoard.getNpcChairWorldPositions()) {
      candidates.push({ game: 'plinko', gameLabel: 'Plinko', seatIndex: c.seatIndex, seatLabel: c.seatLabel, worldPos: c.worldPos });
    }
    for (const c of this.lounge.fishRunTank.getNpcChairWorldPositions()) {
      candidates.push({ game: 'fishrun', gameLabel: 'Fish Run', seatIndex: c.seatIndex, seatLabel: c.seatLabel, worldPos: c.worldPos });
    }
    for (const c of this.lounge.minesTable.getNpcChairWorldPositions()) {
      candidates.push({ game: 'mines', gameLabel: 'Mines', seatIndex: c.seatIndex, seatLabel: c.seatLabel, worldPos: c.worldPos });
    }
    for (const c of this.lounge.golfDartsZone.getNpcChairWorldPositions()) {
      candidates.push({ game: 'golfdarts', gameLabel: 'Golf & Darts', seatIndex: c.seatIndex, seatLabel: c.seatLabel, worldPos: c.worldPos });
    }
    for (const c of this.lounge.dolphinCrashBay.getNpcChairWorldPositions()) {
      candidates.push({ game: 'dolphin', gameLabel: 'Dolphin Crash', seatIndex: c.seatIndex, seatLabel: c.seatLabel, worldPos: c.worldPos });
    }
    for (const c of this.lounge.boxesTable.getNpcChairWorldPositions()) {
      candidates.push({ game: 'boxes', gameLabel: 'Glacial Boxes', seatIndex: c.seatIndex, seatLabel: c.seatLabel, worldPos: c.worldPos });
    }
    for (const c of this.lounge.polarTower.getNpcChairWorldPositions()) {
      candidates.push({ game: 'polartower', gameLabel: 'Torre Oso Polar', seatIndex: c.seatIndex, seatLabel: c.seatLabel, worldPos: c.worldPos });
    }

    let best: WorldChairTarget | null = null;
    let bestDist = 2.65;
    for (const cand of candidates) {
      const dist = Math.hypot(
        this.player.position.x - cand.worldPos.x,
        this.player.position.z - cand.worldPos.z
      );
      if (dist < bestDist) {
        const resolved = this.callbacks.resolveChairState?.(cand.game, cand.seatIndex);
        if (!resolved) continue;
        bestDist = dist;
        best = {
          game: cand.game,
          gameLabel: cand.gameLabel,
          seatIndex: cand.seatIndex,
          seatLabel: cand.seatLabel,
          npcName: resolved.npcName,
          occupied: resolved.occupied,
          worldPos: cand.worldPos,
        };
      }
    }
    return best;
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
    this.lounge.slotsNpcController.triggerSeatedNpcSpins();
  }

  public setScratchTierPreview(tierId: ScratchTierId): void {
    this.lounge.scratchKiosk.setSelectedTierPreview(tierId);
  }

  public loadScratchTicket(ticket: ScratchTicket): void {
    this.lounge.scratchKiosk.loadPurchasedTicket(ticket);
  }

  public triggerScratchAutoReveal(): void {
    this.lounge.scratchKiosk.triggerAutoReveal();
    this.scratchDragging = false;
    this.scratchPointerId = null;
    this.renderer.domElement.style.cursor = 'default';
  }

  public triggerScratchVendorReaction(winTier: ScratchWinTier): void {
    this.lounge.scratchKiosk.triggerVendorReaction(winTier);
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
    } else if (this.activeZone === 'scratch') {
      this.focusScratchKiosk();
    } else if (this.activeZone === 'fishrun') {
      this.focusFishRunTank();
    } else if (this.activeZone === 'dice') {
      this.focusDiceTable();
    } else if (this.activeZone === 'mines') {
      this.focusMinesTable();
    } else if (this.activeZone === 'golfdarts') {
      this.focusGolfDartsZone();
    } else if (this.activeZone === 'boxes') {
      this.focusBoxesTable();
    } else if (this.activeZone === 'dolphin') {
      this.focusDolphinCrashBay();
    } else if (this.activeZone === 'polartower') {
      this.focusPolarTower();
    }
  }

  public syncDiceMetrics(metrics: DiceMetrics): void {
    this.lounge.diceTable.syncMetrics(metrics);
  }

  public triggerDiceRoll(
    result: DiceRollResult,
    onComplete: (result: DiceRollResult) => void
  ): void {
    this.lounge.diceTable.startRollAnimation(result, onComplete);
  }

  public getMinesNpcSeats() {
    return this.lounge.minesTable.getNpcSeats();
  }

  public setMinesNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    return this.lounge.minesTable.setNpcOccupied(seatIndex, occupied);
  }

  public syncMinesBoard(
    state: MinesEngineState,
    event?: 'start' | 'safe' | 'mine' | 'cashout' | 'reset',
    changedIndex?: number
  ): void {
    this.lounge.minesTable.syncState(state, event, changedIndex);
  }

  public setGolfDartsMode(mode: PrecisionMode): void {
    this.golfDartsMode = mode;
    this.lounge.golfDartsZone.setActiveMode(mode);
  }

  public setGolfDartsAimPreview(
    aimX: number,
    aimY: number,
    power: number,
    isCharging: boolean
  ): void {
    this.lounge.golfDartsZone.setAimPreview(aimX, aimY, power, isCharging);
  }

  public launchGolfDartsShot(result: ShotResult, onImpact: () => void): void {
    this.lounge.golfDartsZone.launchShot(result, onImpact);
  }

  public clearGolfDartsRoundVisuals(): void {
    this.lounge.golfDartsZone.clearRoundVisuals();
  }

  public isGolfDartsShotInFlight(): boolean {
    return this.lounge.golfDartsZone.isShotInFlight();
  }

  public getGolfDartsNpcSeats() {
    return this.lounge.golfDartsZone.getNpcSeats();
  }

  public setGolfDartsNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    return this.lounge.golfDartsZone.setNpcOccupied(seatIndex, occupied);
  }

  public syncDolphinVisual(state: DolphinCrashState): void {
    this.lounge.dolphinCrashBay.syncState(
      state.phase,
      state.multiplier,
      state.rawMultiplier,
      state.cashedOut
    );
  }

  public triggerDolphinCashOut(multiplier: number): void {
    this.lounge.dolphinCrashBay.triggerCashOutVisual(multiplier);
  }

  public triggerDolphinCrash(crashPoint: number): void {
    this.lounge.dolphinCrashBay.triggerCrashVisual(crashPoint);
  }

  public getDolphinNpcSeats() {
    return this.lounge.dolphinCrashBay.getNpcSeats();
  }

  public setDolphinNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    return this.lounge.dolphinCrashBay.setNpcOccupied(seatIndex, occupied);
  }

  public focusDolphinCrashBay(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'dolphin';
    this.mode = 'transition_to_dolphin';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.dolphinCrashBay.getCameraWorld();
    this.transitionProgress = 0;
    this.transitionDuration = 0.85;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.dolphinBeaconRing.visible = false;
    this.lounge.dolphinCrashBay.setFocused(true);

    this.callbacks.onModeChange(this.mode);
  }

  public syncBoxesState(state: BoxesState, event?: Boxes3DSyncEvent): void {
    this.lounge.boxesTable.syncState(state, event);
  }

  public syncPolarTowerState(state: PolarTowerEngineState, event?: PolarTower3DEvent): void {
    this.lounge.polarTower.syncState(state, event);
  }

  public getPolarTowerNpcSeats() {
    return this.lounge.polarTower.getNpcSeats();
  }

  public setPolarTowerNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    return this.lounge.polarTower.setNpcOccupied(seatIndex, occupied);
  }

  public focusPolarTower(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'polartower';
    this.mode = 'transition_to_polartower';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.polarTower.getCameraWorld();
    this.transitionProgress = 0;
    this.transitionDuration = 0.85;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.polarTowerBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public getBoxesNpcSeats() {
    return this.lounge.boxesTable.getNpcSeats();
  }

  public setBoxesNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    return this.lounge.boxesTable.setNpcOccupied(seatIndex, occupied);
  }

  public focusBoxesTable(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'boxes';
    this.mode = 'transition_to_boxes';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.boxesTable.getCameraWorld();
    this.transitionProgress = 0;
    this.transitionDuration = 0.82;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.boxesBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public focusGolfDartsZone(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'golfdarts';
    this.mode = 'transition_to_golfdarts';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.golfDartsZone.getCameraWorld(this.golfDartsMode);
    this.golfDartsCamPos.copy(cam.pos);
    this.golfDartsCamLook.copy(cam.lookAt);

    this.transitionProgress = 0;
    this.transitionDuration = 0.82;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.golfDartsBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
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

  public focusScratchKiosk(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'scratch';
    this.mode = 'transition_to_scratch';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.scratchKiosk.getCameraWorld();
    this.transitionProgress = 0;
    this.transitionDuration = 0.82;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.scratchBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public focusFishRunTank(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'fishrun';
    this.mode = 'transition_to_fishrun';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.fishRunTank.getCameraWorld();
    this.transitionProgress = 0;
    this.transitionDuration = 0.85;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.fishRunBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public focusDiceTable(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'dice';
    this.mode = 'transition_to_dice';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.diceTable.getCameraWorld();
    this.transitionProgress = 0;
    this.transitionDuration = 0.82;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.diceBeaconRing.visible = false;

    this.callbacks.onModeChange(this.mode);
  }

  public focusMinesTable(): void {
    if (this.mode !== 'explore') return;
    this.sound.unlock();
    this.sound.playChipBet();

    this.returnFromZone = 'mines';
    this.mode = 'transition_to_mines';
    this.player.clearInputs();
    this.player.setNearInteractable(false);
    this.activeZone = null;
    this.callbacks.onProximityChange(null);

    const cam = this.lounge.minesTable.getCameraTargetsWorld();
    this.transitionProgress = 0;
    this.transitionDuration = 0.82;
    this.camStartPos.copy(this.camera.position);
    this.camStartLook.copy(this.currentLook);
    this.camTargetPos.copy(cam.pos);
    this.camTargetLook.copy(cam.lookAt);

    this.player.setVisible(false);
    this.lounge.minesBeaconRing.visible = false;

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
      this.mode !== 'transition_to_plinko' &&
      this.mode !== 'scratch' &&
      this.mode !== 'transition_to_scratch' &&
      this.mode !== 'fishrun' &&
      this.mode !== 'transition_to_fishrun' &&
      this.mode !== 'dice' &&
      this.mode !== 'transition_to_dice' &&
      this.mode !== 'mines' &&
      this.mode !== 'transition_to_mines' &&
      this.mode !== 'golfdarts' &&
      this.mode !== 'transition_to_golfdarts' &&
      this.mode !== 'boxes' &&
      this.mode !== 'transition_to_boxes' &&
      this.mode !== 'dolphin' &&
      this.mode !== 'transition_to_dolphin' &&
      this.mode !== 'polartower' &&
      this.mode !== 'transition_to_polartower'
    ) {
      return;
    }
    this.sound.playFootstep();

    this.mode = 'transition_to_explore';
    this.lounge.pokerTable.setPlayerSeated(false);
    this.lounge.rouletteTable.setHoverInfo(null);
    this.lounge.scratchKiosk.clearPointer();
    this.lounge.minesTable.setHoveredTile(null);
    this.lounge.boxesTable.setHoveredBox(null);
    this.lounge.polarTower.setHoveredTile(null);
    this.lounge.dolphinCrashBay.setFocused(false);
    this.scratchDragging = false;
    this.scratchPointerId = null;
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
    } else if (this.returnFromZone === 'scratch') {
      const stand = this.lounge.scratchKiosk.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.facingYaw);
      this.player.cameraYaw = stand.cameraYaw;
      this.player.cameraPitch = 0.32;
      this.lounge.scratchBeaconRing.visible = true;
    } else if (this.returnFromZone === 'fishrun') {
      const stand = this.lounge.fishRunTank.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.facingYaw);
      this.player.cameraYaw = stand.cameraYaw;
      this.player.cameraPitch = 0.32;
      this.lounge.fishRunBeaconRing.visible = true;
    } else if (this.returnFromZone === 'dice') {
      const stand = this.lounge.diceTable.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.facingYaw);
      this.player.cameraYaw = stand.cameraYaw;
      this.player.cameraPitch = 0.32;
      this.lounge.diceBeaconRing.visible = true;
    } else if (this.returnFromZone === 'mines') {
      const stand = this.lounge.minesTable.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.yaw);
      this.player.cameraYaw = stand.yaw + Math.PI;
      this.player.cameraPitch = 0.32;
      this.lounge.minesBeaconRing.visible = true;
    } else if (this.returnFromZone === 'golfdarts') {
      const stand = this.lounge.golfDartsZone.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.yaw);
      this.player.cameraYaw = stand.yaw + Math.PI;
      this.player.cameraPitch = 0.32;
      this.lounge.golfDartsBeaconRing.visible = true;
    } else if (this.returnFromZone === 'boxes') {
      const stand = this.lounge.boxesTable.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.facingYaw);
      this.player.cameraYaw = stand.cameraYaw;
      this.player.cameraPitch = 0.32;
      this.lounge.boxesBeaconRing.visible = true;
    } else if (this.returnFromZone === 'dolphin') {
      const stand = this.lounge.dolphinCrashBay.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.facingYaw);
      this.player.cameraYaw = stand.cameraYaw;
      this.player.cameraPitch = 0.32;
      this.lounge.dolphinBeaconRing.visible = true;
    } else if (this.returnFromZone === 'polartower') {
      const stand = this.lounge.polarTower.getStandPosWorld();
      this.player.placeStandingAt(stand.pos, stand.facingYaw);
      this.player.cameraYaw = stand.cameraYaw;
      this.player.cameraPitch = 0.32;
      this.lounge.polarTowerBeaconRing.visible = true;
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
    const rect = this.canvasRect;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.lounge.slotMachine.leverHitTargets, false);
    return hits.length > 0;
  }

  private raycastRouletteSpot(clientX: number, clientY: number): RouletteHitInfo | null {
    const rect = this.canvasRect;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.lounge.rouletteTable.betHitMeshes, false);
    if (hits.length === 0) return null;
    return (hits[0].object.userData.hitInfo as RouletteHitInfo) ?? null;
  }

  private handleCanvasContextMenu = (e: MouseEvent): void => {
    if (this.mode === 'roulette') {
      e.preventDefault();
    }
  };

  private raycastPlinkoDropX(clientX: number, clientY: number): number | null {
    const rect = this.canvasRect;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.lounge.plinkoBoard.dropHitMesh, false);
    if (hits.length === 0) return null;
    return this.lounge.plinkoBoard.worldPointToDropNormX(hits[0].point);
  }

  private raycastScratchCardUv(clientX: number, clientY: number): THREE.Vector2 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.canvasRect = rect;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.lounge.scratchKiosk.ticketHitMesh, false);
    if (hits.length === 0 || !hits[0].uv) return null;
    return hits[0].uv;
  }

  private raycastMinesTile(clientX: number, clientY: number): number | null {
    const rect = this.canvasRect;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.lounge.minesTable.tileHitMeshes, false);
    if (hits.length === 0) return null;
    const idx = hits[0].object.userData.minesTileIndex;
    return typeof idx === 'number' ? idx : null;
  }

  private raycastBoxesBox(clientX: number, clientY: number): number | null {
    const rect = this.canvasRect;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.lounge.boxesTable.getBoxHitMeshes(), false);
    if (hits.length === 0) return null;
    const idx = hits[0].object.userData.boxIndex;
    return typeof idx === 'number' ? idx : null;
  }

  private raycastPolarTowerTile(
    clientX: number,
    clientY: number
  ): { floor: number; col: number } | null {
    const rect = this.canvasRect;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.lounge.polarTower.tileHitMeshes, false);
    if (hits.length === 0) return null;
    const floor = hits[0].object.userData.polarTowerFloor;
    const col = hits[0].object.userData.polarTowerCol;
    if (typeof floor === 'number' && typeof col === 'number') {
      return { floor, col };
    }
    return null;
  }

  private handleCanvasPointerDown = (e: PointerEvent): void => {
    const isPrimary = e.pointerType === 'touch' || e.button === 0;

    if (this.mode === 'slots' && isPrimary) {
      if (this.raycastLever(e.clientX, e.clientY)) {
        this.leverDragStartY = e.clientY;
        this.leverPointerId = e.pointerId;
      }
      return;
    }

    if (this.mode === 'roulette' && (isPrimary || e.button === 2)) {
      const hit = this.raycastRouletteSpot(e.clientX, e.clientY);
      if (hit) {
        this.callbacks.onRouletteSpotClick?.(hit.spot, e.button === 2 ? 'right' : 'left');
      }
      return;
    }

    if (this.mode === 'plinko' && isPrimary) {
      const dropX = this.raycastPlinkoDropX(e.clientX, e.clientY);
      if (dropX !== null) {
        this.lounge.plinkoBoard.setDropIndicatorX(dropX);
        this.callbacks.onPlinkoDropClick?.(dropX);
      }
      return;
    }

    if (this.mode === 'scratch' && isPrimary) {
      const uv = this.raycastScratchCardUv(e.clientX, e.clientY);
      if (uv) {
        if (e.cancelable) e.preventDefault();
        this.scratchPointerId = e.pointerId;
        this.scratchDragging = true;
        try {
          this.renderer.domElement.setPointerCapture(e.pointerId);
        } catch {
          // Pointer capture may not be supported for synthetic events
        }
        const res = this.lounge.scratchKiosk.handleCardPointer(uv, true, false);
        if (res.inScratchZone) {
          this.renderer.domElement.style.cursor = 'none';
          this.callbacks.onScratchProgress?.(res.progress);
        }
      }
      return;
    }

    if (this.mode === 'mines' && isPrimary) {
      const tileIdx = this.raycastMinesTile(e.clientX, e.clientY);
      if (tileIdx !== null) {
        this.callbacks.onMinesTileClick?.(tileIdx);
      }
      return;
    }

    if (this.mode === 'boxes' && isPrimary) {
      const boxIdx = this.raycastBoxesBox(e.clientX, e.clientY);
      if (boxIdx !== null) {
        this.callbacks.onBoxesBoxClick?.(boxIdx);
      }
      return;
    }

    if (this.mode === 'polartower' && isPrimary) {
      const hit = this.raycastPolarTowerTile(e.clientX, e.clientY);
      if (hit !== null) {
        this.callbacks.onPolarTowerTileClick?.(hit.floor, hit.col);
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    // Avoid snapping first-person camera parallax on touch taps
    if (e.pointerType !== 'touch') {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      this.mouseNormX = (e.clientX / w - 0.5) * 2;
      this.mouseNormY = (e.clientY / h - 0.5) * 2;
    }

    if (this.mode === 'slots') {
      if (this.leverDragStartY !== null && e.pointerId === this.leverPointerId) {
        if (e.clientY - this.leverDragStartY > 24) {
          this.leverDragStartY = null;
          this.leverPointerId = null;
          this.callbacks.onSlotLeverPull?.();
        }
        return;
      }
      if (e.pointerType !== 'touch') {
        const hoveringLever = this.raycastLever(e.clientX, e.clientY);
        this.renderer.domElement.style.cursor = hoveringLever ? 'pointer' : 'default';
      }
    } else if (this.mode === 'roulette' && e.pointerType !== 'touch') {
      const hit = this.raycastRouletteSpot(e.clientX, e.clientY);
      this.lounge.rouletteTable.setHoverInfo(hit);
      this.renderer.domElement.style.cursor = hit ? 'pointer' : 'default';
      const nextId = hit ? hit.spot.id : null;
      if (nextId !== this.lastHoveredSpotId) {
        this.lastHoveredSpotId = nextId;
        this.callbacks.onRouletteSpotHover?.(hit ? hit.spot : null);
      }
    } else if (this.mode === 'plinko' && e.pointerType !== 'touch') {
      const dropX = this.raycastPlinkoDropX(e.clientX, e.clientY);
      if (dropX !== null) {
        this.lounge.plinkoBoard.setDropIndicatorX(dropX);
        this.renderer.domElement.style.cursor = 'pointer';
      } else {
        this.renderer.domElement.style.cursor = 'default';
      }
    } else if (this.mode === 'scratch') {
      if (this.scratchDragging && e.pointerId === this.scratchPointerId) {
        const uv = this.raycastScratchCardUv(e.clientX, e.clientY);
        const res = this.lounge.scratchKiosk.handleCardPointer(uv, true, true);
        this.renderer.domElement.style.cursor = res.inScratchZone ? 'none' : 'default';
        if (res.inScratchZone) {
          this.callbacks.onScratchProgress?.(res.progress);
        }
        return;
      }
      if (e.pointerType !== 'touch') {
        const uv = this.raycastScratchCardUv(e.clientX, e.clientY);
        const res = this.lounge.scratchKiosk.handleCardPointer(uv, false, false);
        this.renderer.domElement.style.cursor = res.inScratchZone ? 'none' : 'default';
      }
    } else if (this.mode === 'mines' && e.pointerType !== 'touch') {
      const tileIdx = this.raycastMinesTile(e.clientX, e.clientY);
      this.lounge.minesTable.setHoveredTile(tileIdx);
      this.renderer.domElement.style.cursor = tileIdx !== null ? 'pointer' : 'default';
    } else if (this.mode === 'boxes' && e.pointerType !== 'touch') {
      const boxIdx = this.raycastBoxesBox(e.clientX, e.clientY);
      this.lounge.boxesTable.setHoveredBox(boxIdx);
      this.renderer.domElement.style.cursor = boxIdx !== null ? 'pointer' : 'default';
    } else if (this.mode === 'polartower' && e.pointerType !== 'touch') {
      const hit = this.raycastPolarTowerTile(e.clientX, e.clientY);
      this.lounge.polarTower.setHoveredTile(hit);
      this.renderer.domElement.style.cursor = hit !== null ? 'pointer' : 'default';
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (
      this.mode === 'slots' &&
      this.leverDragStartY !== null &&
      e.pointerId === this.leverPointerId
    ) {
      const dragged = Math.abs(e.clientY - this.leverDragStartY);
      this.leverDragStartY = null;
      this.leverPointerId = null;
      // Direct tap/click on the 3D lever triggers a pull too!
      if (dragged <= 24) {
        this.callbacks.onSlotLeverPull?.();
      }
    } else if (
      this.mode === 'scratch' &&
      this.scratchDragging &&
      e.pointerId === this.scratchPointerId
    ) {
      this.scratchDragging = false;
      this.scratchPointerId = null;
      try {
        if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
          this.renderer.domElement.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
      this.lounge.scratchKiosk.clearPointer();
      this.renderer.domElement.style.cursor = 'default';
    }
  };

  /**
   * Preserves a comfortable horizontal field of view on narrow / portrait mobile screens
   * so 3D tables, slot levers, roulette bets, and plinko edges never clip off-screen.
   */
  private updateResponsiveFov(): void {
    const aspect = this.viewportWidth / Math.max(1, this.viewportHeight);
    const baseVFov = 60;
    const referenceAspect = 1.25;

    if (aspect < referenceAspect) {
      const baseHalfTan = Math.tan(THREE.MathUtils.degToRad(baseVFov / 2));
      const desiredHFovHalfTan = baseHalfTan * referenceAspect;
      const adaptiveVFov = THREE.MathUtils.radToDeg(2 * Math.atan(desiredHFovHalfTan / aspect));
      this.camera.fov = Math.min(96, Math.max(baseVFov, adaptiveVFov));
    } else {
      this.camera.fov = baseVFov;
    }
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private handleResize = (): void => {
    this.viewportWidth = this.container.clientWidth || window.innerWidth;
    this.viewportHeight = this.container.clientHeight || window.innerHeight;
    this.updateResponsiveFov();
    this.renderer.setSize(this.viewportWidth, this.viewportHeight);
    this.canvasRect = this.renderer.domElement.getBoundingClientRect();
  };

  private easeInOutCubic(t: number): number {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  private shouldUpdateEntity(zone?: string): boolean {
    if (!zone || this.mode === 'explore' || this.mode.startsWith('transition_')) {
      return true;
    }
    if (this.mode === 'poker') {
      return zone === 'poker' || zone === 'ambient';
    }
    return zone === this.mode;
  }

  private animate = (): void => {
    if (this.isTabHidden) {
      this.animFrameId = 0;
      return;
    }
    this.animFrameId = requestAnimationFrame(this.animate);
    const rawDt = this.clock.getDelta();
    this.perf.recordFrame(rawDt);

    const dt = Math.min(rawDt, 0.05);
    const elapsed = this.clock.elapsedTime;
    this.updateStationVisibility();

    // Mode-aware entity updates: skip off-screen stations when focused on a minigame
    for (const entity of this.lounge.animatedEntities) {
      if (this.shouldUpdateEntity(entity.zone)) {
        entity.update(elapsed, dt);
      }
    }

    // Step Plinko physics smoothly whenever balls are active
    this.callbacks.onPlinkoFrame?.(dt);
    // Step Dolphin Crash real-time engine with bounded deltaTime
    this.callbacks.onDolphinFrame?.(dt);
    // Step independent remote players & multiplayer simulators regardless of active game mode
    this.callbacks.onFrame?.(dt, elapsed);
    this.remotePlayers.update(dt, elapsed);

    if (this.mode === 'explore') {
      this.player.update(
        dt,
        elapsed,
        this.camera,
        this.lounge.colliders,
        this.lounge.arenaRadius
      );
      this.currentLook.copy(this.player.getDesiredCameraState().lookAt);

      const zoneCandidates: ReadonlyArray<{
        zone: GameId;
        center: THREE.Vector3;
        radius: number;
      }> = [
        { zone: 'slots', center: this.lounge.slotsCenter, radius: this.lounge.slotsInteractRadius },
        { zone: 'blackjack', center: this.lounge.blackjackCenter, radius: this.lounge.blackjackInteractRadius },
        { zone: 'roulette', center: this.lounge.rouletteCenter, radius: this.lounge.rouletteInteractRadius },
        { zone: 'plinko', center: this.lounge.plinkoCenter, radius: this.lounge.plinkoInteractRadius },
        { zone: 'scratch', center: this.lounge.scratchCenter, radius: this.lounge.scratchInteractRadius },
        { zone: 'fishrun', center: this.lounge.fishRunCenter, radius: this.lounge.fishRunInteractRadius },
        { zone: 'dice', center: this.lounge.diceCenter, radius: this.lounge.diceInteractRadius },
        { zone: 'mines', center: this.lounge.minesCenter, radius: this.lounge.minesInteractRadius },
        { zone: 'golfdarts', center: this.lounge.golfDartsCenter, radius: this.lounge.golfDartsInteractRadius },
        { zone: 'boxes', center: this.lounge.boxesCenter, radius: this.lounge.boxesInteractRadius },
        { zone: 'dolphin', center: this.lounge.dolphinCenter, radius: this.lounge.dolphinInteractRadius },
        { zone: 'polartower', center: this.lounge.polarTowerCenter, radius: this.lounge.polarTowerInteractRadius },
        { zone: 'poker', center: this.lounge.pokerTableCenter, radius: this.lounge.pokerInteractRadius },
      ];

      let nextZone: InteractZone = null;
      let bestZoneDist = Infinity;
      for (const candidate of zoneCandidates) {
        const dist = this.player.position.distanceTo(candidate.center);
        if (dist <= candidate.radius && dist < bestZoneDist) {
          bestZoneDist = dist;
          nextZone = candidate.zone;
        }
      }

      if (nextZone !== this.activeZone) {
        this.activeZone = nextZone;
        this.player.setNearInteractable(nextZone !== null);
        this.callbacks.onProximityChange(nextZone);
      }

      // Detect nearest NPC chair across all 5 games for quick kick/call
      const nextChair = this.findNearestNpcChair();
      const nextChairKey = nextChair
        ? `${nextChair.game}:${nextChair.seatIndex}:${nextChair.occupied ? '1' : '0'}`
        : '';
      if (nextChairKey !== this.lastNearbyChairKey) {
        this.lastNearbyChairKey = nextChairKey;
        this.nearbyChair = nextChair;
        this.callbacks.onNearbyChairChange?.(nextChair);
      }

      if (nextChair) {
        this.chairHighlightRing.visible = true;
        this.chairHighlightRing.position.set(nextChair.worldPos.x, 0.025, nextChair.worldPos.z);
        const s = 1 + Math.sin(elapsed * 4.0) * 0.08;
        this.chairHighlightRing.scale.set(s, s, 1);
        const mat = this.chairHighlightRing.material as THREE.MeshBasicMaterial;
        mat.color.setHex(nextChair.occupied ? 0xfb7185 : 0x38bdf8);
      } else {
        this.chairHighlightRing.visible = false;
      }
    } else if (
      this.mode === 'transition_to_poker' ||
      this.mode === 'transition_to_slots' ||
      this.mode === 'transition_to_blackjack' ||
      this.mode === 'transition_to_roulette' ||
      this.mode === 'transition_to_plinko' ||
      this.mode === 'transition_to_scratch' ||
      this.mode === 'transition_to_fishrun' ||
      this.mode === 'transition_to_dice' ||
      this.mode === 'transition_to_mines' ||
      this.mode === 'transition_to_golfdarts' ||
      this.mode === 'transition_to_boxes' ||
      this.mode === 'transition_to_dolphin' ||
      this.mode === 'transition_to_polartower' ||
      this.mode === 'transition_to_explore'
    ) {
      this.chairHighlightRing.visible = false;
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
        } else if (this.mode === 'transition_to_scratch') {
          this.mode = 'scratch';
        } else if (this.mode === 'transition_to_fishrun') {
          this.mode = 'fishrun';
        } else if (this.mode === 'transition_to_dice') {
          this.mode = 'dice';
        } else if (this.mode === 'transition_to_mines') {
          this.mode = 'mines';
        } else if (this.mode === 'transition_to_golfdarts') {
          this.mode = 'golfdarts';
        } else if (this.mode === 'transition_to_boxes') {
          this.mode = 'boxes';
        } else if (this.mode === 'transition_to_dolphin') {
          this.mode = 'dolphin';
        } else if (this.mode === 'transition_to_polartower') {
          this.mode = 'polartower';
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
          this.viewportWidth,
          this.viewportHeight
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
    } else if (this.mode === 'scratch') {
      // Locked perpendicular frontal view of the upright 3D scratch ticket (zero parallax/bob)
      const base = this.lounge.scratchKiosk.getCameraWorld();
      this.camera.position.copy(base.pos);
      this.currentLook.copy(base.lookAt);
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'fishrun') {
      // Side/slightly elevated view of Glacial Fish Run channel with gentle parallax & predator chomp shake
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const base = this.lounge.fishRunTank.getCameraWorld();
      const rotY = this.lounge.fishRunTank.group.rotation.y;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);
      this.lounge.fishRunTank.getCameraShakeOffset(this.shakeVec);

      this.camera.position.set(
        base.pos.x + rightX * this.smoothParallaxX * 0.14 + this.shakeVec.x,
        base.pos.y - this.smoothParallaxY * 0.06 + Math.sin(elapsed * 0.75) * 0.01 + this.shakeVec.y,
        base.pos.z + rightZ * this.smoothParallaxX * 0.14 + this.shakeVec.z
      );
      this.currentLook.set(
        base.lookAt.x + rightX * this.smoothParallaxX * 0.24 + this.shakeVec.x * 0.5,
        base.lookAt.y - this.smoothParallaxY * 0.09 + this.shakeVec.y * 0.5,
        base.lookAt.z + rightZ * this.smoothParallaxX * 0.24 + this.shakeVec.z * 0.5
      );
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'dice') {
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const base = this.lounge.diceTable.getCameraWorld();
      const rotY = this.lounge.diceTable.group.rotation.y;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);

      this.camera.position.set(
        base.pos.x + rightX * this.smoothParallaxX * 0.1,
        base.pos.y - this.smoothParallaxY * 0.05 + Math.sin(elapsed * 0.75) * 0.008,
        base.pos.z + rightZ * this.smoothParallaxX * 0.1
      );
      this.currentLook.set(
        base.lookAt.x + rightX * this.smoothParallaxX * 0.18,
        base.lookAt.y - this.smoothParallaxY * 0.08,
        base.lookAt.z + rightZ * this.smoothParallaxX * 0.18
      );
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'mines') {
      // Minimal mouse parallax so corners and the bottom 5x5 row keep 100% stable framing & raycasting
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const base = this.lounge.minesTable.getCameraTargetsWorld();
      const rotY = this.lounge.minesTable.group.rotation.y;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);
      const fwdX = Math.sin(rotY);
      const fwdZ = Math.cos(rotY);
      this.lounge.minesTable.getShakeOffset(this.shakeVec);

      this.camera.position.set(
        base.pos.x + rightX * this.smoothParallaxX * 0.025 + fwdX * this.smoothParallaxY * 0.015 + this.shakeVec.x,
        base.pos.y + this.shakeVec.y,
        base.pos.z + rightZ * this.smoothParallaxX * 0.025 + fwdZ * this.smoothParallaxY * 0.015 + this.shakeVec.z
      );
      this.currentLook.set(
        base.lookAt.x + rightX * this.smoothParallaxX * 0.012 + fwdX * this.smoothParallaxY * 0.008 + this.shakeVec.x * 0.45,
        base.lookAt.y + this.shakeVec.y * 0.45,
        base.lookAt.z + rightZ * this.smoothParallaxX * 0.012 + fwdZ * this.smoothParallaxY * 0.008 + this.shakeVec.z * 0.45
      );
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'golfdarts') {
      // Smoothly lerp between Golf (elevated putting view) and Darts (frontal target view) with subtle mouse parallax
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const target = this.lounge.golfDartsZone.getCameraWorld(this.golfDartsMode);
      const camAlpha = 1 - Math.exp(-dt * 5.2);
      this.golfDartsCamPos.lerp(target.pos, camAlpha);
      this.golfDartsCamLook.lerp(target.lookAt, camAlpha);

      const rotY = this.lounge.golfDartsZone.group.rotation.y;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);

      this.camera.position.set(
        this.golfDartsCamPos.x + rightX * this.smoothParallaxX * 0.1,
        this.golfDartsCamPos.y - this.smoothParallaxY * 0.05 + Math.sin(elapsed * 0.72) * 0.008,
        this.golfDartsCamPos.z + rightZ * this.smoothParallaxX * 0.1
      );
      this.currentLook.set(
        this.golfDartsCamLook.x + rightX * this.smoothParallaxX * 0.18,
        this.golfDartsCamLook.y - this.smoothParallaxY * 0.08,
        this.golfDartsCamLook.z + rightZ * this.smoothParallaxX * 0.18
      );
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'boxes') {
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const base = this.lounge.boxesTable.getCameraWorld();
      const rotY = this.lounge.boxesTable.group.rotation.y;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);
      this.lounge.boxesTable.getShakeOffset(this.shakeVec);

      this.camera.position.set(
        base.pos.x + rightX * this.smoothParallaxX * 0.11 + this.shakeVec.x,
        base.pos.y - this.smoothParallaxY * 0.05 + Math.sin(elapsed * 0.72) * 0.008 + this.shakeVec.y,
        base.pos.z + rightZ * this.smoothParallaxX * 0.11 + this.shakeVec.z
      );
      this.currentLook.set(
        base.lookAt.x + rightX * this.smoothParallaxX * 0.16 + this.shakeVec.x * 0.5,
        base.lookAt.y - this.smoothParallaxY * 0.07 + this.shakeVec.y * 0.5,
        base.lookAt.z + rightZ * this.smoothParallaxX * 0.16 + this.shakeVec.z * 0.5
      );
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'dolphin') {
      // Panoramic view of Dolphin Crash bay with gentle mouse parallax & crash splash shake
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const base = this.lounge.dolphinCrashBay.getCameraWorld();
      const rotY = this.lounge.dolphinCrashBay.group.rotation.y;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);
      this.lounge.dolphinCrashBay.getCameraShakeOffset(this.shakeVec);

      this.camera.position.set(
        base.pos.x + rightX * this.smoothParallaxX * 0.14 + this.shakeVec.x,
        base.pos.y - this.smoothParallaxY * 0.06 + Math.sin(elapsed * 0.8) * 0.01 + this.shakeVec.y,
        base.pos.z + rightZ * this.smoothParallaxX * 0.14 + this.shakeVec.z
      );
      this.currentLook.set(
        base.lookAt.x + rightX * this.smoothParallaxX * 0.22 + this.shakeVec.x * 0.5,
        base.lookAt.y - this.smoothParallaxY * 0.09 + this.shakeVec.y * 0.5,
        base.lookAt.z + rightZ * this.smoothParallaxX * 0.22 + this.shakeVec.z * 0.5
      );
      this.camera.lookAt(this.currentLook);
    } else if (this.mode === 'polartower') {
      // Frontal/slightly inclined view that smoothly climbs vertically with the player
      const damp = 1 - Math.exp(-dt * 6.0);
      this.smoothParallaxX += (this.mouseNormX - this.smoothParallaxX) * damp;
      this.smoothParallaxY += (this.mouseNormY - this.smoothParallaxY) * damp;

      const base = this.lounge.polarTower.getCameraWorld();
      const rotY = this.lounge.polarTower.group.rotation.y;
      const rightX = Math.cos(rotY);
      const rightZ = -Math.sin(rotY);
      this.lounge.polarTower.getShakeOffset(this.shakeVec);

      this.camera.position.set(
        base.pos.x + rightX * this.smoothParallaxX * 0.14 + this.shakeVec.x,
        base.pos.y - this.smoothParallaxY * 0.06 + Math.sin(elapsed * 0.72) * 0.008 + this.shakeVec.y,
        base.pos.z + rightZ * this.smoothParallaxX * 0.14 + this.shakeVec.z
      );
      this.currentLook.set(
        base.lookAt.x + rightX * this.smoothParallaxX * 0.2 + this.shakeVec.x * 0.5,
        base.lookAt.y - this.smoothParallaxY * 0.08 + this.shakeVec.y * 0.5,
        base.lookAt.z + rightZ * this.smoothParallaxX * 0.2 + this.shakeVec.z * 0.5
      );
      this.camera.lookAt(this.currentLook);
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.animFrameId);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleCanvasContextMenu);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.player.dispose();
    this.remotePlayers.dispose();
    disposeChibiPenguinResources();
    this.renderer.dispose();
  }
}
