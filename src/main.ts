import './style.css';
import './styles/club-tokens.css';
import './styles/club-ui.css';
import { SoundEngine } from './audio/soundEngine';
import { BlackjackEngine } from './blackjack/blackjackEngine';
import { BoxesEngine } from './boxes/boxesEngine';
import { DiceEngine } from './dice/diceEngine';
import { DolphinCrashEngine } from './dolphin/dolphinCrashEngine';
import { EconomyManager } from './economy/economyManager';
import { FishRunEngine } from './fishrun/fishRunEngine';
import { MinesEngine } from './mines/minesEngine';
import { LocalMultiplayerSimulator } from './multiplayer/localSimulator';
import { OnlineMultiplayerController } from './multiplayer/onlineController';
import { getActivityLabel, worldModeToActivity } from './multiplayer/presence';
import { SharedTableManager } from './multiplayer/sharedTableManager';
import { PlinkoEngine } from './plinko/plinkoEngine';
import { PolarTowerEngine } from './polartower/polarTowerEngine';
import { PokerEngine } from './poker/engine';
import { PrecisionTargetEngine } from './precision/precisionTargetEngine';
import { RouletteEngine } from './roulette/rouletteEngine';
import { ScratchEngine } from './scratch/scratchEngine';
import { SlotsEngine } from './slots/slotsEngine';
import { BlackjackHud } from './ui/blackjackHud';
import { BoxesHud } from './ui/boxesHud';
import { bindUtilityGroup } from './ui/clubMenu';
import { DiceHud } from './ui/diceHud';
import { DolphinCrashHud } from './ui/dolphinCrashHud';
import { FishRunHud } from './ui/fishRunHud';
import { GolfDartsHud } from './ui/golfDartsHud';
import { MinesHud } from './ui/minesHud';
import { MultiplayerHud } from './ui/multiplayerHud';
import { PlinkoHud } from './ui/plinkoHud';
import { PolarTowerHud } from './ui/polarTowerHud';
import { PokerHud } from './ui/pokerHud';
import { RouletteHud } from './ui/rouletteHud';
import { ScratchHud } from './ui/scratchHud';
import { SlotsHud } from './ui/slotsHud';
import { CasinoWorld } from './world3d/casinoWorld';
import { GameId, InteractZone, NpcSeatInfo, WorldChairTarget, WorldMode } from './world3d/types';

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('Root element #app not found');
}

appRoot.innerHTML = `
  <div id="world-canvas-root" class="world-canvas-root"></div>

  <div id="explore-hud" class="explore-hud is-visible">
    <header class="top-hud">
      <div class="brand-pill">
        <span class="brand-crest">❄</span>
        <div class="brand-text">
          <span class="brand-title">ICEBERG LOUNGE · 3D</span>
          <span class="brand-sub">Explora el club polar</span>
        </div>
      </div>

      <div class="hud-actions">
        <div class="wins-pill" id="explore-chips-pill" title="Tus peces dorados">
          <span id="explore-chips-icon">🐟</span>
          <span id="explore-chips-value">1.000</span>
        </div>
        <div class="pg-util-group" data-pg-util-group>
          <button type="button" class="pg-menu-toggle" id="explore-menu-toggle" data-pg-util-toggle aria-expanded="false" aria-label="Menú del club" title="Menú del club">☰</button>
          <div class="pg-util-panel" data-pg-util-panel>
            <button class="mp-room-pill-btn" id="explore-room-btn" type="button" title="Sala Multijugador (Competición / Bote Común)">🏆 Sala · Competición</button>
            <button class="quality-pill-btn" id="explore-quality-btn" title="Calidad gráfica (Auto se adapta a tu PC)" aria-label="Calidad gráfica">⚡ Auto</button>
            <button class="icon-btn" id="explore-mute-btn" title="Sonido" aria-label="Sonido">🔊</button>
          </div>
        </div>
      </div>
    </header>

    <div class="explore-center-prompts">
      <button id="chair-interact-prompt" class="interact-prompt chair-prompt" type="button" hidden>
        <kbd>F</kbd>
        <span id="chair-interact-label">Echar pingüino de la silla</span>
      </button>
      <button id="zone-interact-prompt" class="interact-prompt" type="button" hidden>
        <kbd>E</kbd>
        <span id="zone-interact-label">Sentarse a jugar al Póker</span>
      </button>
    </div>

    <div class="explore-bottom-bar">
      <div id="touch-joystick" class="touch-joystick" aria-hidden="true">
        <div class="joystick-base">
          <div id="joystick-knob" class="joystick-knob"></div>
        </div>
      </div>

      <div class="controls-hint-pill">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Caminar</span>
        <span class="hint-sep">·</span>
        <span>Ratón / <kbd>Q</kbd><kbd>E</kbd> Cámara</span>
        <span class="hint-sep">·</span>
        <span><kbd>F</kbd> Echar / Llamar NPCs</span>
        <span class="hint-sep">·</span>
        <span>Póker · Slots · Blackjack · Ruleta · Plinko · Rasca · Fish Run · Dice · Mines · Golf &amp; Darts · Cajas · Dolphin Crash · Torre Oso Polar</span>
      </div>
    </div>
  </div>

  <div id="poker-overlay" class="poker-overlay" aria-hidden="true"></div>
  <div id="slots-overlay" class="poker-overlay slots-overlay" aria-hidden="true"></div>
  <div id="blackjack-overlay" class="poker-overlay blackjack-overlay" aria-hidden="true"></div>
  <div id="roulette-overlay" class="poker-overlay roulette-overlay" aria-hidden="true"></div>
  <div id="plinko-overlay" class="poker-overlay plinko-overlay" aria-hidden="true"></div>
  <div id="scratch-overlay" class="poker-overlay scratch-overlay" aria-hidden="true"></div>
  <div id="fishrun-overlay" class="poker-overlay fishrun-overlay" aria-hidden="true"></div>
  <div id="dice-overlay" class="poker-overlay dice-overlay" aria-hidden="true"></div>
  <div id="mines-overlay" class="poker-overlay mines-overlay" aria-hidden="true"></div>
  <div id="golfdarts-overlay" class="poker-overlay golfdarts-overlay" aria-hidden="true"></div>
  <div id="boxes-overlay" class="poker-overlay boxes-overlay" aria-hidden="true"></div>
  <div id="dolphin-overlay" class="poker-overlay dolphin-overlay" aria-hidden="true"></div>
  <div id="polartower-overlay" class="poker-overlay polartower-overlay" aria-hidden="true"></div>
  <div id="multiplayer-hud-root" class="mp-hud-root"></div>
`;

