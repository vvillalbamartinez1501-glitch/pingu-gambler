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
          <span>🐟</span>
          <span id="explore-chips-value">1.000</span>
        </div>
        <button class="quality-pill-btn" id="explore-quality-btn" title="Calidad gráfica (Auto se adapta a tu PC)" aria-label="Calidad gráfica">⚡ Auto</button>
        <button class="icon-btn" id="explore-mute-btn" title="Sonido" aria-label="Sonido">🔊</button>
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
const chairPrompt = document.getElementById('chair-interact-prompt') as HTMLButtonElement;
const chairLabel = document.getElementById('chair-interact-label')!;
const exploreQualityBtn = document.getElementById('explore-quality-btn') as HTMLButtonElement;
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
    chairPrompt.hidden = true;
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
  onQualityChange: (preset, tier) => {
    const labels: Record<string, string> = {
      auto: `⚡ Auto (${tier === 'high' ? 'Alta' : tier === 'medium' ? 'Media' : 'Baja'})`,
      high: '✨ Alta',
      medium: '⚡ Media',
      low: '🚀 Baja',
    };
    exploreQualityBtn.textContent = labels[preset] ?? '⚡ Auto';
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
  casinoWorld.syncPokerState(state, event);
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
