import './style.css';
import { SoundEngine } from './audio/soundEngine';
import { PokerEngine } from './poker/engine';
import { PokerHud } from './ui/pokerHud';
import { CasinoWorld } from './world3d/casinoWorld';
import { WorldMode } from './world3d/types';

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
      <button id="poker-interact-prompt" class="interact-prompt" type="button" hidden>
        <kbd>E</kbd>
        <span>Sentarse a jugar al Póker</span>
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
        <span>Acércate a la mesa central para jugar</span>
      </div>
    </div>
  </div>

  <div id="poker-overlay" class="poker-overlay" aria-hidden="true"></div>
`;

const canvasRoot = document.getElementById('world-canvas-root')!;
const exploreHud = document.getElementById('explore-hud')!;
const pokerOverlay = document.getElementById('poker-overlay')!;
const interactPrompt = document.getElementById('poker-interact-prompt') as HTMLButtonElement;
const exploreMuteBtn = document.getElementById('explore-mute-btn') as HTMLButtonElement;
const exploreChipsValue = document.getElementById('explore-chips-value')!;
const touchJoystick = document.getElementById('touch-joystick')!;
const joystickKnob = document.getElementById('joystick-knob')!;

const sound = new SoundEngine();
const engine = new PokerEngine(true);

const syncExploreHud = () => {
  const human = engine.getState().players[0];
  if (human) {
    exploreChipsValue.textContent = human.chips.toLocaleString('es-ES');
  }
  exploreMuteBtn.textContent = sound.isMuted() ? '🔇' : '🔊';
};

// Unlock Web Audio on first user interaction
const unlockAudioOnce = () => {
  sound.unlock();
};
window.addEventListener('pointerdown', unlockAudioOnce, { once: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true });

let casinoWorld: CasinoWorld;

const pokerHud = new PokerHud(pokerOverlay, engine, sound, {
  onStandUp: () => {
    casinoWorld.standUpFromPokerTable();
  },
  onSoundToggle: () => {
    syncExploreHud();
  },
});

const handleModeChange = (mode: WorldMode) => {
  if (mode === 'explore') {
    exploreHud.classList.add('is-visible');
    pokerOverlay.classList.remove('is-visible');
    pokerOverlay.setAttribute('aria-hidden', 'true');
    pokerHud.setActive(false);
    syncExploreHud();
  } else if (mode === 'transition_to_poker' || mode === 'transition_to_explore') {
    exploreHud.classList.remove('is-visible');
    pokerOverlay.classList.remove('is-visible');
    interactPrompt.hidden = true;
    pokerHud.setActive(false);
  } else if (mode === 'poker') {
    exploreHud.classList.remove('is-visible');
    pokerOverlay.classList.add('is-visible');
    pokerOverlay.setAttribute('aria-hidden', 'false');
    pokerHud.setActive(true);
    casinoWorld.syncPokerState(engine.getState());
  }
};

casinoWorld = new CasinoWorld(canvasRoot, sound, {
  onModeChange: handleModeChange,
  onProximityChange: (near) => {
    interactPrompt.hidden = !near;
  },
  onSeatAnchorsUpdate: (anchors) => {
    pokerHud.updateSeatAnchors(anchors);
  },
});

// Decoupled subscription: forward PokerEngine state & events directly to the 3D table
engine.subscribe((state, event) => {
  syncExploreHud();
  casinoWorld.syncPokerState(state, event);
});

interactPrompt.addEventListener('click', () => {
  casinoWorld.sitAtPokerTable();
});

exploreMuteBtn.addEventListener('click', () => {
  sound.unlock();
  sound.toggleMute();
  syncExploreHud();
  pokerHud.refresh();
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