const canvasRoot = document.getElementById('world-canvas-root')!;
const exploreHud = document.getElementById('explore-hud')!;
const pokerOverlay = document.getElementById('poker-overlay')!;
const slotsOverlay = document.getElementById('slots-overlay')!;
const blackjackOverlay = document.getElementById('blackjack-overlay')!;
const rouletteOverlay = document.getElementById('roulette-overlay')!;
const plinkoOverlay = document.getElementById('plinko-overlay')!;
const scratchOverlay = document.getElementById('scratch-overlay')!;
const fishRunOverlay = document.getElementById('fishrun-overlay')!;
const diceOverlay = document.getElementById('dice-overlay')!;
const minesOverlay = document.getElementById('mines-overlay')!;
const golfDartsOverlay = document.getElementById('golfdarts-overlay')!;
const boxesOverlay = document.getElementById('boxes-overlay')!;
const dolphinOverlay = document.getElementById('dolphin-overlay')!;
const polarTowerOverlay = document.getElementById('polartower-overlay')!;
const interactPrompt = document.getElementById('zone-interact-prompt') as HTMLButtonElement;
const interactLabel = document.getElementById('zone-interact-label')!;
const chairPrompt = document.getElementById('chair-interact-prompt') as HTMLButtonElement;
const chairLabel = document.getElementById('chair-interact-label')!;
const exploreQualityBtn = document.getElementById('explore-quality-btn') as HTMLButtonElement;
const exploreRoomBtn = document.getElementById('explore-room-btn') as HTMLButtonElement;
const exploreMuteBtn = document.getElementById('explore-mute-btn') as HTMLButtonElement;
const exploreChipsPill = document.getElementById('explore-chips-pill')!;
const exploreChipsIcon = document.getElementById('explore-chips-icon')!;
const exploreChipsValue = document.getElementById('explore-chips-value')!;
const multiplayerHudRoot = document.getElementById('multiplayer-hud-root')!;
const touchJoystick = document.getElementById('touch-joystick')!;
const joystickKnob = document.getElementById('joystick-knob')!;

const sound = new SoundEngine();
const economy = new EconomyManager({
  mode: 'competitive',
  localPlayerId: 'human',
  useStorage: true,
});
const pokerEngine = new PokerEngine(true);
const slotsEngine = new SlotsEngine();
const blackjackEngine = new BlackjackEngine();
const rouletteEngine = new RouletteEngine();
const plinkoEngine = new PlinkoEngine();
const scratchEngine = new ScratchEngine();
const fishRunEngine = new FishRunEngine();
const diceEngine = new DiceEngine();
const minesEngine = new MinesEngine();
const precisionEngine = new PrecisionTargetEngine();
const boxesEngine = new BoxesEngine();
const dolphinCrashEngine = new DolphinCrashEngine();
const polarTowerEngine = new PolarTowerEngine();

const syncExploreHud = () => {
  const isShared = economy.getMode() === 'shared_pot';
  exploreChipsIcon.textContent = isShared ? '🤝' : '🐟';
  exploreChipsPill.title = isShared
    ? 'Bote Común compartido de la sala'
    : 'Tus peces dorados';
  exploreChipsPill.classList.toggle('is-shared-pot', isShared);
  exploreChipsValue.textContent = pokerEngine.getHumanChips().toLocaleString('es-ES');
  exploreMuteBtn.textContent = sound.isMuted() ? '🔇' : '🔊';
};

const unlockAudioOnce = () => {
  sound.unlock();
};
window.addEventListener('pointerdown', unlockAudioOnce, { once: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true });

let casinoWorld: CasinoWorld;
let multiplayerSim: LocalMultiplayerSimulator | null = null;
let onlineController: OnlineMultiplayerController | null = null;
let sharedTableManager: SharedTableManager | null = null;

