import { SoundEngine } from '../audio/soundEngine';
import {
  DICE_MAX_TARGET,
  DICE_MIN_BET,
  DICE_MIN_TARGET,
  DiceCondition,
  DiceEngine,
  DiceMetrics,
  DiceRollResult,
} from '../dice/diceEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { bindUtilityGroup, renderUtilityGroup } from './clubMenu';

const FISH_CHIP_SVG = `
  <svg class="fish-chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" fill="#132c3d" stroke="#f5b841" stroke-width="1.8"/>
    <circle cx="12" cy="12" r="7.5" fill="none" stroke="#f5b841" stroke-width="0.9" stroke-dasharray="2.5 2"/>
    <path d="M7.5 12 C9.5 9.2 13.5 9.2 15.8 12 C13.5 14.8 9.5 14.8 7.5 12 Z" fill="#fbbf24"/>
    <polygon points="15.2,12 18.2,9.8 18.2,14.2" fill="#f59e0b"/>
    <circle cx="10.3" cy="11.5" r="0.85" fill="#081521"/>
  </svg>
`;

export interface DiceHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onSyncMetrics3D: (metrics: DiceMetrics) => void;
  onStartRoll3D: (result: DiceRollResult, onComplete: (result: DiceRollResult) => void) => void;
}

type AutoRollPreset = 10 | 25 | 0; // 0 = infinite until manual stop

export class DiceHud {
  private readonly root: HTMLElement;
  private readonly diceEngine: DiceEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: DiceHudCallbacks;

  private active = false;
  private rolling = false;
  private showRules = false;
  private bannerText = 'Ajusta la barra de probabilidad y pulsa Espacio o Lanzar';
  private bannerTier: 'idle' | 'small' | 'big' | 'jackpot' | 'lose' = 'idle';
  private lastRollMarker: { value: number; won: boolean } | null = null;

  // Auto-roll state
  private autoRunning = false;
  private autoPreset: AutoRollPreset = 10;
  private autoRemaining = 0;
  private autoTimer: number | null = null;

  constructor(
    root: HTMLElement,
    diceEngine: DiceEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: DiceHudCallbacks
  ) {
    this.root = root;
    this.diceEngine = diceEngine;
    this.pokerEngine = pokerEngine;
    this.sound = sound;
    this.callbacks = callbacks;

    this.bindShortcuts();
    this.render();
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
    if (!isActive) {
      this.showRules = false;
      this.stopAutoRoll();
    } else {
      this.callbacks.onSyncMetrics3D(this.diceEngine.getMetrics());
      this.render();
    }
  }

  public refresh(): void {
    if (this.active) {
      this.render();
    }
  }

  public isRolling(): boolean {
    return this.rolling;
  }

  private stopAutoRoll(): void {
    this.autoRunning = false;
    this.autoRemaining = 0;
    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
  }

  public triggerRoll(): void {
    if (!this.active || this.rolling || this.showRules) return;
    this.sound.unlock();

    const chips = this.pokerEngine.getHumanChips();
    if (chips < this.diceEngine.getBet()) {
      this.stopAutoRoll();
      this.bannerText = 'Saldo insuficiente — ajusta la apuesta o recarga';
      this.bannerTier = 'idle';
      this.render();
      return;
    }

    const result = this.diceEngine.roll(chips);
    if (!result) {
      this.stopAutoRoll();
      return;
    }

    this.rolling = true;
    this.pokerEngine.adjustHumanChips(-result.bet);
    this.bannerText = `Lanzando dado digital (${result.condition === 'over' ? '>' : '<'} ${result.target.toFixed(2)})...`;
    this.bannerTier = 'idle';
    this.render();

    this.callbacks.onStartRoll3D(result, (settled) => {
      this.rolling = false;
      this.lastRollMarker = { value: settled.roll, won: settled.won };

      if (settled.won) {
        this.pokerEngine.adjustHumanChips(settled.payout);
        const multStr = `×${settled.payoutMultiplier.toFixed(2)}`;
        if (settled.payoutMultiplier >= 10) {
          this.bannerText = `¡GOLPE GLACIAL ${settled.roll.toFixed(2)}! ${multStr} · +${settled.payout.toLocaleString('es-ES')}`;
          this.bannerTier = 'jackpot';
        } else if (settled.payoutMultiplier >= 3) {
          this.bannerText = `¡Victoria ${settled.roll.toFixed(2)}! ${multStr} · +${settled.payout.toLocaleString('es-ES')}`;
          this.bannerTier = 'big';
        } else {
          this.bannerText = `Acierto ${settled.roll.toFixed(2)} (${multStr}) · +${settled.payout.toLocaleString('es-ES')}`;
          this.bannerTier = 'small';
        }
      } else {
        this.bannerText = `Salió ${settled.roll.toFixed(2)} — sin premio esta vez`;
        this.bannerTier = 'lose';
      }

      if (this.autoRunning) {
        if (this.autoPreset > 0) {
          this.autoRemaining = Math.max(0, this.autoRemaining - 1);
          if (this.autoRemaining === 0) {
            this.stopAutoRoll();
          }
        }
        if (this.autoRunning && this.active) {
          const nextChips = this.pokerEngine.getHumanChips();
          if (nextChips < this.diceEngine.getBet()) {
            this.stopAutoRoll();
          } else {
            this.autoTimer = window.setTimeout(() => {
              this.autoTimer = null;
              if (this.active && this.autoRunning && !this.rolling) {
                this.triggerRoll();
              }
            }, 420);
          }
        }
      }

      this.render();
    });
  }

