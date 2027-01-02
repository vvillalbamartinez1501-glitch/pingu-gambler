import { SoundEngine } from '../audio/soundEngine';
import {
  classifyCrashTier,
  DOLPHIN_MAX_AUTO_CASHOUT,
  DOLPHIN_MIN_AUTO_CASHOUT,
  DOLPHIN_MIN_BET,
  DOLPHIN_QUICK_BETS,
  DolphinCrashEngine,
  DolphinCrashState,
} from '../dolphin/dolphinCrashEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { NpcSeatInfo } from '../world3d/types';
import { bindUtilityGroup, renderUtilityGroup } from './clubMenu';
import {
  bindNpcSeatsEvents,
  renderNpcSeatsButton,
  renderNpcSeatsModal,
} from './npcSeatPanel';

const FISH_CHIP_SVG = `
  <svg class="fish-chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" fill="#132c3d" stroke="#f5b841" stroke-width="1.8"/>
    <circle cx="12" cy="12" r="7.5" fill="none" stroke="#f5b841" stroke-width="0.9" stroke-dasharray="2.5 2"/>
    <path d="M7.5 12 C9.5 9.2 13.5 9.2 15.8 12 C13.5 14.8 9.5 14.8 7.5 12 Z" fill="#fbbf24"/>
    <polygon points="15.2,12 18.2,9.8 18.2,14.2" fill="#f59e0b"/>
    <circle cx="10.3" cy="11.5" r="0.85" fill="#081521"/>
  </svg>
`;

export interface DolphinCrashHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onCashOut3D: (multiplier: number) => void;
  onCrash3D: (crashPoint: number) => void;
  onSyncVisual3D: (state: DolphinCrashState) => void;
  getNpcSeats?: () => NpcSeatInfo[];
  onSetNpcOccupied?: (seatIndex: number, occupied: boolean) => boolean;
}

export class DolphinCrashHud {
  private readonly root: HTMLElement;
  private readonly engine: DolphinCrashEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: DolphinCrashHudCallbacks;

  private active = false;
  private showRules = false;
  private showNpcModal = false;
  private bannerText = 'Fija tu apuesta (y Auto Cash-Out opcional) y pulsa Apostar o Espacio';
  private bannerTier: 'idle' | 'success' | 'danger' | 'warn' = 'idle';

  // Cached DOM refs for 60fps updates without full re-render
  private multValueEl: HTMLElement | null = null;
  private multSubEl: HTMLElement | null = null;
  private multBoxEl: HTMLElement | null = null;
  private cashoutBtnEl: HTMLButtonElement | null = null;
  private countdownFillEl: HTMLElement | null = null;

  constructor(
    root: HTMLElement,
    engine: DolphinCrashEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: DolphinCrashHudCallbacks
  ) {
    this.root = root;
    this.engine = engine;
    this.pokerEngine = pokerEngine;
    this.sound = sound;
    this.callbacks = callbacks;

    this.bindShortcuts();
    this.render();
  }

  public isActive(): boolean {
    return this.active;
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
    if (!isActive) {
      this.showRules = false;
      this.showNpcModal = false;
    } else {
      this.callbacks.onSyncVisual3D(this.engine.getState());
      this.render();
    }
  }

  public refresh(): void {
    this.render();
  }