const refreshAllHuds = () => {
  syncExploreHud();
  pokerHud.refresh();
  slotsHud.refresh();
  blackjackHud.refresh();
  rouletteHud.refresh();
  plinkoHud.refresh();
  scratchHud.refresh();
  fishRunHud.refresh();
  diceHud.refresh();
  minesHud.refresh();
  golfDartsHud.refresh();
  boxesHud.refresh();
  dolphinCrashHud.refresh();
  polarTowerHud.refresh();
};

const pokerHud = new PokerHud(pokerOverlay, pokerEngine, sound, {
  onStandUp: () => {
    casinoWorld.standUpToExplore();
  },
  onSoundToggle: refreshAllHuds,
});

const slotsHud = new SlotsHud(slotsOverlay, slotsEngine, pokerEngine, sound, {
  onExit: () => {
    casinoWorld.standUpToExplore();
  },
  onSoundToggle: refreshAllHuds,
  onStartSpin3D: (outcome, onFinished) => {
    casinoWorld.triggerSlotSpinAnimation(outcome, onFinished);
  },
  getNpcSeats: (): NpcSeatInfo[] =>
    (casinoWorld?.getSlotsNpcSeats() ?? []).map((s) => ({
      game: 'slots',
      seatIndex: s.seatIndex,
      seatLabel: s.seatLabel,
      npcName: s.npcName,
      occupied: s.occupied,
      extraInfo: 'Juega en la máquina vecina',
    })),
  onSetNpcOccupied: (seatIndex, occupied) =>
    casinoWorld?.setSlotsNpcOccupied(seatIndex, occupied) ?? false,
});

const blackjackHud = new BlackjackHud(
  blackjackOverlay,
  blackjackEngine,
  pokerEngine,
  sound,
  {
    onStandUp: () => {
      casinoWorld.standUpToExplore();
    },
    onSoundToggle: refreshAllHuds,
    onStateSync: (state, chips, event) => {
      casinoWorld?.syncBlackjackState(state, chips, event);
    },
    onSharedStateSync: (snapshot, localPlayerId, event) => {
      casinoWorld?.syncSharedBlackjackState(snapshot, localPlayerId, event);
    },
  }
);

const rouletteHud = new RouletteHud(
  rouletteOverlay,
  rouletteEngine,
  pokerEngine,
  sound,
  {
    onStandUp: () => {
      casinoWorld.standUpToExplore();
    },
    onSoundToggle: refreshAllHuds,
    onSyncBets3D: (bets) => {
      casinoWorld?.syncRouletteBets(bets);
    },
    onSyncNpcSeats3D: (seats) => {
      casinoWorld?.syncRouletteNpcSeats(seats);
    },
    onStartSpin3D: (result, onComplete) => {
      casinoWorld.triggerRouletteSpin(result, onComplete);
    },
    onToggleCameraFocus: () => casinoWorld.toggleRouletteCameraFocus(),
  }
);

const syncPlinkoLayout3D = () => {
  casinoWorld?.rebuildPlinkoBoard(
    plinkoEngine.getPegs(),
    plinkoEngine.getMultipliers(),
    plinkoEngine.getPegRadius(),
    plinkoEngine.getBallRadius()
  );
};

const plinkoHud = new PlinkoHud(plinkoOverlay, plinkoEngine, pokerEngine, sound, {
  onStandUp: () => {
    casinoWorld.standUpToExplore();
  },
  onSoundToggle: refreshAllHuds,
  onLayoutChange: syncPlinkoLayout3D,
  getNpcSeats: (): NpcSeatInfo[] =>
    (casinoWorld?.getPlinkoNpcSeats() ?? []).map((s) => ({
      game: 'plinko',
      seatIndex: s.seatIndex,
      seatLabel: s.seatLabel,
      npcName: s.npcName,
      occupied: s.occupied,
      extraInfo: 'Anima tus lanzamientos',
    })),
  onSetNpcOccupied: (seatIndex, occupied) =>
    casinoWorld?.setPlinkoNpcOccupied(seatIndex, occupied) ?? false,
});

const scratchHud = new ScratchHud(scratchOverlay, scratchEngine, pokerEngine, sound, {
  onStandUp: () => {
    casinoWorld.standUpToExplore();
  },
  onSoundToggle: refreshAllHuds,
  onSelectTierPreview: (tierId) => {
    casinoWorld?.setScratchTierPreview(tierId);
  },
  onTicketPurchased: (ticket) => {
    casinoWorld?.loadScratchTicket(ticket);
  },
  onTriggerAutoReveal: () => {
    casinoWorld?.triggerScratchAutoReveal();
  },
  onTicketRevealed: (winTier) => {
    casinoWorld?.triggerScratchVendorReaction(winTier);
  },
});