  private bindShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (e.key === 'Escape') {
        if (this.showRules) {
          this.showRules = false;
          this.render();
        } else if (this.autoRunning) {
          this.stopAutoRoll();
          this.render();
        } else if (!this.rolling) {
          this.callbacks.onStandUp();
        }
        return;
      }

      if (this.showRules) return;

      if (e.code === 'Space' && !e.repeat) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT') {
          (e.target as HTMLElement).blur();
        }
        e.preventDefault();
        this.triggerRoll();
      } else if (!this.rolling && (e.key === '+' || e.key === '=')) {
        this.diceEngine.increaseBet(this.pokerEngine.getHumanChips());
        this.syncAndRender();
      } else if (!this.rolling && e.key === '-') {
        this.diceEngine.decreaseBet();
        this.syncAndRender();
      }
    });
  }

  private syncAndRender(): void {
    this.callbacks.onSyncMetrics3D(this.diceEngine.getMetrics());
    this.render();
  }

  private updateLiveSliderDom(metrics: DiceMetrics): void {
    const fillWin = this.root.querySelector<HTMLElement>('[data-dice-win-zone]');
    const fillLose = this.root.querySelector<HTMLElement>('[data-dice-lose-zone]');
    const targetVal = this.root.querySelector<HTMLElement>('[data-dice-target-val]');
    const chanceVal = this.root.querySelector<HTMLElement>('[data-dice-chance-val]');
    const multVal = this.root.querySelector<HTMLElement>('[data-dice-mult-val]');
    const payoutVal = this.root.querySelector<HTMLElement>('[data-dice-payout-val]');

    if (fillWin && fillLose) {
      if (metrics.condition === 'over') {
        fillLose.style.left = '0%';
        fillLose.style.width = `${metrics.target}%`;
        fillWin.style.left = `${metrics.target}%`;
        fillWin.style.width = `${100 - metrics.target}%`;
      } else {
        fillWin.style.left = '0%';
        fillWin.style.width = `${metrics.target}%`;
        fillLose.style.left = `${metrics.target}%`;
        fillLose.style.width = `${100 - metrics.target}%`;
      }
    }

    if (targetVal) {
      targetVal.textContent = `${metrics.condition === 'over' ? '>' : '<'} ${metrics.target.toFixed(2)}`;
    }
    if (chanceVal) {
      chanceVal.textContent = `${metrics.winChance.toFixed(2)}%`;
    }
    if (multVal) {
      multVal.textContent = `×${metrics.payoutMultiplier.toFixed(2)}`;
    }
    if (payoutVal) {
      payoutVal.textContent = `${metrics.potentialPayout.toLocaleString('es-ES')}`;
    }
  }

  private renderRulesModal(): string {
    if (!this.showRules) return '';
    const edgePct = (this.diceEngine.getHouseEdge() * 100).toFixed(1);
    const num = (100 - this.diceEngine.getHouseEdge() * 100).toFixed(0);
    return `
      <div class="modal-backdrop" data-dice-action="close-rules">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Reglas de Glacial Dice">
          <div class="modal-header">
            <h2>Glacial Dice — Iceberg Lounge</h2>
            <button class="icon-btn" data-dice-action="close-rules" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <p>Ajusta la <strong>barra de probabilidad (0.00 – 100.00)</strong> y elige si el dado digital 3D caerá <strong>Mayor que (Roll Over)</strong> o <strong>Menor que (Roll Under)</strong> tu objetivo.</p>
            <div class="hand-ladder">
              <div><strong>Rango del dado:</strong> <code>0.00</code> a <code>99.99</code> (10.000 resultados equiprobables)</div>
              <div><strong>Límites seguros:</strong> Objetivo entre <code>${DICE_MIN_TARGET.toFixed(2)}</code> y <code>${DICE_MAX_TARGET.toFixed(2)}</code></div>
              <div><strong>Fórmula de pago:</strong> <code>Multiplicador = ${num} / Probabilidad (%)</code> (margen de casa ${edgePct}%)</div>
              <div><strong>Auto-Roll:</strong> Lanza series de 10, 25 o tiradas continuas con parada manual</div>
            </div>
            <p class="shortcuts-hint"><strong>Controles:</strong> Barra deslizable · <code>Espacio</code> Lanzar · <code>+</code> / <code>-</code> Apuesta · <code>Esc</code> Detener Auto / Levantarse</p>
          </div>
        </div>
      </div>
    `;
  }

  public render(): void {
    const chips = this.pokerEngine.getHumanChips();
    const metrics = this.diceEngine.getMetrics();
    const isMuted = this.sound.isMuted();
    const history = this.diceEngine.getHistory();
    const needsRebuy = chips < DICE_MIN_BET && !this.rolling;

    const historyHtml =
      history.length > 0
        ? `<div class="dice-history">
            ${history
              .slice(0, 10)
              .map(
                (r) =>
                  `<span class="dice-hist-pill ${r.won ? 'is-win' : 'is-lose'}" title="${
                    r.condition === 'over' ? '>' : '<'
                  } ${r.target.toFixed(2)} (×${r.payoutMultiplier.toFixed(2)})">${r.roll.toFixed(2)}</span>`
              )
              .join('')}
          </div>`
        : '';

    const winLeft = metrics.condition === 'under';
    const winZoneStyle = winLeft
      ? `left:0%;width:${metrics.target}%`
      : `left:${metrics.target}%;width:${100 - metrics.target}%`;
    const loseZoneStyle = winLeft
      ? `left:${metrics.target}%;width:${100 - metrics.target}%`
      : `left:0%;width:${metrics.target}%`;

    const markerHtml = this.lastRollMarker
      ? `<div class="dice-result-marker ${this.lastRollMarker.won ? 'is-win' : 'is-lose'}" style="left:${Math.max(
          2,
          Math.min(98, this.lastRollMarker.value)
        )}%">
          <span>${this.lastRollMarker.value.toFixed(2)}</span>
        </div>`
      : '';

    const autoLabel = this.autoRunning
      ? this.autoPreset > 0
        ? `■ Parar (${this.autoRemaining})`
        : '■ Parar Auto'
      : `Auto (${this.autoPreset === 0 ? '∞' : this.autoPreset})`;

    this.root.innerHTML = `
      <div class="slots-hud-shell dice-hud-shell">
        <header class="top-hud fp-top-hud">
          <div class="bj-score-cluster">
            <div class="slots-status-banner tier-${this.bannerTier === 'lose' ? 'idle' : this.bannerTier} ${
      this.bannerTier === 'lose' ? 'dice-banner-lose' : ''
    }">
              ${this.bannerText}
            </div>
            ${historyHtml}
          </div>

          <div class="hud-actions">
            ${renderUtilityGroup(`
              <button class="icon-btn" data-dice-action="toggle-mute" title="${
                isMuted ? 'Activar sonido' : 'Silenciar'
              }" aria-label="Sonido">
                ${isMuted ? '🔇' : '🔊'}
              </button>
              <button class="icon-btn" data-dice-action="open-rules" title="Reglas de Glacial Dice" aria-label="Reglas">
                ?
              </button>
            `)}
            <button class="standup-btn" data-dice-action="stand-up" ${this.rolling ? 'disabled' : ''} title="${
      this.rolling ? 'Espera a que se detenga el dado' : 'Volver al salón 3D (Esc)'
    }">
              <span>← <span class="pg-hide-mobile">Levantarse</span></span>
              <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        <div class="dice-bottom-stack">
          <section class="dice-prob-card" aria-label="Barra de probabilidad">
            <div class="dice-prob-top">
              <div class="dice-cond-toggle" role="group" aria-label="Condición de tirada">
                <button class="dice-cond-btn ${metrics.condition === 'over' ? 'is-active' : ''}" data-dice-cond="over" ${
      this.rolling || this.autoRunning ? 'disabled' : ''
    }>
                  Mayor que (&gt;)
                </button>
                <button class="dice-cond-btn ${metrics.condition === 'under' ? 'is-active' : ''}" data-dice-cond="under" ${
      this.rolling || this.autoRunning ? 'disabled' : ''
    }>
                  Menor que (&lt;)
                </button>
              </div>

              <div class="dice-metrics-row">
                <div class="dice-metric">
                  <span>Objetivo</span>
                  <strong data-dice-target-val>${metrics.condition === 'over' ? '>' : '<'} ${metrics.target.toFixed(2)}</strong>
                </div>
                <div class="dice-metric">
                  <span>Probabilidad</span>
                  <strong data-dice-chance-val>${metrics.winChance.toFixed(2)}%</strong>
                </div>
                <div class="dice-metric is-highlight">
                  <span>Multiplicador</span>
                  <strong data-dice-mult-val>×${metrics.payoutMultiplier.toFixed(2)}</strong>
                </div>
                <div class="dice-metric is-gold">
                  <span>Premio</span>
                  <strong data-dice-payout-val>${metrics.potentialPayout.toLocaleString('es-ES')}</strong>
                </div>
              </div>
            </div>

            <div class="dice-slider-wrap">
              ${markerHtml}
              <div class="dice-track-bg">
                <div class="dice-zone-win" data-dice-win-zone style="${winZoneStyle}"></div>
                <div class="dice-zone-lose" data-dice-lose-zone style="${loseZoneStyle}"></div>
              </div>
              <input
                type="range"
                class="dice-range-input"
                min="${DICE_MIN_TARGET}"
                max="${DICE_MAX_TARGET}"
                step="0.5"
                value="${metrics.target}"
                aria-label="Objetivo de probabilidad"
                ${this.rolling || this.autoRunning ? 'disabled' : ''}
              />
              <div class="dice-scale-ticks">
                <span>0</span><span>25</span><span>50</span><span>75</span><span>100</span>
              </div>
            </div>
          </section>

          <footer class="betting-dock fp-betting-dock">
            <div class="dock-inner dice-dock-inner">
              <div class="slots-balance">
                ${FISH_CHIP_SVG}
                <strong>${chips.toLocaleString('es-ES')}</strong>
              </div>

              <div class="slots-bet-control">
                <button class="btn-bet-step" data-dice-action="bet-down" ${
                  this.rolling || this.autoRunning ? 'disabled' : ''
                } aria-label="Reducir apuesta">−</button>
                <span class="slots-bet-value">${metrics.bet.toLocaleString('es-ES')}</span>
                <button class="btn-bet-step" data-dice-action="bet-up" ${
                  this.rolling || this.autoRunning ? 'disabled' : ''
                } aria-label="Aumentar apuesta">+</button>
              </div>

              <div class="dice-quick-bets">
                <button class="dice-qbtn" data-dice-action="bet-min" ${
                  this.rolling || this.autoRunning ? 'disabled' : ''
                }>Min</button>
                <button class="dice-qbtn" data-dice-action="bet-half" ${
                  this.rolling || this.autoRunning ? 'disabled' : ''
                }>½</button>
                <button class="dice-qbtn" data-dice-action="bet-double" ${
                  this.rolling || this.autoRunning ? 'disabled' : ''
                }>2×</button>
                <button class="dice-qbtn" data-dice-action="bet-max" ${
                  this.rolling || this.autoRunning ? 'disabled' : ''
                }>Max</button>
              </div>

              <div class="dice-auto-cluster">
                <button class="dice-qbtn dice-preset-btn" data-dice-action="cycle-auto-preset" ${
                  this.autoRunning ? 'disabled' : ''
                } title="Cambiar número de tiradas automáticas">
                  ${this.autoPreset === 0 ? '∞' : `${this.autoPreset}×`}
                </button>
                <button class="dice-auto-btn ${this.autoRunning ? 'is-running' : ''}" data-dice-action="toggle-auto" ${
                  needsRebuy ? 'disabled' : ''
                }>
                  ${autoLabel}
                </button>
              </div>

              ${
                needsRebuy
                  ? `<button class="btn-primary dice-roll-btn" data-dice-action="rebuy">Recargar ${STARTING_CHIPS.toLocaleString('es-ES')}</button>`
                  : `<button class="btn-primary dice-roll-btn" data-dice-action="roll" ${
                      this.rolling || chips < metrics.bet ? 'disabled' : ''
                    }>
                      <span>🎲 ${this.rolling ? 'RODANDO...' : 'LANZAR'}</span>
                      <kbd>Espacio</kbd>
                    </button>`
              }
            </div>
          </footer>
        </div>

        ${this.renderRulesModal()}
      </div>
    `;

    this.bindEvents();
    bindUtilityGroup(this.root);
  }

  private bindEvents(): void {
    const slider = this.root.querySelector<HTMLInputElement>('.dice-range-input');
    if (slider) {
      slider.addEventListener('input', () => {
        const val = Number.parseFloat(slider.value);
        this.diceEngine.setTarget(val);
        const metrics = this.diceEngine.getMetrics();
        this.updateLiveSliderDom(metrics);
        this.callbacks.onSyncMetrics3D(metrics);
      });
      slider.addEventListener('change', () => {
        this.sound.playDiceSliderTick();
      });
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-dice-cond]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cond = btn.dataset.diceCond as DiceCondition;
        if (cond === 'over' || cond === 'under') {
          this.sound.unlock();
          this.sound.playDiceSliderTick();
          this.diceEngine.setCondition(cond);
          this.syncAndRender();
        }
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-dice-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const action = el.dataset.diceAction;
        if (action === 'close-rules' && el.classList.contains('modal-backdrop') && e.target !== el) {
          return;
        }
        e.stopPropagation();
        this.sound.unlock();

        switch (action) {
          case 'stand-up':
            if (!this.rolling) {
              this.stopAutoRoll();
              this.callbacks.onStandUp();
            }
            break;
          case 'toggle-mute':
            this.sound.toggleMute();
            this.callbacks.onSoundToggle();
            this.render();
            break;
          case 'open-rules':
            this.showRules = true;
            this.render();
            break;
          case 'close-rules':
            this.showRules = false;
            this.render();
            break;
          case 'bet-down':
            this.diceEngine.decreaseBet();
            this.syncAndRender();
            break;
          case 'bet-up':
            this.diceEngine.increaseBet(this.pokerEngine.getHumanChips());
            this.syncAndRender();
            break;
          case 'bet-min':
            this.diceEngine.setMinBet();
            this.syncAndRender();
            break;
          case 'bet-half':
            this.diceEngine.halfBet();
            this.syncAndRender();
            break;
          case 'bet-double':
            this.diceEngine.doubleBet(this.pokerEngine.getHumanChips());
            this.syncAndRender();
            break;
          case 'bet-max':
            this.diceEngine.setMaxBet(this.pokerEngine.getHumanChips());
            this.syncAndRender();
            break;
          case 'cycle-auto-preset': {
            const order: AutoRollPreset[] = [10, 25, 0];
            const idx = order.indexOf(this.autoPreset);
            this.autoPreset = order[(idx + 1) % order.length];
            this.render();
            break;
          }
          case 'toggle-auto':
            if (this.autoRunning) {
              this.stopAutoRoll();
              this.render();
            } else {
              this.autoRunning = true;
              this.autoRemaining = this.autoPreset;
              this.render();
              if (!this.rolling) {
                this.triggerRoll();
              }
            }
            break;
          case 'roll':
            this.triggerRoll();
            break;
          case 'rebuy':
            this.pokerEngine.adjustHumanChips(STARTING_CHIPS);
            this.bannerText = `¡Recarga de ${STARTING_CHIPS.toLocaleString('es-ES')} peces dorados!`;
            this.bannerTier = 'small';
            this.syncAndRender();
            break;
        }
      });
    });
  }
}