  /** Called every animation frame by CasinoWorld / main.ts */
  public onFrame(dt: number): void {
    // Only tick the engine when the player is at the Dolphin Crash bay or a round is running
    if (!this.active && this.engine.getPhase() === 'betting') {
      return;
    }

    const tick = this.engine.tick(dt);
    this.callbacks.onSyncVisual3D(tick.state);

    let needsFullRender = false;

    if (tick.roundStarted) {
      this.bannerText = tick.state.hasActiveBet
        ? '¡Delfín en marcha! Pulsa Retirar (Espacio) antes del crash'
        : 'Ronda en curso (modo espectador) · Espera a la siguiente ventana de apuestas';
      this.bannerTier = 'idle';
      needsFullRender = true;
    }

    if (tick.autoCashOut) {
      this.pokerEngine.adjustHumanChips(tick.autoCashOut.payout);
      this.callbacks.onCashOut3D(tick.autoCashOut.multiplier);
      this.bannerText = `¡AUTO CASH-OUT ×${tick.autoCashOut.multiplier.toFixed(2)}! +${tick.autoCashOut.payout.toLocaleString('es-ES')} 🐟 (el delfín sigue nadando...)`;
      this.bannerTier = 'success';
      needsFullRender = true;
    }

    if (tick.crashed) {
      this.callbacks.onCrash3D(tick.crashed.crashPoint);
      if (tick.crashed.hadCashedOut) {
        const s = tick.state;
        this.bannerText = `¡CRASHED @ ${tick.crashed.crashPoint.toFixed(2)}x! Tú cobraste a ×${(s.cashOutMultiplier ?? 1).toFixed(2)} (+${s.cashOutPayout.toLocaleString('es-ES')} 🐟)`;
        this.bannerTier = 'success';
      } else if (tick.crashed.lostBet > 0) {
        this.bannerText = `¡CRASHED @ ${tick.crashed.crashPoint.toFixed(2)}x! Apuesta de ${tick.crashed.lostBet.toLocaleString('es-ES')} 🐟 perdida`;
        this.bannerTier = 'danger';
      } else {
        this.bannerText = `Ronda finalizada en ${tick.crashed.crashPoint.toFixed(2)}x · Prepárate para apostar`;
        this.bannerTier = 'idle';
      }
      needsFullRender = true;
    }

    if (tick.returnedToBetting) {
      this.bannerText = 'Ventana de apuestas abierta · Pulsa Apostar (Espacio) para lanzar';
      this.bannerTier = 'idle';
      needsFullRender = true;
    }

    if (this.active) {
      if (needsFullRender) {
        this.render();
      } else {
        this.updateLiveDisplay(tick.state);
      }
    }
  }

  private tryStandUp(): void {
    if (this.engine.hasUnresolvedBet()) {
      this.bannerText = 'Tienes una apuesta activa: pulsa Retirar (Espacio) antes de levantarte';
      this.bannerTier = 'warn';
      this.sound.playFold();
      this.render();
      return;
    }
    this.callbacks.onStandUp();
  }

  public handlePrimaryAction(): void {
    if (!this.active || this.showRules || this.showNpcModal) return;
    this.sound.unlock();

    const state = this.engine.getState();

    // Case 1: Running with active un-cashed bet -> CASH OUT!
    if (this.engine.canCashOut()) {
      const res = this.engine.cashOut();
      if (!res) return;
      this.pokerEngine.adjustHumanChips(res.payout);
      this.callbacks.onCashOut3D(res.multiplier);
      this.bannerText = `¡RETIRADO A ×${res.multiplier.toFixed(2)}! +${res.payout.toLocaleString('es-ES')} 🐟 (siguiendo hasta el crash...)`;
      this.bannerTier = 'success';
      this.render();
      return;
    }

    // Case 2: Betting phase -> Place bet & launch immediately
    if (state.phase === 'betting') {
      const chips = this.pokerEngine.getHumanChips();
      const placed = this.engine.placeBetAndStart(chips, { immediate: true });
      if (!placed) {
        this.bannerText = 'Saldo insuficiente — ajusta la apuesta o recarga peces dorados';
        this.bannerTier = 'danger';
        this.render();
        return;
      }

      this.pokerEngine.adjustHumanChips(-placed.cost);
      this.sound.playChipBet();
      const nextState = this.engine.getState();
      this.callbacks.onSyncVisual3D(nextState);
      this.bannerText = nextState.autoCashOutEnabled
        ? `¡Delfín lanzado! Auto Cash-Out en ×${nextState.autoCashOutTarget.toFixed(2)} · Espacio para retirar antes`
        : '¡Delfín lanzado! Pulsa Retirar (Espacio) antes de la inmersión';
      this.bannerTier = 'idle';
      this.render();
    }
  }

  private bindShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if (e.key === 'Escape') {
        e.preventDefault();
        if (this.showRules) {
          this.showRules = false;
          this.render();
          return;
        }
        if (this.showNpcModal) {
          this.showNpcModal = false;
          this.render();
          return;
        }
        if (isEditingInput) {
          (target as HTMLElement).blur();
          return;
        }
        this.tryStandUp();
        return;
      }