const fishRunHud = new FishRunHud(fishRunOverlay, fishRunEngine, pokerEngine, sound, {
  onStandUp: () => {
    casinoWorld.standUpToExplore();
  },
  onSoundToggle: refreshAllHuds,
  onRiskChange: (risk) => {
    casinoWorld?.rebuildFishRunRisk(risk);
  },
  onStartRound3D: (risk) => {
    casinoWorld?.startFishRunVisual(risk);
  },
  onSafeStep3D: (step, multiplier, isMaxWin) => {
    casinoWorld?.triggerFishRunSafeStep(step, multiplier, isMaxWin);
  },
  onCashOut3D: (step, multiplier, payout) => {
    casinoWorld?.triggerFishRunCashOut(step, multiplier, payout);
  },
  onPredatorDefeat3D: (failedStep, species, onComplete) => {
    casinoWorld?.triggerFishRunPredatorDefeat(failedStep, species, onComplete);
  },
  isPredatorAnimating: () => casinoWorld?.isFishRunPredatorAnimating() ?? false,
  getNpcSeats: (): NpcSeatInfo[] =>
    (casinoWorld?.getFishRunNpcSeats() ?? []).map((s) => ({
      game: 'fishrun',
      seatIndex: s.seatIndex,
      seatLabel: s.seatLabel,
      npcName: s.npcName,
      occupied: s.occupied,
      extraInfo: 'Anima tu travesía junto al canal',
    })),
  onSetNpcOccupied: (seatIndex, occupied) =>
    casinoWorld?.setFishRunNpcOccupied(seatIndex, occupied) ?? false,
});

const diceHud = new DiceHud(diceOverlay, diceEngine, pokerEngine, sound, {
  onStandUp: () => {
    casinoWorld.standUpToExplore();
  },
  onSoundToggle: refreshAllHuds,
  onSyncMetrics3D: (metrics) => {
    casinoWorld?.syncDiceMetrics(metrics);
  },
  onStartRoll3D: (result, onComplete) => {
    casinoWorld.triggerDiceRoll(result, onComplete);
  },
});

const minesHud = new MinesHud(minesOverlay, minesEngine, pokerEngine, sound, {
  onStandUp: () => {
    casinoWorld.standUpToExplore();
  },
  onSoundToggle: refreshAllHuds,
  onSyncBoard3D: (state, event, changedIndex) => {
    casinoWorld?.syncMinesBoard(state, event, changedIndex);
  },
  getNpcSeats: (): NpcSeatInfo[] =>
    (casinoWorld?.getMinesNpcSeats() ?? []).map((s) => ({
      game: 'mines',
      seatIndex: s.seatIndex,
      seatLabel: s.seatLabel,
      npcName: s.npcName,
      occupied: s.occupied,
      extraInfo: 'Observa tu partida de Mines',
    })),
  onSetNpcOccupied: (seatIndex, occupied) =>
    casinoWorld?.setMinesNpcOccupied(seatIndex, occupied) ?? false,
});

const golfDartsHud = new GolfDartsHud(golfDartsOverlay, precisionEngine, pokerEngine, sound, {
  onStandUp: () => {
    casinoWorld.standUpToExplore();
  },
  onSoundToggle: refreshAllHuds,
  onModeChange3D: (mode) => {
    casinoWorld?.setGolfDartsMode(mode);
  },
  onAimPreview3D: (aimX, aimY, power, isCharging) => {
    casinoWorld?.setGolfDartsAimPreview(aimX, aimY, power, isCharging);
  },
  onLaunchShot3D: (result, onImpact) => {
    casinoWorld?.launchGolfDartsShot(result, onImpact);
  },
  onClearRound3D: () => {
    casinoWorld?.clearGolfDartsRoundVisuals();
  },
  isShotInFlight: () => casinoWorld?.isGolfDartsShotInFlight() ?? false,
  getNpcSeats: (): NpcSeatInfo[] =>
    (casinoWorld?.getGolfDartsNpcSeats() ?? []).map((s) => ({
      game: 'golfdarts',
      seatIndex: s.seatIndex,
      seatLabel: s.seatLabel,
      npcName: s.npcName,
      occupied: s.occupied,
      extraInfo: 'Anima tus tiros de Golf & Darts',
    })),
  onSetNpcOccupied: (seatIndex, occupied) =>
    casinoWorld?.setGolfDartsNpcOccupied(seatIndex, occupied) ?? false,
});

const boxesHud = new BoxesHud(boxesOverlay, boxesEngine, pokerEngine, sound, {
  onStandUp: () => {
    casinoWorld.standUpToExplore();
  },
  onSoundToggle: refreshAllHuds,
  onSync3D: (state, event) => {
    casinoWorld?.syncBoxesState(state, event);
  },
  getNpcSeats: (): NpcSeatInfo[] =>
    (casinoWorld?.getBoxesNpcSeats() ?? []).map((s) => ({
      game: 'boxes',
      seatIndex: s.seatIndex,
      seatLabel: s.seatLabel,
      npcName: s.npcName,
      occupied: s.occupied,
      extraInfo: 'Observa tu partida de Cajas Sorpresa',
    })),
  onSetNpcOccupied: (seatIndex, occupied) =>
    casinoWorld?.setBoxesNpcOccupied(seatIndex, occupied) ?? false,
});

