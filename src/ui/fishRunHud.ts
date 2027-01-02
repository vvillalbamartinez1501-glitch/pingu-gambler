import { SoundEngine } from '../audio/soundEngine';
import {
  FISH_RUN_DIFFICULTIES,
  FishRunEngine,
  FishRunRisk,
  PredatorSpecies,
} from '../fishrun/fishRunEngine';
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

export interface FishRunHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onRiskChange: (risk: FishRunRisk) => void;
  onStartRound3D: (risk: FishRunRisk) => void;
  onSafeStep3D: (step: number, multiplier: number, isMaxWin: boolean) => void;
  onCashOut3D: (step: number, multiplier: number, payout: number) => void;
  onPredatorDefeat3D: (
    failedStep: number,
    species: PredatorSpecies,
    onComplete: () => void
  ) => void;
  isPredatorAnimating: () => boolean;
  getNpcSeats?: () => NpcSeatInfo[];
  onSetNpcOccupied?: (seatIndex: number, occupied: boolean) => boolean;
}

export class FishRunHud {
  private readonly root: HTMLElement;
  private readonly engine: FishRunEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: FishRunHudCallbacks;

  private active = false;
  private showRules = false;
  private showNpcModal = false;
  private predatorLock = false;
  private bannerText = 'Ajusta tu apuesta y pulsa Iniciar para soltar tu pez en el canal';
  private bannerTier: 'idle' | 'small' | 'big' | 'jackpot' | 'danger' = 'idle';

