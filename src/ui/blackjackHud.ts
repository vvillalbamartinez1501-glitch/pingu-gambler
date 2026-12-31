import { SoundEngine } from '../audio/soundEngine';
import {
  BlackjackEngine,
  BlackjackEvent,
  BlackjackState,
} from '../blackjack/blackjackEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { NpcSeatInfo } from '../world3d/types';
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

export interface BlackjackHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onStateSync: (state: BlackjackState, humanChips: number, event?: BlackjackEvent) => void;
}

export class BlackjackHud {
  private readonly root: HTMLElement;
  private readonly bjEngine: BlackjackEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: BlackjackHudCallbacks;

  private active = false;
  private showRules = false;
  private showNpcModal = false;
  private dealerTimer: number | null = null;
  private lastPaidHand = 0;

  constructor(
    root: HTMLElement,
    bjEngine: BlackjackEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: BlackjackHudCallbacks
  ) {
    this.root = root;
    this.bjEngine = bjEngine;
    this.pokerEngine = pokerEngine;
    this.sound = sound;
    this.callbacks = callbacks;

    this.bjEngine.subscribe((state, event) => {
      if (event?.type === 'resolved' && state.handNumber !== this.lastPaidHand) {
        this.lastPaidHand = state.handNumber;
        if (state.payout > 0) {
          this.pokerEngine.adjustHumanChips(state.payout);
        }
      }

      this.callbacks.onStateSync(state, this.pokerEngine.getHumanChips(), event);
      this.render(state);

      if (this.active) {
        this.scheduleDealerTurn(state);
      }
    });

    this.bindShortcuts();
    this.render(this.bjEngine.getState());
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
    if (!isActive) {
      this.clearDealerTimer();
      this.showRules = false;
      this.showNpcModal = false;
    } else {
      const state = this.bjEngine.getState();
      this.callbacks.onStateSync(state, this.pokerEngine.getHumanChips());
      this.render(state);
      this.scheduleDealerTurn(state);
    }
  }

  public refresh(): void {
    this.render(this.bjEngine.getState());
  }

  private clearDealerTimer(): void {
    if (this.dealerTimer !== null) {
      window.clearTimeout(this.dealerTimer);
      this.dealerTimer = null;
    }
  }

  private scheduleDealerTurn(state: BlackjackState): void {
    this.clearDealerTimer();
    if (!this.active || state.phase !== 'dealer_turn') return;

    this.dealerTimer = window.setTimeout(() => {
      this.bjEngine.stepDealer();
    }, 680);
  }

  private handleDeal(): void {
    this.sound.unlock();
    const chips = this.pokerEngine.getHumanChips();
    const betDeducted = this.bjEngine.deal(chips);
    if (betDeducted > 0) {
      this.pokerEngine.adjustHumanChips(-betDeducted);
      // Re-sync 3D chip stack with updated balance
      this.callbacks.onStateSync(this.bjEngine.getState(), this.pokerEngine.getHumanChips());
      this.render(this.bjEngine.getState());
    }
  }

  private handleHit(): void {
    this.sound.unlock();
    this.bjEngine.hit(this.pokerEngine.getHumanChips());
  }

  private handleStand(): void {
    this.sound.unlock();
    this.sound.playCheck();
    this.bjEngine.stand(this.pokerEngine.getHumanChips());
  }

  private handleDouble(): void {
    this.sound.unlock();
    const extra = this.bjEngine.doubleDown(this.pokerEngine.getHumanChips());
    if (extra > 0) {
      this.pokerEngine.adjustHumanChips(-extra);
      this.callbacks.onStateSync(this.bjEngine.getState(), this.pokerEngine.getHumanChips());
      this.render(this.bjEngine.getState());
    }
  }

  private bindShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (e.key === 'Escape') {
        if (this.showNpcModal) {
          this.showNpcModal = false;
          this.render(this.bjEngine.getState());
        } else if (this.showRules) {
          this.showRules = false;
          this.render(this.bjEngine.getState());
        } else if (!this.bjEngine.isHandActive()) {
          this.callbacks.onStandUp();
        }
        return;
      }

      if (this.showRules || this.showNpcModal) return;