const dolphinCrashHud = new DolphinCrashHud(
  dolphinOverlay,
  dolphinCrashEngine,
  pokerEngine,
  sound,
  {
    onStandUp: () => {
      casinoWorld.standUpToExplore();
    },
    onSoundToggle: refreshAllHuds,
    onCashOut3D: (mult) => {
      casinoWorld?.triggerDolphinCashOut(mult);
    },
    onCrash3D: (crashPoint) => {
      casinoWorld?.triggerDolphinCrash(crashPoint);
    },
    onSyncVisual3D: (state) => {
      casinoWorld?.syncDolphinVisual(state);
    },
    getNpcSeats: (): NpcSeatInfo[] =>
      (casinoWorld?.getDolphinNpcSeats() ?? []).map((s) => ({
        game: 'dolphin',
        seatIndex: s.seatIndex,
        seatLabel: s.seatLabel,
        npcName: s.npcName,
        occupied: s.occupied,
        extraInfo: 'Anima tus inmersiones en Dolphin Crash',
      })),
    onSetNpcOccupied: (seatIndex, occupied) =>
      casinoWorld?.setDolphinNpcOccupied(seatIndex, occupied) ?? false,
  }
);

const polarTowerHud = new PolarTowerHud(
  polarTowerOverlay,
  polarTowerEngine,
  pokerEngine,
  sound,
  {
    onStandUp: () => {
      casinoWorld.standUpToExplore();
    },
    onSoundToggle: refreshAllHuds,
    onSyncTower3D: (state, event) => {
      casinoWorld?.syncPolarTowerState(state, event);
    },
    getNpcSeats: (): NpcSeatInfo[] =>
      (casinoWorld?.getPolarTowerNpcSeats() ?? []).map((s) => ({
        game: 'polartower',
        seatIndex: s.seatIndex,
        seatLabel: s.seatLabel,
        npcName: s.npcName,
        occupied: s.occupied,
        extraInfo: 'Anima tu ascenso en La Torre del Oso Polar',
      })),
    onSetNpcOccupied: (seatIndex, occupied) =>
      casinoWorld?.setPolarTowerNpcOccupied(seatIndex, occupied) ?? false,
  }
);

const hideAllGameOverlays = () => {
  for (const ov of [
    pokerOverlay,
    slotsOverlay,
    blackjackOverlay,
    rouletteOverlay,
    plinkoOverlay,
    scratchOverlay,
    fishRunOverlay,
    diceOverlay,
    minesOverlay,
    golfDartsOverlay,
    boxesOverlay,
    dolphinOverlay,
    polarTowerOverlay,
  ]) {
    ov.classList.remove('is-visible');
    ov.setAttribute('aria-hidden', 'true');
  }
  pokerHud.setActive(false);
  slotsHud.setActive(false);
  blackjackHud.setActive(false);
  rouletteHud.setActive(false);
  plinkoHud.setActive(false);
  scratchHud.setActive(false);
  fishRunHud.setActive(false);
  diceHud.setActive(false);
  minesHud.setActive(false);
  golfDartsHud.setActive(false);
  boxesHud.setActive(false);
  dolphinCrashHud.setActive(false);
  polarTowerHud.setActive(false);
};

const handleModeChange = (mode: WorldMode) => {
  economy.setPlayerActivity('human', worldModeToActivity(mode));
  if (mode === 'explore') {
    exploreHud.classList.add('is-visible');
    hideAllGameOverlays();
    syncExploreHud();
  } else if (
    mode === 'transition_to_poker' ||
    mode === 'transition_to_slots' ||
    mode === 'transition_to_blackjack' ||
    mode === 'transition_to_roulette' ||
    mode === 'transition_to_plinko' ||
    mode === 'transition_to_scratch' ||
    mode === 'transition_to_fishrun' ||
    mode === 'transition_to_dice' ||
    mode === 'transition_to_mines' ||
    mode === 'transition_to_golfdarts' ||
    mode === 'transition_to_boxes' ||
    mode === 'transition_to_dolphin' ||
    mode === 'transition_to_polartower' ||
    mode === 'transition_to_explore'
  ) {
    exploreHud.classList.remove('is-visible');
    interactPrompt.hidden = true;
    chairPrompt.hidden = true;
    hideAllGameOverlays();
  } else if (mode === 'poker') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    pokerOverlay.classList.add('is-visible');
    pokerOverlay.setAttribute('aria-hidden', 'false');
    pokerHud.setActive(true);
    if (sharedTableManager?.poker.isActive()) {
      const view = sharedTableManager.poker.getSnapshot();
      if (view) {
        casinoWorld.syncSharedPokerState(view, sharedTableManager.poker.getLocalPlayerId());
      }
    } else {
      casinoWorld.syncPokerState(pokerEngine.getState());
    }
  } else if (mode === 'slots') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    slotsOverlay.classList.add('is-visible');
    slotsOverlay.setAttribute('aria-hidden', 'false');
    slotsHud.setActive(true);
  } else if (mode === 'blackjack') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    blackjackOverlay.classList.add('is-visible');
    blackjackOverlay.setAttribute('aria-hidden', 'false');
    blackjackHud.setActive(true);
  } else if (mode === 'roulette') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    rouletteOverlay.classList.add('is-visible');
    rouletteOverlay.setAttribute('aria-hidden', 'false');
    rouletteHud.setActive(true);
  } else if (mode === 'plinko') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    plinkoOverlay.classList.add('is-visible');
    plinkoOverlay.setAttribute('aria-hidden', 'false');
    plinkoHud.setActive(true);
  } else if (mode === 'scratch') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    scratchOverlay.classList.add('is-visible');
    scratchOverlay.setAttribute('aria-hidden', 'false');
    scratchHud.setActive(true);
  } else if (mode === 'fishrun') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    fishRunOverlay.classList.add('is-visible');
    fishRunOverlay.setAttribute('aria-hidden', 'false');
    fishRunHud.setActive(true);
  } else if (mode === 'dice') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    diceOverlay.classList.add('is-visible');
    diceOverlay.setAttribute('aria-hidden', 'false');
    diceHud.setActive(true);
  } else if (mode === 'mines') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    minesOverlay.classList.add('is-visible');
    minesOverlay.setAttribute('aria-hidden', 'false');
    minesHud.setActive(true);
  } else if (mode === 'golfdarts') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    golfDartsOverlay.classList.add('is-visible');
    golfDartsOverlay.setAttribute('aria-hidden', 'false');
    golfDartsHud.setActive(true);
  } else if (mode === 'boxes') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    boxesOverlay.classList.add('is-visible');
    boxesOverlay.setAttribute('aria-hidden', 'false');
    boxesHud.setActive(true);
  } else if (mode === 'dolphin') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    dolphinOverlay.classList.add('is-visible');
    dolphinOverlay.setAttribute('aria-hidden', 'false');
    dolphinCrashHud.setActive(true);
  } else if (mode === 'polartower') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    polarTowerOverlay.classList.add('is-visible');
    polarTowerOverlay.setAttribute('aria-hidden', 'false');
    polarTowerHud.setActive(true);
  }
};