  constructor(
    root: HTMLElement,
    engine: FishRunEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: FishRunHudCallbacks
  ) {
    this.root = root;
    this.engine = engine;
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
      this.showNpcModal = false;
    } else {
      this.render();
    }
  }

  public refresh(): void {
    this.render();
  }

  private tryStandUp(): void {
    if (this.predatorLock || this.callbacks.isPredatorAnimating()) {
      return;
    }
    if (this.engine.isRoundActive()) {
      const state = this.engine.getState();
      this.bannerText = state.canCashOut
        ? 'Ronda activa: pulsa Retirarse (C) o sigue avanzando antes de levantarte'
        : 'Ronda activa: avanza al menos un carril antes de poder retirarte o salir';
      this.bannerTier = 'danger';
      this.sound.playFold();
      this.render();
      return;
    }
    this.callbacks.onStandUp();
  }

  public triggerStartOrAdvance(): void {
    if (!this.active || this.showRules || this.showNpcModal || this.predatorLock) return;
    this.sound.unlock();

    if (!this.engine.isRoundActive()) {
      const chips = this.pokerEngine.getHumanChips();
      const started = this.engine.startRound(chips);
      if (!started) {
        this.bannerText = 'Saldo insuficiente — baja la apuesta o recarga peces dorados';
        this.bannerTier = 'danger';
        this.render();
        return;
      }

      this.pokerEngine.adjustHumanChips(-started.cost);
      this.sound.playChipBet();
      const st = this.engine.getState();
      this.callbacks.onStartRound3D(st.risk);
      this.bannerText = `¡Pez en carril 0! Pulsa Avanzar (Espacio) · Riesgo ${st.trapChancePct}%`;
      this.bannerTier = 'idle';
      this.render();
      return;
    }

    const res = this.engine.advanceStep();
    if (!res) return;

    if (res.outcome === 'eaten') {
      const species = res.predator ?? 'shark';
      const predLabel =
        species === 'orca'
          ? 'una Orca Ártica'
          : species === 'shark'
          ? 'un Tiburón Glacial'
          : 'un Pez Globo Gigante';
      this.predatorLock = true;
      this.bannerText = `¡CUIDADO! ¡${predLabel} devora tu pez en el carril ${res.step}!`;
      this.bannerTier = 'danger';
      this.render();

      this.callbacks.onPredatorDefeat3D(res.step, species, () => {
        this.predatorLock = false;
        this.bannerText = `¡Devorado en el carril ${res.step}! Bote reiniciado a 0`;
        this.bannerTier = 'danger';
        if (this.active) this.render();
      });
      return;
    }

    if (res.outcome === 'max_win') {
      this.pokerEngine.adjustHumanChips(res.payout);
      this.callbacks.onSafeStep3D(res.step, res.multiplier, true);
      this.bannerText = `¡CRUCE PERFECTO ×${res.multiplier.toFixed(2)}! +${res.payout.toLocaleString('es-ES')} 🐟`;
      this.bannerTier = 'jackpot';
      this.render();
      return;
    }

    this.callbacks.onSafeStep3D(res.step, res.multiplier, false);
    this.bannerText = `¡Carril ${res.step} superado! ×${res.multiplier.toFixed(2)} (${res.payout.toLocaleString('es-ES')} 🐟) — ¿Avanzas o te retiras?`;
    this.bannerTier = res.multiplier >= 3 ? 'big' : 'small';
    this.render();
  }

  public triggerCashOut(): void {
    if (!this.active || this.showRules || this.showNpcModal || this.predatorLock) return;
    if (!this.engine.canCashOut()) return;

    this.sound.unlock();
    const res = this.engine.cashOut();
    if (!res) return;

    this.pokerEngine.adjustHumanChips(res.payout);
    this.callbacks.onCashOut3D(res.step, res.multiplier, res.payout);
    this.bannerText = `¡Retirado en carril ${res.step} (×${res.multiplier.toFixed(2)})! +${res.payout.toLocaleString('es-ES')} 🐟`;
    this.bannerTier = res.multiplier >= 4 ? 'jackpot' : res.multiplier >= 2 ? 'big' : 'small';
    this.render();
  }

  private bindShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (e.key === 'Escape') {
        if (this.showNpcModal) {
          this.showNpcModal = false;
          this.render();
        } else if (this.showRules) {
          this.showRules = false;
          this.render();
        } else {
          this.tryStandUp();
        }
        return;
      }

      if (this.showRules || this.showNpcModal || this.predatorLock) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.triggerStartOrAdvance();
      } else if ((e.key === 'c' || e.key === 'C' || e.key === 'Enter') && this.engine.canCashOut()) {
        e.preventDefault();
        this.triggerCashOut();
      } else if (e.key === '+' || e.key === '=' || e.key === 'ArrowUp') {
        if (!this.engine.isRoundActive()) {
          this.engine.increaseBet();
          this.render();
        }
      } else if (e.key === '-' || e.key === 'ArrowDown') {
        if (!this.engine.isRoundActive()) {
          this.engine.decreaseBet();
          this.render();
        }
      }
    });
  }

  private renderRulesModal(): string {
    if (!this.showRules) return '';
    return `
      <div class="modal-backdrop" data-fr-action="close-rules">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Reglas de Glacial Fish Run">
          <div class="modal-header">
            <h2>Glacial Fish Run — Iceberg Lounge</h2>
            <button class="icon-btn" data-fr-action="close-rules" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <p>Guía a tu pez dorado carril a carril por el canal helado. Cada paso seguro sube el <strong>multiplicador acumulado</strong>, pero en cualquier tramo puede aparecer un <strong>depredador gigante</strong> (Pez Globo, Tiburón Glacial u Orca Ártica) y devorar tu pez.</p>
            <div class="hand-ladder">
              <div><strong>Retirarse (Cash Out):</strong> Tras al menos 1 paso seguro, cobra <code>Apuesta × Multiplicador</code> cuando quieras.</div>
              <div><strong>Tranquilo:</strong> 14% de riesgo por tramo · hasta <code>×4.75</code></div>
              <div><strong>Normal:</strong> 22% de riesgo por tramo · hasta <code>×12.00</code></div>
              <div><strong>Voraz:</strong> 34% de riesgo por tramo · hasta <code>×75.00</code></div>
            </div>
            <p class="shortcuts-hint"><strong>Controles:</strong> <code>Espacio</code> Iniciar / Siguiente paso · <code>C</code> o <code>Enter</code> Retirarse · <code>+</code> / <code>-</code> Apuesta · <code>Esc</code> Levantarse</p>
          </div>
        </div>
      </div>
    `;
  }

  public render(): void {
    const chips = this.pokerEngine.getHumanChips();
    const state = this.engine.getState();
    const isMuted = this.sound.isMuted();
    const isActive = state.phase === 'active';
    const needsRebuy = !isActive && !this.predatorLock && chips < state.bet;
    const npcSeats = this.callbacks.getNpcSeats?.() ?? [];

    const recentHtml =
      state.recentResults.length > 0
        ? `<div class="rl-history">
            ${state.recentResults
              .slice(0, 7)
              .map((r) => {
                if (r.outcome === 'eaten') {
                  return `<span class="fr-hist-pill fr-m-eaten" title="Devorado en carril ${r.step}">🦈 C${r.step}</span>`;
                }
                const cls = r.multiplier >= 4 ? 'pl-m-jackpot' : r.multiplier >= 2 ? 'pl-m-big' : 'pl-m-even';
                return `<span class="pl-hist-pill ${cls}">${r.multiplier.toFixed(2)}×</span>`;
              })
              .join('')}
          </div>`
        : '';

    const riskButtons = (['calm', 'normal', 'voracious'] as FishRunRisk[])
      .map((r) => {
        const cfg = FISH_RUN_DIFFICULTIES[r];
        return `<button class="pl-seg-btn ${state.risk === r ? 'is-active' : ''}" data-fr-risk="${r}" ${
          isActive || this.predatorLock ? 'disabled' : ''
        } title="${cfg.description}">${cfg.label}</button>`;
      })
      .join('');

    let actionClusterHtml = '';
    if (needsRebuy) {
      actionClusterHtml = `<button class="btn btn-gold" data-fr-action="rebuy">${FISH_CHIP_SVG} Recargar +${STARTING_CHIPS.toLocaleString('es-ES')}</button>`;
    } else if (isActive) {
      const nextLabel = state.nextMultiplier ? `×${state.nextMultiplier.toFixed(2)}` : 'META';
      actionClusterHtml = `
        <button class="btn btn-call fr-advance-btn" data-fr-action="advance" ${this.predatorLock ? 'disabled' : ''}>
          <span>Avanzar → ${nextLabel}</span>
          <span class="fr-risk-tag">${state.trapChancePct}% 🦈</span>
          <kbd>Espacio</kbd>
        </button>
        <button class="btn btn-gold fr-cashout-btn" data-fr-action="cashout" ${
          !state.canCashOut || this.predatorLock ? 'disabled' : ''
        }>
          <span>Retirarse +${state.potentialPayout.toLocaleString('es-ES')}</span>
          <kbd>C</kbd>
        </button>
      `;
    } else {
      actionClusterHtml = `
        <button class="btn btn-gold slots-spin-btn" data-fr-action="start" ${
          this.predatorLock || chips < state.bet ? 'disabled' : ''
        }>
          <span>Iniciar · ${state.bet} 🐟</span>
          <kbd>Espacio</kbd>
        </button>
      `;
    }

    const multBadge = isActive
      ? `<div class="fr-mult-pill">
           <span>Carril ${state.currentStep}/${state.totalSteps}</span>
           <strong>×${state.currentMultiplier.toFixed(2)}</strong>
           <span class="fr-risk-mini">Riesgo ${state.trapChancePct}%</span>
         </div>`
      : '';

    this.root.innerHTML = `
      <div class="slots-hud-shell">
        <header class="top-hud fp-top-hud">
          <div class="bj-score-cluster">
            <div class="slots-status-banner tier-${this.bannerTier}">
              ${this.bannerText}
            </div>
            ${multBadge}
            ${recentHtml}
          </div>

          <div class="hud-actions">
            ${renderUtilityGroup(`
              ${npcSeats.length > 0 ? renderNpcSeatsButton(npcSeats, this.showNpcModal) : ''}
              <button class="icon-btn" data-fr-action="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
                ${isMuted ? '🔇' : '🔊'}
              </button>
              <button class="icon-btn" data-fr-action="open-rules" title="Reglas de Glacial Fish Run" aria-label="Reglas">
                ?
              </button>
            `)}
            <button class="standup-btn" data-fr-action="stand-up" ${this.predatorLock ? 'disabled' : ''} title="${
              isActive ? 'Resuelve o retírate antes de levantarte' : 'Volver al salón 3D (Esc)'
            }">
              <span>← <span class="pg-hide-mobile">Levantarse</span></span>
              <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        <footer class="betting-dock fp-betting-dock">
          <div class="dock-inner pl-dock-inner fr-dock-inner">
            <div class="slots-balance">
              ${FISH_CHIP_SVG}
              <strong>${chips.toLocaleString('es-ES')}</strong>
            </div>

            <div class="slots-bet-control">
              <button class="btn-bet-step" data-fr-action="bet-down" ${isActive || this.predatorLock ? 'disabled' : ''} aria-label="Reducir apuesta">−</button>
              <div class="slots-bet-readout">
                <span class="slots-label">Apuesta</span>
                <strong>${state.bet}</strong>
              </div>
              <button class="btn-bet-step" data-fr-action="bet-up" ${isActive || this.predatorLock ? 'disabled' : ''} aria-label="Subir apuesta">+</button>
            </div>

            <div class="pl-seg-group" role="group" aria-label="Nivel de riesgo">
              ${riskButtons}
            </div>

            <div class="fr-action-cluster">
              ${actionClusterHtml}
            </div>
          </div>
        </footer>

        ${renderNpcSeatsModal(
          'Glacial Fish Run',
          npcSeats,
          this.showNpcModal,
          'Elige qué pingüinos observan y animan tu travesía junto al canal helado.'
        )}
        ${this.renderRulesModal()}
      </div>
    `;

    this.bindDomEvents();
    bindUtilityGroup(this.root);
  }

  private bindDomEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-fr-risk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.unlock();
        const risk = btn.dataset.frRisk as FishRunRisk;
        if (this.engine.setRisk(risk)) {
          this.callbacks.onRiskChange(risk);
          const cfg = FISH_RUN_DIFFICULTIES[risk];
          this.bannerText = `Modo ${cfg.label}: ${Math.round(cfg.trapProbability * 100)}% riesgo · hasta ×${cfg.multipliers[cfg.multipliers.length - 1]}`;
          this.bannerTier = 'idle';
          this.render();
        }
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-fr-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (el.classList.contains('modal-backdrop') && e.target !== el) return;
        this.sound.unlock();
        const act = el.dataset.frAction;

        switch (act) {
          case 'start':
          case 'advance':
            this.triggerStartOrAdvance();
            break;
          case 'cashout':
            this.triggerCashOut();
            break;
          case 'bet-up':
            this.engine.increaseBet();
            this.render();
            break;
          case 'bet-down':
            this.engine.decreaseBet();
            this.render();
            break;
          case 'rebuy':
            this.pokerEngine.rebuyHuman(STARTING_CHIPS);
            this.bannerText = `¡+${STARTING_CHIPS.toLocaleString('es-ES')} peces dorados recargados!`;
            this.bannerTier = 'small';
            this.render();
            break;
          case 'stand-up':
            this.tryStandUp();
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
        }
      });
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
      onSetSeat: (seatIndex, occupied) => {
        this.sound.unlock();
        if (this.callbacks.onSetNpcOccupied?.(seatIndex, occupied)) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
      onSetAll: (occupied) => {
        this.sound.unlock();
        let changed = false;
        for (const s of this.callbacks.getNpcSeats?.() ?? []) {
          if (this.callbacks.onSetNpcOccupied?.(s.seatIndex, occupied)) changed = true;
        }
        if (changed) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
    });
  }
}