      const state = this.bjEngine.getState();
      if (state.phase === 'betting' || state.phase === 'resolved') {
        if ((e.code === 'Space' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          this.handleDeal();
        } else if (e.key === '+' || e.key === '=' || e.key === 'ArrowUp') {
          this.bjEngine.increaseBet();
        } else if (e.key === '-' || e.key === 'ArrowDown') {
          this.bjEngine.decreaseBet();
        }
        return;
      }

      if (state.phase === 'player_turn') {
        const key = e.key.toLowerCase();
        if (key === 'h') {
          this.handleHit();
        } else if (key === 's') {
          this.handleStand();
        } else if (key === 'd' && state.canDouble) {
          this.handleDouble();
        }
      }
    });
  }

  private renderRulesModal(): string {
    if (!this.showRules) return '';
    return `
      <div class="modal-backdrop" data-bj-action="close-rules">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Reglas de Blackjack 3D">
          <div class="modal-header">
            <h2>Iceberg Lounge — Blackjack 3D</h2>
            <button class="icon-btn" data-bj-action="close-rules" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <p>Consigue una puntuación lo más cercana posible a <strong>21</strong> sin pasarte, superando al crupier pingüino.</p>
            <div class="hand-ladder">
              <div><strong>Zapato:</strong> 6 barajas con barajado automático</div>
              <div><strong>Blackjack Natural:</strong> Paga <code>3:2</code> (As + 10/J/Q/K en las 2 primeras cartas)</div>
              <div><strong>Regla del Crupier:</strong> Se planta en todos los <code>17</code> (duros y suaves)</div>
              <div><strong>Doblar (Double):</strong> Duplica tu apuesta inicial y recibe exactamente 1 carta más</div>
              <div><strong>Empate (Push):</strong> Se devuelve íntegramente tu apuesta</div>
            </div>
            <p class="shortcuts-hint"><strong>Atajos:</strong> <code>H</code> Pedir · <code>S</code> Plantarse · <code>D</code> Doblar · <code>Espacio</code> Repartir · <code>Esc</code> Levantarse</p>
          </div>
        </div>
      </div>
    `;
  }

  public render(state: BlackjackState): void {
    const chips = this.pokerEngine.getHumanChips();
    const isMuted = this.sound.isMuted();
    const handActive = this.bjEngine.isHandActive();
    const needsRebuy = !handActive && chips < state.bet;

    const dealerLabel =
      state.dealerCards.length === 0
        ? '—'
        : state.dealerHoleRevealed
        ? `${state.dealerScore.total}`
        : `${state.dealerVisibleScore} + ?`;

    const playerLabel =
      state.playerCards.length === 0
        ? '—'
        : `${state.playerScore.total}${state.playerScore.isSoft && !state.playerScore.isBlackjack ? ' suave' : ''}`;

    const outcomeClass =
      state.outcome === 'blackjack' || state.outcome === 'win'
        ? 'tier-jackpot'
        : state.outcome === 'push'
        ? 'tier-small'
        : 'tier-idle';

    let dockControlsHtml = '';
    if (state.phase === 'player_turn') {
      dockControlsHtml = `
        <div class="dock-inner dock-controls">
          <div class="slots-balance">
            ${FISH_CHIP_SVG}
            <span class="slots-label">Saldo</span>
            <strong>${chips.toLocaleString('es-ES')}</strong>
          </div>
          <button class="btn btn-gold" data-bj-action="hit" title="Atajo: H">
            <span>Pedir</span>
            <kbd>H</kbd>
          </button>
          <button class="btn btn-call" data-bj-action="stand" title="Atajo: S">
            <span>Plantarse</span>
            <kbd>S</kbd>
          </button>
          <button class="btn btn-fold" data-bj-action="double" ${state.canDouble ? '' : 'disabled'} title="Atajo: D">
            <span>Doblar</span>
            <kbd>D</kbd>
          </button>
        </div>
      `;
    } else if (state.phase === 'dealer_turn') {
      dockControlsHtml = `
        <div class="dock-inner dock-center">
          <div class="dock-waiting">
            <span class="pulse-dot"></span>
            <span>Turno del crupier...</span>
          </div>
        </div>
      `;
    } else {
      dockControlsHtml = `
        <div class="dock-inner slots-dock-inner">
          <div class="slots-balance">
            ${FISH_CHIP_SVG}
            <span class="slots-label">Saldo</span>
            <strong>${chips.toLocaleString('es-ES')}</strong>
          </div>

          <div class="slots-bet-control">
            <button class="btn-bet-step" data-bj-action="bet-down" aria-label="Reducir apuesta">−</button>
            <div class="slots-bet-readout">
              <span class="slots-label">Apuesta</span>
              <strong>${state.bet}</strong>
            </div>
            <button class="btn-bet-step" data-bj-action="bet-up" aria-label="Subir apuesta">+</button>
          </div>

          ${
            needsRebuy
              ? `<button class="btn btn-gold" data-bj-action="rebuy">${FISH_CHIP_SVG} Recargar +${STARTING_CHIPS.toLocaleString('es-ES')}</button>`
              : `<button class="btn btn-gold slots-spin-btn" data-bj-action="deal">
                  <span>${state.phase === 'resolved' ? 'Nueva Mano' : 'Repartir'}</span>
                  <kbd>Espacio</kbd>
                </button>`
          }
        </div>
      `;
    }

    const outcomeLabels: Record<string, string> = {
      blackjack: 'Blackjack!',
      win: 'Ganó',
      lose: 'Perdió',
      bust: 'Se pasó',
      push: 'Empate',
    };
    const npcSeats: NpcSeatInfo[] = state.npcSeats.map((npc) => ({
      game: 'blackjack',
      seatIndex: npc.seatIndex,
      seatLabel: npc.seatLabel,
      npcName: npc.name,
      occupied: npc.occupied,
      extraInfo:
        npc.cards.length > 0
          ? `Mano: ${npc.score.total}${npc.outcome !== 'none' ? ` · ${outcomeLabels[npc.outcome] ?? ''}` : ''}`
          : 'Jugará en la siguiente mano',
    }));

    this.root.innerHTML = `
      <div class="slots-hud-shell">
        <header class="top-hud fp-top-hud">
          <div class="bj-score-cluster">
            <div class="bj-scores-row">
              <div class="bj-score-pill">
                <span class="slots-label">Crupier</span>
                <strong>${dealerLabel}</strong>
              </div>
              <div class="bj-score-pill is-player">
                <span class="slots-label">Tu mano</span>
                <strong>${playerLabel}</strong>
              </div>
            </div>
            <div class="slots-status-banner ${outcomeClass}">
              ${state.statusMessage}
            </div>
          </div>

          <div class="hud-actions">
            ${renderNpcSeatsButton(npcSeats, this.showNpcModal)}
            <button class="standup-btn" data-bj-action="stand-up" ${handActive ? 'disabled' : ''} title="${handActive ? 'Termina la mano para levantarte' : 'Volver al salón 3D (Esc)'}">
              <span>← Levantarse</span>
              <kbd>Esc</kbd>
            </button>
            <button class="icon-btn" data-bj-action="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
              ${isMuted ? '🔇' : '🔊'}
            </button>
            <button class="icon-btn" data-bj-action="open-rules" title="Reglas de Blackjack" aria-label="Reglas">
              ?
            </button>
          </div>
        </header>

        <footer class="betting-dock fp-betting-dock">
          ${dockControlsHtml}
        </footer>

        ${renderNpcSeatsModal(
          'Blackjack 3D',
          npcSeats,
          this.showNpcModal,
          'Los pingüinos sentados reciben cartas reales del mismo zapato de 6 barajas.'
        )}
        ${this.renderRulesModal()}
      </div>
    `;

    this.bindDomEvents();
  }

  private bindDomEvents(): void {
    this.root.querySelectorAll<HTMLElement>('[data-bj-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (el.classList.contains('modal-backdrop') && e.target !== el) return;
        this.sound.unlock();
        const act = el.dataset.bjAction;

        switch (act) {
          case 'deal':
            this.handleDeal();
            break;
          case 'hit':
            this.handleHit();
            break;
          case 'stand':
            this.handleStand();
            break;
          case 'double':
            this.handleDouble();
            break;
          case 'bet-up':
            this.bjEngine.increaseBet();
            break;
          case 'bet-down':
            this.bjEngine.decreaseBet();
            break;
          case 'rebuy':
            this.pokerEngine.rebuyHuman(STARTING_CHIPS);
            this.render(this.bjEngine.getState());
            break;
          case 'stand-up':
            if (!this.bjEngine.isHandActive()) {
              this.callbacks.onStandUp();
            }
            break;
          case 'toggle-mute':
            this.sound.toggleMute();
            this.callbacks.onSoundToggle();
            this.render(this.bjEngine.getState());
            break;
          case 'open-rules':
            this.showRules = true;
            this.render(this.bjEngine.getState());
            break;
          case 'close-rules':
            this.showRules = false;
            this.render(this.bjEngine.getState());
            break;
        }
      });
    });

    bindNpcSeatsEvents(this.root, {
      onToggleOpen: () => {
        this.sound.unlock();
        this.showRules = false;
        this.showNpcModal = !this.showNpcModal;
        this.render(this.bjEngine.getState());
      },
      onClose: () => {
        this.showNpcModal = false;
        this.render(this.bjEngine.getState());
      },
      onSetSeat: (seatIndex, occupied) => {
        this.sound.unlock();
        if (this.bjEngine.setNpcOccupied(seatIndex, occupied)) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
        }
      },
      onSetAll: (occupied) => {
        this.sound.unlock();
        let changed = false;
        for (const s of this.bjEngine.getNpcSeats()) {
          if (this.bjEngine.setNpcOccupied(s.seatIndex, occupied)) changed = true;
        }
        if (changed) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
        }
      },
    });
  }
}