const handleProximityChange = (zone: InteractZone) => {
  if (zone === 'poker') {
    interactLabel.textContent = 'Sentarse a jugar al Póker';
    interactPrompt.hidden = false;
  } else if (zone === 'slots') {
    interactLabel.textContent = 'Jugar a Glacial Slots';
    interactPrompt.hidden = false;
  } else if (zone === 'blackjack') {
    interactLabel.textContent = 'Jugar al Blackjack';
    interactPrompt.hidden = false;
  } else if (zone === 'roulette') {
    interactLabel.textContent = 'Jugar a la Ruleta';
    interactPrompt.hidden = false;
  } else if (zone === 'plinko') {
    interactLabel.textContent = 'Jugar a Plinko';
    interactPrompt.hidden = false;
  } else if (zone === 'scratch') {
    interactLabel.textContent = 'Comprar Rasca y Gana';
    interactPrompt.hidden = false;
  } else if (zone === 'fishrun') {
    interactLabel.textContent = 'Jugar a Glacial Fish Run';
    interactPrompt.hidden = false;
  } else if (zone === 'dice') {
    interactLabel.textContent = 'Jugar a Dice';
    interactPrompt.hidden = false;
  } else if (zone === 'mines') {
    interactLabel.textContent = 'Jugar a Mines';
    interactPrompt.hidden = false;
  } else if (zone === 'golfdarts') {
    interactLabel.textContent = 'Jugar a Golf / Darts';
    interactPrompt.hidden = false;
  } else if (zone === 'boxes') {
    interactLabel.textContent = 'Jugar a Cajas Sorpresa';
    interactPrompt.hidden = false;
  } else if (zone === 'dolphin') {
    interactLabel.textContent = 'Jugar a Dolphin Crash';
    interactPrompt.hidden = false;
  } else if (zone === 'polartower') {
    interactLabel.textContent = 'Jugar a La Torre del Oso Polar';
    interactPrompt.hidden = false;
  } else {
    interactPrompt.hidden = true;
  }
};

const handleNearbyChairChange = (chair: WorldChairTarget | null) => {
  if (!chair) {
    chairPrompt.hidden = true;
    return;
  }
  chairPrompt.classList.toggle('is-kick', chair.occupied);
  chairPrompt.classList.toggle('is-call', !chair.occupied);
  chairLabel.textContent = chair.occupied
    ? `Echar a ${chair.npcName} (${chair.gameLabel})`
    : `Llamar a ${chair.npcName} (${chair.gameLabel})`;
  chairPrompt.hidden = false;
};