      if (this.showRules || this.showNpcModal || isEditingInput) return;

      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        this.handlePrimaryAction();
      } else if (e.key === '+' || e.key === '=') {
        if (this.engine.getPhase() === 'betting') {
          this.engine.adjustBet(10, this.pokerEngine.getHumanChips());
          this.render();
        }
      } else if (e.key === '-') {
        if (this.engine.getPhase() === 'betting') {
          this.engine.adjustBet(-10, this.pokerEngine.getHumanChips());
          this.render();
        }
      }
    });
  }

  private updateLiveDisplay(state: DolphinCrashState): void {
    if (this.multValueEl && this.multBoxEl) {
      if (state.phase === 'crashed') {
        const pt = state.revealedCrashPoint ?? state.multiplier;
        this.multValueEl.textContent = `${pt.toFixed(2)}x`;
        this.multBoxEl.dataset.state = 'crashed';
        if (this.multSubEl) {
          this.multSubEl.textContent = `CRASHED @ ${pt.toFixed(2)}x`;
        }
      } else if (state.phase === 'running') {
        this.multValueEl.textContent = `${state.multiplier.toFixed(2)}x`;
        const tier = classifyCrashTier(state.multiplier);
        this.multBoxEl.dataset.state = state.cashedOut ? 'cashed' : tier;
        if (this.multSubEl) {
          this.multSubEl.textContent = state.cashedOut
            ? `COBRADO ×${(state.cashOutMultiplier ?? 1).toFixed(2)} · +${state.cashOutPayout.toLocaleString('es-ES')} 🐟`
            : state.hasActiveBet
            ? `BOTE ACTUAL: ${Math.floor(state.activeBet * state.multiplier).toLocaleString('es-ES')} 🐟`
            : 'EN CURSO · ESPECTADOR';
        }
      } else {
        this.multValueEl.textContent = `${state.countdownRemaining.toFixed(1)}s`;
        this.multBoxEl.dataset.state = 'betting';
        if (this.multSubEl) {
          this.multSubEl.textContent = 'PRÓXIMA INMERSIÓN · HAZ TU APUESTA';
        }
      }
    }

    if (this.cashoutBtnEl && state.phase === 'running' && state.hasActiveBet && !state.cashedOut) {
      const livePayout = Math.floor(state.activeBet * state.multiplier);
      this.cashoutBtnEl.textContent = `Retirar +${livePayout.toLocaleString('es-ES')} 🐟 (Espacio)`;
    }

    if (this.countdownFillEl && state.phase === 'betting') {
      const pct = Math.max(0, Math.min(100, (state.countdownRemaining / 5.0) * 100));
      this.countdownFillEl.style.width = `${pct.toFixed(1)}%`;
    }
  }

  private render(): void {
    const state = this.engine.getState();
    const chips = this.pokerEngine.getHumanChips();
    const npcSeats = this.callbacks.getNpcSeats?.() ?? [];
    const isBetting = state.phase === 'betting';
    const isRunning = state.phase === 'running';
    const isCrashed = state.phase === 'crashed';
    const canCashOut = this.engine.canCashOut();
    const livePayout = Math.floor(state.activeBet * state.multiplier);
    const multTier = isCrashed
      ? 'crashed'
      : isBetting
      ? 'betting'
      : state.cashedOut
      ? 'cashed'
      : classifyCrashTier(state.multiplier);

    const historyHtml = state.history
      .slice(0, 12)
      .map(
        (h) => `
          <span class="dolphin-hist-pill tier-${h.tier} ${h.cashedOutAt ? 'is-won' : ''}" title="${
            h.cashedOutAt
              ? `Crash @ ${h.crashPoint.toFixed(2)}x · Cobraste a ${h.cashedOutAt.toFixed(2)}x`
              : `Crash @ ${h.crashPoint.toFixed(2)}x`
          }">
            ${h.crashPoint.toFixed(2)}x${h.cashedOutAt ? ' ✓' : ''}
          </span>
        `
      )
      .join('');

    const multMainText = isBetting
      ? `${state.countdownRemaining.toFixed(1)}s`
      : `${(isCrashed ? state.revealedCrashPoint ?? state.multiplier : state.multiplier).toFixed(2)}x`;

    const multSubText = isCrashed
      ? `CRASHED @ ${(state.revealedCrashPoint ?? state.multiplier).toFixed(2)}x`
      : isBetting
      ? 'PRÓXIMA INMERSIÓN · HAZ TU APUESTA'
      : state.cashedOut
      ? `COBRADO ×${(state.cashOutMultiplier ?? 1).toFixed(2)} · +${state.cashOutPayout.toLocaleString('es-ES')} 🐟`
      : state.hasActiveBet
      ? `BOTE ACTUAL: ${livePayout.toLocaleString('es-ES')} 🐟`
      : 'EN CURSO · ESPECTADOR';

    this.root.innerHTML = `
      <div class="poker-hud-shell dolphin-hud-shell">
        <header class="top-hud">
          <div class="brand-pill">
            <span class="brand-crest">🐬</span>
            <div class="brand-text">
              <span class="brand-title">DOLPHIN CRASH</span>
              <span class="brand-sub">Glacial Dive · Tiempo Real</span>
            </div>
          </div>

          <div class="hud-actions">
            <div class="wins-pill" title="Tus peces dorados">
              ${FISH_CHIP_SVG}
              <span>${chips.toLocaleString('es-ES')}</span>
            </div>
            ${
              chips < DOLPHIN_MIN_BET && isBetting
                ? `<button class="btn btn-gold" id="dc-refill-btn" type="button">+${STARTING_CHIPS}</button>`
                : ''
            }
            ${renderUtilityGroup(`
              ${renderNpcSeatsButton(npcSeats, this.showNpcModal)}
              <button class="icon-btn" id="dc-rules-btn" title="Reglas" aria-label="Reglas">?</button>
              <button class="icon-btn" id="dc-mute-btn" title="Sonido" aria-label="Sonido">${
                this.sound.isMuted() ? '🔇' : '🔊'
              }</button>
            `)}
            <button class="standup-btn" id="dc-standup-btn" type="button" title="Volver al salón (Esc)">← <span class="pg-hide-mobile">Levantarse</span></button>
          </div>
        </header>

        <div class="dolphin-history-strip" aria-label="Historial reciente de crash">
          <span class="dolphin-hist-label">Historial</span>
          <div class="dolphin-hist-items">${historyHtml}</div>
        </div>

        <div class="dolphin-stage-overlay">
          <div class="dolphin-multiplier-box" id="dc-mult-box" data-state="${multTier}">
            <div class="dolphin-mult-value" id="dc-mult-value">${multMainText}</div>
            <div class="dolphin-mult-sub" id="dc-mult-sub">${multSubText}</div>
            ${
              isBetting
                ? `<div class="dolphin-countdown-bar"><div class="dolphin-countdown-fill" id="dc-countdown-fill" style="width:${Math.max(
                    0,
                    Math.min(100, (state.countdownRemaining / 5.0) * 100)
                  ).toFixed(1)}%"></div></div>`
                : ''
            }
          </div>
        </div>

        <div class="dolphin-bottom-dock">
          <div class="dolphin-status-banner tier-${this.bannerTier}">
            ${this.bannerText}
          </div>

          <div class="dolphin-controls-card">
            <div class="dolphin-control-group">
              <span class="dolphin-group-label">Apuesta</span>
              <div class="dolphin-bet-row">
                <button class="slot-step-btn" id="dc-bet-minus" type="button" ${
                  !isBetting ? 'disabled' : ''
                }>−</button>
                <input
                  id="dc-bet-input"
                  class="dolphin-num-input"
                  type="number"
                  min="${DOLPHIN_MIN_BET}"
                  max="${Math.max(DOLPHIN_MIN_BET, chips)}"
                  step="10"
                  value="${state.bet}"
                  ${!isBetting ? 'disabled' : ''}
                  aria-label="Cantidad de apuesta"
                />
                <button class="slot-step-btn" id="dc-bet-plus" type="button" ${
                  !isBetting ? 'disabled' : ''
                }>+</button>
              </div>
              <div class="dolphin-quick-row">
                ${DOLPHIN_QUICK_BETS.map(
                  (q) => `
                    <button
                      class="dolphin-quick-btn ${state.bet === q ? 'is-active' : ''}"
                      data-quick-bet="${q}"
                      type="button"
                      ${!isBetting || chips < q ? 'disabled' : ''}
                    >${q}</button>
                  `
                ).join('')}
                <button
                  class="dolphin-quick-btn"
                  id="dc-bet-max"
                  type="button"
                  ${!isBetting || chips < DOLPHIN_MIN_BET ? 'disabled' : ''}
                >Max</button>
              </div>
            </div>

            <div class="dolphin-control-group dolphin-auto-group">
              <label class="dolphin-auto-toggle">
                <input
                  type="checkbox"
                  id="dc-auto-toggle"
                  ${state.autoCashOutEnabled ? 'checked' : ''}
                  ${!isBetting ? 'disabled' : ''}
                />
                <span>Auto Cash-Out</span>
              </label>
              <div class="dolphin-auto-row">
                <input
                  id="dc-auto-input"
                  class="dolphin-num-input dolphin-auto-input"
                  type="number"
                  min="${DOLPHIN_MIN_AUTO_CASHOUT}"
                  max="${DOLPHIN_MAX_AUTO_CASHOUT}"
                  step="0.1"
                  value="${state.autoCashOutTarget.toFixed(2)}"
                  ${!isBetting ? 'disabled' : ''}
                  aria-label="Multiplicador de Auto Cash-Out"
                />
                <span class="dolphin-auto-suffix">×</span>
              </div>
            </div>

            <div class="dolphin-action-col">
              ${
                canCashOut
                  ? `<button class="dolphin-primary-btn is-cashout" id="dc-primary-btn" type="button">Retirar +${livePayout.toLocaleString('es-ES')} 🐟 (Espacio)</button>`
                  : isBetting
                  ? `<button class="dolphin-primary-btn is-bet" id="dc-primary-btn" type="button" ${
                      chips < state.bet ? 'disabled' : ''
                    }>Apostar y Nadar (Espacio)</button>`
                  : isRunning && state.cashedOut
                  ? `<button class="dolphin-primary-btn is-cashed" id="dc-primary-btn" type="button" disabled>¡Cobrado ×${(
                      state.cashOutMultiplier ?? 1
                    ).toFixed(2)}!</button>`
                  : isRunning
                  ? `<button class="dolphin-primary-btn is-spectate" id="dc-primary-btn" type="button" disabled>Nadando en vivo...</button>`
                  : `<button class="dolphin-primary-btn is-crashed" id="dc-primary-btn" type="button" disabled>CRASHED @ ${(
                      state.revealedCrashPoint ?? state.multiplier
                    ).toFixed(2)}x</button>`
              }
            </div>
          </div>
        </div>

        ${
          this.showRules
            ? `
          <div class="rules-modal-backdrop" id="dc-rules-backdrop">
            <div class="rules-modal">
              <h3>🐬 Reglas · Dolphin Crash (Glacial Dive)</h3>
              <ul>
                <li><strong>Tiempo real:</strong> Al iniciar la ronda, el delfín 3D acelera bajo el hielo y el multiplicador sube de forma continua y exponencial (<code>1.00x → 1.50x → 3.20x...</code>).</li>
                <li><strong>Retirada (Cash Out):</strong> Pulsa <code>Espacio</code> o <strong>Retirar</strong> en cualquier instante antes de la inmersión final para cobrar <code>Math.floor(apuesta × multiplicador)</code>. El delfín seguirá nadando hasta su punto de crash para que veas hasta dónde habría llegado.</li>
                <li><strong>Auto Cash-Out:</strong> Activa un multiplicador objetivo (ej. <code>2.00x</code>) para cobrar automáticamente si el delfín lo alcanza antes del crash.</li>
                <li><strong>Momento Crash:</strong> Si el delfín se sumerge antes de que te retires, el multiplicador se congela en rojo y se pierde la apuesta de la ronda.</li>
              </ul>
              <button class="hud-btn" id="dc-rules-close" type="button">Entendido</button>
            </div>
          </div>
        `
            : ''
        }

        ${renderNpcSeatsModal('Dolphin Crash', npcSeats, this.showNpcModal)}
      </div>
    `;

    // Cache live elements for 60fps updates
    this.multValueEl = this.root.querySelector('#dc-mult-value');
    this.multSubEl = this.root.querySelector('#dc-mult-sub');
    this.multBoxEl = this.root.querySelector('#dc-mult-box');
    this.cashoutBtnEl = canCashOut ? this.root.querySelector('#dc-primary-btn') : null;
    this.countdownFillEl = this.root.querySelector('#dc-countdown-fill');

    this.bindEvents();
    bindUtilityGroup(this.root);
  }

  private bindEvents(): void {
    this.root.querySelector('#dc-standup-btn')?.addEventListener('click', () => {
      this.tryStandUp();
    });

    this.root.querySelector('#dc-mute-btn')?.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.toggleMute();
      this.callbacks.onSoundToggle();
    });

    this.root.querySelector('#dc-rules-btn')?.addEventListener('click', () => {
      this.showRules = true;
      this.render();
    });

    this.root.querySelector('#dc-rules-close')?.addEventListener('click', () => {
      this.showRules = false;
      this.render();
    });

    this.root.querySelector('#dc-rules-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.showRules = false;
        this.render();
      }
    });

    this.root.querySelector('#dc-refill-btn')?.addEventListener('click', () => {
      this.pokerEngine.rebuyHuman(STARTING_CHIPS);
      this.sound.playWin();
      this.bannerText = `¡Saldo recargado a ${STARTING_CHIPS.toLocaleString('es-ES')} 🐟!`;
      this.bannerTier = 'success';
      this.render();
    });

    this.root.querySelector('#dc-bet-minus')?.addEventListener('click', () => {
      this.engine.adjustBet(-10, this.pokerEngine.getHumanChips());
      this.render();
    });

    this.root.querySelector('#dc-bet-plus')?.addEventListener('click', () => {
      this.engine.adjustBet(10, this.pokerEngine.getHumanChips());
      this.render();
    });

    this.root.querySelector('#dc-bet-max')?.addEventListener('click', () => {
      this.engine.setBet(this.pokerEngine.getHumanChips(), this.pokerEngine.getHumanChips());
      this.render();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-quick-bet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.quickBet);
        this.engine.setBet(val, this.pokerEngine.getHumanChips());
        this.render();
      });
    });

    const betInput = this.root.querySelector<HTMLInputElement>('#dc-bet-input');
    betInput?.addEventListener('change', () => {
      const val = Number(betInput.value);
      this.engine.setBet(val, this.pokerEngine.getHumanChips());
      this.render();
    });

    const autoToggle = this.root.querySelector<HTMLInputElement>('#dc-auto-toggle');
    autoToggle?.addEventListener('change', () => {
      this.engine.setAutoCashOutEnabled(autoToggle.checked);
      this.render();
    });

    const autoInput = this.root.querySelector<HTMLInputElement>('#dc-auto-input');
    autoInput?.addEventListener('change', () => {
      const val = Number(autoInput.value);
      this.engine.setAutoCashOutTarget(val);
      this.render();
    });

    this.root.querySelector('#dc-primary-btn')?.addEventListener('click', () => {
      this.handlePrimaryAction();
    });

    bindNpcSeatsEvents(this.root, {
      onToggleOpen: () => {
        this.sound.unlock();
        this.showRules = false;
        this.showNpcModal = !this.showNpcModal;
        this.render();
      },
      onClose: () => {
        this.showNpcModal = false;
        this.render();
      },
      onSetSeat: (seatIndex, nextOccupied) => {
        const ok = this.callbacks.onSetNpcOccupied?.(seatIndex, nextOccupied) ?? false;
        if (ok) {
          if (nextOccupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
      onSetAll: (nextOccupied) => {
        let changed = false;
        for (const s of this.callbacks.getNpcSeats?.() ?? []) {
          if (this.callbacks.onSetNpcOccupied?.(s.seatIndex, nextOccupied)) changed = true;
        }
        if (changed) {
          if (nextOccupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
    });
  }
}
