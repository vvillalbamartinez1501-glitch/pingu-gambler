import './style.css';
import { SoundEngine } from './audio/soundEngine';
import { BlackjackEngine } from './blackjack/blackjackEngine';
import { PlinkoEngine } from './plinko/plinkoEngine';
import { PokerEngine } from './poker/engine';
import { RouletteEngine } from './roulette/rouletteEngine';
import { SlotsEngine } from './slots/slotsEngine';
import { BlackjackHud } from './ui/blackjackHud';
import { PlinkoHud } from './ui/plinkoHud';
import { PokerHud } from './ui/pokerHud';
import { RouletteHud } from './ui/rouletteHud';
import { SlotsHud } from './ui/slotsHud';
import { CasinoWorld } from './world3d/casinoWorld';
import { InteractZone, WorldMode } from './world3d/types';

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
          <span>🐟</span>
          <span id="explore-chips-value">1.000</span>
        </div>
        <button class="icon-btn" id="explore-mute-btn" title="Sonido" aria-label="Sonido">🔊</button>
      </div>
    </header>

    <div class="explore-center-prompts">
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
        <span>Póker · Slots · Blackjack · Ruleta · Plinko</span>
      </div>
    </div>
  </div>

  <div id="poker-overlay" class="poker-overlay" aria-hidden="true"></div>
  <div id="slots-overlay" class="poker-overlay slots-overlay" aria-hidden="true"></div>
  <div id="blackjack-overlay" class="poker-overlay blackjack-overlay" aria-hidden="true"></div>
  <div id="roulette-overlay" class="poker-overlay roulette-overlay" aria-hidden="true"></div>
  <div id="plinko-overlay" class="poker-overlay plinko-overlay" aria-hidden="true"></div>
`;

const canvasRoot = document.getElementById('world-canvas-root')!;
const exploreHud = document.getElementById('explore-hud')!;
const pokerOverlay = document.getElementById('poker-overlay')!;
const slotsOverlay = document.getElementById('slots-overlay')!;
const blackjackOverlay = document.getElementById('blackjack-overlay')!;
const rouletteOverlay = document.getElementById('roulette-overlay')!;
const plinkoOverlay = document.getElementById('plinko-overlay')!;
const interactPrompt = document.getElementById('zone-interact-prompt') as HTMLButtonElement;
const interactLabel = document.getElementById('zone-interact-label')!;
const exploreMuteBtn = document.getElementById('explore-mute-btn') as HTMLButtonElement;
const exploreChipsValue = document.getElementById('explore-chips-value')!;
const touchJoystick = document.getElementById('touch-joystick')!;
const joystickKnob = document.getElementById('joystick-knob')!;

const sound = new SoundEngine();
const pokerEngine = new PokerEngine(true);
const slotsEngine = new SlotsEngine();
const blackjackEngine = new BlackjackEngine();
const rouletteEngine = new RouletteEngine();
const plinkoEngine = new PlinkoEngine();

const syncExploreHud = () => {
  exploreChipsValue.textContent = pokerEngine.getHumanChips().toLocaleString('es-ES');
  exploreMuteBtn.textContent = sound.isMuted() ? '🔇' : '🔊';
};

const unlockAudioOnce = () => {
  sound.unlock();
};
window.addEventListener('pointerdown', unlockAudioOnce, { once: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true });

let casinoWorld: CasinoWorld;

const refreshAllHuds = () => {
  syncExploreHud();
  pokerHud.refresh();
  slotsHud.refresh();
  blackjackHud.refresh();
  rouletteHud.refresh();
  plinkoHud.refresh();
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
});

const hideAllGameOverlays = () => {
  for (const ov of [pokerOverlay, slotsOverlay, blackjackOverlay, rouletteOverlay, plinkoOverlay]) {
    ov.classList.remove('is-visible');
    ov.setAttribute('aria-hidden', 'true');
  }
  pokerHud.setActive(false);
  slotsHud.setActive(false);
  blackjackHud.setActive(false);
  rouletteHud.setActive(false);
  plinkoHud.setActive(false);
};

const handleModeChange = (mode: WorldMode) => {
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
    mode === 'transition_to_explore'
  ) {
    exploreHud.classList.remove('is-visible');
    interactPrompt.hidden = true;
    hideAllGameOverlays();
  } else if (mode === 'poker') {
    exploreHud.classList.remove('is-visible');
    hideAllGameOverlays();
    pokerOverlay.classList.add('is-visible');
    pokerOverlay.setAttribute('aria-hidden', 'false');
    pokerHud.setActive(true);
    casinoWorld.syncPokerState(pokerEngine.getState());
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
  } else {
    interactPrompt.hidden = true;
  }
};

casinoWorld = new CasinoWorld(canvasRoot, sound, {
  onModeChange: handleModeChange,
  onProximityChange: handleProximityChange,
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
});

// Build initial 3D Plinko pyramid layout
syncPlinkoLayout3D();

// Decoupled subscription: sync shared bankroll & 3D poker table
pokerEngine.subscribe((state, event) => {
  syncExploreHud();
  casinoWorld.syncPokerState(state, event);
});

interactPrompt.addEventListener('click', () => {
  casinoWorld.interactWithActiveZone();
});

exploreMuteBtn.addEventListener('click', () => {
  sound.unlock();
  sound.toggleMute();
  refreshAllHuds();
});

// Minimal virtual touch joystick (visible only on coarse/touch devices via CSS)
let joyActive = false;
let joyCenterX = 0;
let joyCenterY = 0;
const joyMaxR = 36;

touchJoystick.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  sound.unlock();
  joyActive = true;
  const rect = touchJoystick.getBoundingClientRect();
  joyCenterX = rect.left + rect.width / 2;
  joyCenterY = rect.top + rect.height / 2;
  touchJoystick.setPointerCapture(e.pointerId);
});

touchJoystick.addEventListener('pointermove', (e) => {
  if (!joyActive) return;
  const dx = e.clientX - joyCenterX;
  const dy = e.clientY - joyCenterY;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, joyMaxR);
  const angle = Math.atan2(dy, dx);
  const kx = Math.cos(angle) * clamped;
  const ky = Math.sin(angle) * clamped;

  joystickKnob.style.transform = `translate(${kx}px, ${ky}px)`;
  casinoWorld.setTouchMove(kx / joyMaxR, -ky / joyMaxR);
});

const resetJoystick = () => {
  joyActive = false;
  joystickKnob.style.transform = 'translate(0px, 0px)';
  casinoWorld.setTouchMove(0, 0);
};
touchJoystick.addEventListener('pointerup', resetJoystick);
touchJoystick.addEventListener('pointercancel', resetJoystick);

syncExploreHud();