const resolveChairState = (
  game: GameId,
  seatIndex: number
): { npcName: string; occupied: boolean } | null => {
  if (game === 'poker') {
    const p = pokerEngine.getState().players[seatIndex];
    if (!p || p.isHuman) return null;
    return { npcName: p.name, occupied: p.seated };
  }
  if (game === 'blackjack') {
    const s = blackjackEngine.getNpcSeats()[seatIndex];
    return s ? { npcName: s.name, occupied: s.occupied } : null;
  }
  if (game === 'roulette') {
    const s = rouletteEngine.getNpcSeats()[seatIndex];
    return s ? { npcName: s.name, occupied: s.occupied } : null;
  }
  if (game === 'slots') {
    const s = casinoWorld?.getSlotsNpcSeats()[seatIndex];
    return s ? { npcName: s.npcName, occupied: s.occupied } : null;
  }
  if (game === 'plinko') {
    const s = casinoWorld?.getPlinkoNpcSeats()[seatIndex];
    return s ? { npcName: s.npcName, occupied: s.occupied } : null;
  }
  if (game === 'fishrun') {
    const s = casinoWorld?.getFishRunNpcSeats()[seatIndex];
    return s ? { npcName: s.npcName, occupied: s.occupied } : null;
  }
  if (game === 'mines') {
    const s = casinoWorld?.getMinesNpcSeats()[seatIndex];
    return s ? { npcName: s.npcName, occupied: s.occupied } : null;
  }
  if (game === 'golfdarts') {
    const s = casinoWorld?.getGolfDartsNpcSeats()[seatIndex];
    return s ? { npcName: s.npcName, occupied: s.occupied } : null;
  }
  if (game === 'boxes') {
    const s = casinoWorld?.getBoxesNpcSeats()[seatIndex];
    return s ? { npcName: s.npcName, occupied: s.occupied } : null;
  }
  if (game === 'dolphin') {
    const s = casinoWorld?.getDolphinNpcSeats()[seatIndex];
    return s ? { npcName: s.npcName, occupied: s.occupied } : null;
  }
  if (game === 'polartower') {
    const s = casinoWorld?.getPolarTowerNpcSeats()[seatIndex];
    return s ? { npcName: s.npcName, occupied: s.occupied } : null;
  }
  return null;
};

const handleChairAction = (chair: WorldChairTarget) => {
  const nextOccupied = !chair.occupied;
  let changed = false;

  if (chair.game === 'poker') {
    changed = pokerEngine.setSeatOccupied(chair.seatIndex, nextOccupied);
  } else if (chair.game === 'blackjack') {
    changed = blackjackEngine.setNpcOccupied(chair.seatIndex, nextOccupied);
  } else if (chair.game === 'roulette') {
    changed = rouletteEngine.setNpcOccupied(chair.seatIndex, nextOccupied);
    if (changed) {
      casinoWorld.syncRouletteNpcSeats(rouletteEngine.getNpcSeats());
      rouletteHud.refresh();
    }
  } else if (chair.game === 'slots') {
    changed = casinoWorld.setSlotsNpcOccupied(chair.seatIndex, nextOccupied);
    if (changed) slotsHud.refresh();
  } else if (chair.game === 'plinko') {
    changed = casinoWorld.setPlinkoNpcOccupied(chair.seatIndex, nextOccupied);
    if (changed) plinkoHud.refresh();
  } else if (chair.game === 'fishrun') {
    changed = casinoWorld.setFishRunNpcOccupied(chair.seatIndex, nextOccupied);
    if (changed) fishRunHud.refresh();
  } else if (chair.game === 'mines') {
    changed = casinoWorld.setMinesNpcOccupied(chair.seatIndex, nextOccupied);
    if (changed) minesHud.refresh();
  } else if (chair.game === 'golfdarts') {
    changed = casinoWorld.setGolfDartsNpcOccupied(chair.seatIndex, nextOccupied);
    if (changed) golfDartsHud.refresh();
  } else if (chair.game === 'boxes') {
    changed = casinoWorld.setBoxesNpcOccupied(chair.seatIndex, nextOccupied);
    if (changed) boxesHud.refresh();
  } else if (chair.game === 'dolphin') {
    changed = casinoWorld.setDolphinNpcOccupied(chair.seatIndex, nextOccupied);
    if (changed) dolphinCrashHud.refresh();
  } else if (chair.game === 'polartower') {
    changed = casinoWorld.setPolarTowerNpcOccupied(chair.seatIndex, nextOccupied);
    if (changed) polarTowerHud.refresh();
  }

  if (changed) {
    if (nextOccupied) sound.playChipBet();
    else sound.playFold();
  }
};

casinoWorld = new CasinoWorld(canvasRoot, sound, {
  onModeChange: handleModeChange,
  onProximityChange: handleProximityChange,
  onNearbyChairChange: handleNearbyChairChange,
  onChairAction: handleChairAction,
  resolveChairState,
  onSeatAnchorsUpdate: (anchors) => {
    pokerHud.updateSeatAnchors(anchors);
  },
  onSlotLeverPull: () => {
    slotsHud.triggerSpin();
  },
  onRouletteSpotClick: (spot, button) => {
    rouletteHud.handleSpotClick(spot, button);
  },
  onRouletteSpotHover: (spot) => {
    rouletteHud.handleSpotHover(spot);
  },
  onPlinkoDropClick: (dropXNorm) => {
    plinkoHud.triggerDrop(dropXNorm);
  },
  onPlinkoFrame: (dt) => {
    if (!plinkoEngine.hasActiveBalls()) return;
    const stepOut = plinkoEngine.step(dt);
    casinoWorld.syncPlinkoStep(
      plinkoEngine.getActiveBalls(),
      stepOut.pegHits,
      stepOut.landings
    );
    if (stepOut.landings.length > 0) {
      plinkoHud.handleLandings(stepOut.landings);
    }
  },
  onDolphinFrame: (dt) => {
    dolphinCrashHud.onFrame(dt);
  },
  onScratchProgress: (progress) => {
    scratchHud.handleScratchProgress(progress);
  },
  onMinesTileClick: (tileIndex) => {
    minesHud.handleTileClick(tileIndex);
  },
  onBoxesBoxClick: (boxIndex) => {
    boxesHud.handleBoxClick(boxIndex);
  },
  onPolarTowerTileClick: (floor, col) => {
    polarTowerHud.handleTileClick(floor, col);
  },
  initialPlayerProfile: economy.getLocalProfile(),
  onQualityChange: (preset, tier) => {
    const labels: Record<string, string> = {
      auto: `⚡ Auto (${tier === 'high' ? 'Alta' : tier === 'medium' ? 'Media' : 'Baja'})`,
      high: '✨ Alta',
      medium: '⚡ Media',
      low: '🚀 Baja',
    };
    exploreQualityBtn.textContent = labels[preset] ?? '⚡ Auto';
  },
  onFrame: (dt) => {
    multiplayerSim?.update(dt);
    if (onlineController) {
      onlineController.update(casinoWorld.getLocalPresenceSnapshot());
    }
  },
});

// Attach dual-mode EconomyManager to PokerEngine (routes all 12 games atomically)
pokerEngine.attachEconomy(economy, () => {
  const activity = worldModeToActivity(casinoWorld.getMode());
  return getActivityLabel(activity);
});

multiplayerSim = new LocalMultiplayerSimulator(
  economy,
  casinoWorld.getRemotePlayersManager()
);

onlineController = new OnlineMultiplayerController(
  economy,
  casinoWorld.getRemotePlayersManager(),
  multiplayerSim
);

sharedTableManager = new SharedTableManager(
  economy,
  onlineController,
  casinoWorld.getRemotePlayersManager()
);

pokerHud.setSharedSession(sharedTableManager.poker);
blackjackHud.setSharedSession(sharedTableManager.blackjack);

sharedTableManager.poker.subscribe((view, event) => {
  if (!view || !sharedTableManager?.poker.isActive()) return;
  casinoWorld.syncSharedPokerState(view, sharedTableManager.poker.getLocalPlayerId(), event);
});

new MultiplayerHud(multiplayerHudRoot, exploreRoomBtn, economy, multiplayerSim, onlineController, {
  onEconomyChange: () => {
    casinoWorld.setLocalPlayerProfile(economy.getLocalProfile());
    refreshAllHuds();
  },
});

exploreQualityBtn.addEventListener('click', () => {
  casinoWorld.cycleQualityPreset();
});

// Build initial 3D Plinko pyramid layout
syncPlinkoLayout3D();

// Decoupled subscription: sync shared bankroll & 3D poker table
pokerEngine.subscribe((state, event) => {
  syncExploreHud();
  if (!sharedTableManager?.poker.isActive()) {
    casinoWorld.syncPokerState(state, event);
  }
});

interactPrompt.addEventListener('click', () => {
  casinoWorld.interactWithActiveZone();
});

chairPrompt.addEventListener('click', () => {
  casinoWorld.interactWithNearbyChair();
});

exploreMuteBtn.addEventListener('click', () => {
  sound.unlock();
  sound.toggleMute();
  refreshAllHuds();
});

bindUtilityGroup(exploreHud);

// Detect touch capability reliably across mobile browsers & tablets
const markTouchDevice = () => {
  document.body.classList.add('is-touch-device');
};
if (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) {
  markTouchDevice();
}
window.addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType === 'touch') {
      markTouchDevice();
    }
  },
  { passive: true }
);

// Virtual touch joystick with dedicated pointerId (supports multi-touch camera drag simultaneously)
let joyPointerId: number | null = null;
let joyCenterX = 0;
let joyCenterY = 0;
const joyMaxR = 36;

const updateJoystickFromEvent = (e: PointerEvent) => {
  const dx = e.clientX - joyCenterX;
  const dy = e.clientY - joyCenterY;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, joyMaxR);
  const angle = Math.atan2(dy, dx);
  const kx = Math.cos(angle) * clamped;
  const ky = Math.sin(angle) * clamped;

  joystickKnob.style.transform = `translate(${kx}px, ${ky}px)`;
  casinoWorld.setTouchMove(kx / joyMaxR, -ky / joyMaxR);
};

touchJoystick.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  if (joyPointerId !== null) return;
  sound.unlock();
  joyPointerId = e.pointerId;
  const rect = touchJoystick.getBoundingClientRect();
  joyCenterX = rect.left + rect.width / 2;
  joyCenterY = rect.top + rect.height / 2;
  touchJoystick.setPointerCapture(e.pointerId);
  updateJoystickFromEvent(e);
});

touchJoystick.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyPointerId) return;
  e.stopPropagation();
  updateJoystickFromEvent(e);
});

const resetJoystick = (e?: PointerEvent) => {
  if (e && e.pointerId !== joyPointerId) return;
  joyPointerId = null;
  joystickKnob.style.transform = 'translate(0px, 0px)';
  casinoWorld.setTouchMove(0, 0);
};
touchJoystick.addEventListener('pointerup', resetJoystick);
touchJoystick.addEventListener('pointercancel', resetJoystick);
window.addEventListener('blur', () => resetJoystick());

syncExploreHud();
