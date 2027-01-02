import { SoundEngine } from '../audio/soundEngine';
import {
  BJ_BET_STEPS,
  BlackjackEngine,
  BlackjackEvent,
  BlackjackState,
} from '../blackjack/blackjackEngine';
import type {
  SharedBlackjackAction,
  SharedBlackjackSnapshot,
  SharedTableSession,
} from '../multiplayer/sharedTableSession';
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

export interface BlackjackHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onStateSync: (state: BlackjackState, humanChips: number, event?: BlackjackEvent) => void;
  onSharedStateSync?: (
    snapshot: SharedBlackjackSnapshot,
    localPlayerId: string,
    event?: BlackjackEvent
  ) => void;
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
  private countdownTimer: number | null = null;
  private lastPaidHand = 0;
  private sharedSession: SharedTableSession<
    SharedBlackjackSnapshot,
    SharedBlackjackAction,
    BlackjackEvent
  > | null = null;
  private sharedUnsubscribe: (() => void) | null = null;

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
      if (this.isSharedMode()) return;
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

  public setSharedSession(
    session: SharedTableSession<
      SharedBlackjackSnapshot,
      SharedBlackjackAction,
      BlackjackEvent
    > | null
  ): void {
    this.sharedUnsubscribe?.();
    this.sharedSession = session;
    if (session) {
      this.sharedUnsubscribe = session.subscribe((snap, event) => {
        if (!this.isSharedMode()) return;
        if (snap) {
          this.callbacks.onSharedStateSync?.(snap, session.getLocalPlayerId(), event);
          this.renderShared(snap);
          this.updateCountdownTimer(snap.turnDeadlineAt);
        } else if (this.active) {
          this.render(this.bjEngine.getState());
        }
      });
    }
  }

  private isSharedMode(): boolean {
    return Boolean(this.sharedSession && this.sharedSession.isActive());
  }

  private updateCountdownTimer(deadlineAt: number | null): void {
    if (this.countdownTimer !== null) {
      window.clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (!this.active || deadlineAt === null) return;
    this.countdownTimer = window.setInterval(() => {
      if (!this.active || !this.isSharedMode()) {
        if (this.countdownTimer !== null) {
          window.clearInterval(this.countdownTimer);
          this.countdownTimer = null;
        }
        return;
      }
      const el = this.root.querySelector<HTMLElement>('.shared-turn-countdown');
      if (!el) return;
      const secs = Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000));
      el.textContent = `${secs}s`;
    }, 350);
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
    if (!isActive) {
      this.clearDealerTimer();
      this.updateCountdownTimer(null);
      if (this.sharedSession) {
        this.sharedSession.leaveLocal();
      }
      this.showRules = false;
      this.showNpcModal = false;
    } else {
      if (this.isSharedMode() && this.sharedSession) {
        this.clearDealerTimer();
        this.sharedSession.sitLocal();
        const snap = this.sharedSession.getSnapshot();
        if (snap) {
          this.callbacks.onSharedStateSync?.(snap, this.sharedSession.getLocalPlayerId());
          this.renderShared(snap);
          this.updateCountdownTimer(snap.turnDeadlineAt);
        }
        return;
      }
      const state = this.bjEngine.getState();
      this.callbacks.onStateSync(state, this.pokerEngine.getHumanChips());
      this.render(state);
      this.scheduleDealerTurn(state);
    }
  }

  public refresh(): void {
    if (this.isSharedMode() && this.sharedSession) {
      const snap = this.sharedSession.getSnapshot();
      if (snap) {
        this.renderShared(snap);
        return;
      }
    }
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
          this.refresh();
        } else if (this.showRules) {
          this.showRules = false;
          this.refresh();
        } else if (this.isSharedMode() || !this.bjEngine.isHandActive()) {
          this.callbacks.onStandUp();
        }
        return;
      }

      if (this.showRules || this.showNpcModal) return;

      if (this.isSharedMode() && this.sharedSession) {
        const snap = this.sharedSession.getSnapshot();
        if (!snap) return;
        const myId = this.sharedSession.getLocalPlayerId();
        const mySeat = snap.seats.find((s) => s.occupied && s.isHuman && s.playerId === myId);
        if (!mySeat) return;

        if (snap.phase === 'betting' || snap.phase === 'resolved') {
          if ((e.code === 'Space' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            this.sharedSession.submitAction({ type: 'deal' });
          } else if (e.key === '+' || e.key === '=' || e.key === 'ArrowUp') {
            this.stepSharedBet(mySeat.bet, 1);
          } else if (e.key === '-' || e.key === 'ArrowDown') {
            this.stepSharedBet(mySeat.bet, -1);
          }
          return;
        }
        if (snap.phase === 'player_turns' && snap.activeSeatIndex === mySeat.seatIndex) {
          const key = e.key.toLowerCase();
          if (key === 'h') this.sharedSession.submitAction({ type: 'hit' });
          else if (key === 's') {
            this.sound.playCheck();
            this.sharedSession.submitAction({ type: 'stand' });
          } else if (key === 'd' && mySeat.canDouble) {
            this.sharedSession.submitAction({ type: 'double' });
          }
        }
        return;
      }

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
                <span class="slots-label">${this.pokerEngine.getState().players[0]?.name ?? 'Tu mano'}</span>
                <strong>${playerLabel}</strong>
              </div>
            </div>
            <div class="slots-status-banner ${outcomeClass}">
              ${state.statusMessage}
            </div>
          </div>

          <div class="hud-actions">
            ${renderUtilityGroup(`
              ${renderNpcSeatsButton(npcSeats, this.showNpcModal)}
              <button class="icon-btn" data-bj-action="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
                ${isMuted ? '🔇' : '🔊'}
              </button>
              <button class="icon-btn" data-bj-action="open-rules" title="Reglas de Blackjack" aria-label="Reglas">
                ?
              </button>
            `)}
            <button class="standup-btn" data-bj-action="stand-up" ${handActive ? 'disabled' : ''} title="${handActive ? 'Termina la mano para levantarte' : 'Volver al salón 3D (Esc)'}">
              <span>← <span class="pg-hide-mobile">Levantarse</span></span>
              <kbd>Esc</kbd>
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
    bindUtilityGroup(this.root);
  }

  private stepSharedBet(currentBet: number, delta: 1 | -1): void {
    if (!this.sharedSession) return;
    const idx = Math.max(0, BJ_BET_STEPS.indexOf(currentBet));
    const nextIdx = Math.max(0, Math.min(BJ_BET_STEPS.length - 1, idx + delta));
    this.sharedSession.submitAction({ type: 'set_bet', bet: BJ_BET_STEPS[nextIdx] });
  }

  private renderShared(snap: SharedBlackjackSnapshot): void {
    const myId = this.sharedSession?.getLocalPlayerId() ?? 'human';
    const mySeat =
      snap.seats.find((s) => s.occupied && s.isHuman && s.playerId === myId) ?? snap.seats[1];
    const chips = mySeat.balance;
    const isMuted = this.sound.isMuted();
    const isMyTurn =
      snap.phase === 'player_turns' && snap.activeSeatIndex === mySeat.seatIndex;
    const secsLeft =
      snap.turnDeadlineAt !== null
        ? Math.max(0, Math.ceil((snap.turnDeadlineAt - Date.now()) / 1000))
        : null;
    const timerBadge =
      secsLeft !== null ? `<span class="shared-turn-countdown">${secsLeft}s</span>` : '';

    const dealerLabel =
      snap.dealerCards.length === 0
        ? '—'
        : snap.dealerHoleRevealed
        ? `${snap.dealerScore.total}`
        : `${snap.dealerVisibleScore} + ?`;
    const playerLabel =
      mySeat.cards.length === 0
        ? '—'
        : `${mySeat.score.total}${mySeat.score.isSoft && !mySeat.score.isBlackjack ? ' suave' : ''}`;

    const outcomeLabels: Record<string, string> = {
      blackjack: 'BJ 3:2!',
      win: 'Ganó',
      lose: 'Perdió',
      bust: 'Se pasó',
      push: 'Empate',
    };

    const seatsStripHtml = snap.seats
      .filter((s) => s.occupied)
      .map((s) => {
        const isActive = snap.phase === 'player_turns' && snap.activeSeatIndex === s.seatIndex;
        const isMe = s.isHuman && s.playerId === myId;
        const badge = s.isHuman ? '👤' : '🤖';
        let status = '';
        if (snap.phase === 'betting') {
          status = s.isHuman ? (s.ready ? '✓ Listo' : `Apuesta ${s.bet}`) : 'Bot';
        } else if (isActive) {
          status = `Turno (${s.score.total})`;
        } else if (s.outcome !== 'none') {
          status = `${s.score.total} · ${outcomeLabels[s.outcome] ?? ''}`;
        } else if (s.cards.length > 0) {
          status = `${s.score.total}${s.acted ? ' · Plantado' : ''}`;
        }
        return `
          <div class="shared-bj-seat-pill ${isActive ? 'is-active' : ''} ${isMe ? 'is-me' : ''}">
            <span>${badge} ${s.name}</span>
            <strong>${status}</strong>
          </div>
        `;
      })
      .join('');

    let dockControlsHtml = '';
    if (snap.phase === 'player_turns') {
      if (isMyTurn) {
        dockControlsHtml = `
          <div class="dock-inner dock-controls">
            <span class="shared-your-turn-pill">¡Tu turno! ${timerBadge}</span>
            <div class="slots-balance">
              ${FISH_CHIP_SVG}
              <span class="slots-label">Saldo</span>
              <strong>${chips.toLocaleString('es-ES')}</strong>
            </div>
            <button class="btn btn-gold" data-shared-bj="hit" title="Atajo: H"><span>Pedir</span><kbd>H</kbd></button>
            <button class="btn btn-call" data-shared-bj="stand" title="Atajo: S"><span>Plantarse</span><kbd>S</kbd></button>
            <button class="btn btn-fold" data-shared-bj="double" ${mySeat.canDouble ? '' : 'disabled'} title="Atajo: D"><span>Doblar</span><kbd>D</kbd></button>
          </div>
        `;
      } else {
        const activeSeat = snap.seats[snap.activeSeatIndex];
        dockControlsHtml = `
          <div class="dock-inner dock-center">
            <div class="dock-waiting">
              <span class="pulse-dot"></span>
              <span>Turno de ${activeSeat?.name ?? 'otro jugador'}...</span>
              ${timerBadge}
            </div>
          </div>
        `;
      }
    } else if (snap.phase === 'dealer_turn') {
      dockControlsHtml = `
        <div class="dock-inner dock-center">
          <div class="dock-waiting">
            <span class="pulse-dot"></span>
            <span>Turno del crupier...</span>
          </div>
        </div>
      `;
    } else {
      const needsRebuy = chips < mySeat.bet;
      dockControlsHtml = `
        <div class="dock-inner slots-dock-inner">
          <div class="slots-balance">
            ${FISH_CHIP_SVG}
            <span class="slots-label">Saldo</span>
            <strong>${chips.toLocaleString('es-ES')}</strong>
          </div>
          <div class="slots-bet-control">
            <button class="btn-bet-step" data-shared-bj="bet-down" aria-label="Reducir apuesta">−</button>
            <div class="slots-bet-readout">
              <span class="slots-label">Apuesta</span>
              <strong>${mySeat.bet}</strong>
            </div>
            <button class="btn-bet-step" data-shared-bj="bet-up" aria-label="Subir apuesta">+</button>
          </div>
          ${
            needsRebuy
              ? `<button class="btn btn-gold" data-shared-bj="rebuy">${FISH_CHIP_SVG} Recargar +${STARTING_CHIPS.toLocaleString('es-ES')}</button>`
              : `
                <button class="btn ${mySeat.ready ? 'btn-call' : 'btn-fold'}" data-shared-bj="toggle-ready">
                  ${mySeat.ready ? '✓ Listo' : 'Marcar Listo'}
                </button>
                <button class="btn btn-gold slots-spin-btn" data-shared-bj="deal">
                  <span>${snap.phase === 'resolved' ? 'Nueva Mano' : 'Repartir'}</span>
                  <kbd>Espacio</kbd>
                </button>
              `
          }
        </div>
      `;
    }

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
                <span class="slots-label">${mySeat?.name ?? this.pokerEngine.getState().players[0]?.name ?? 'Tu mano'}</span>
                <strong>${playerLabel}</strong>
              </div>
              <div class="shared-table-badge">
                <span>🌐 Mesa Compartida · ${snap.humanCount} ${snap.humanCount === 1 ? 'humano' : 'humanos'}</span>
              </div>
            </div>
            <div class="shared-bj-seats-strip">${seatsStripHtml}</div>
            <div class="slots-status-banner tier-idle">${snap.statusMessage}</div>
          </div>

          <div class="hud-actions">
            ${renderUtilityGroup(`
              <button class="shared-bots-toggle ${snap.fillWithBots ? 'is-on' : 'is-off'}" data-shared-bj="toggle-bots" title="Alternar relleno de sillas vacías con bots">
                ${snap.fillWithBots ? '🤖 Bots: ON' : '👥 Solo Humanos'}
              </button>
              <button class="icon-btn" data-shared-bj="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
                ${isMuted ? '🔇' : '🔊'}
              </button>
              <button class="icon-btn" data-shared-bj="open-rules" title="Reglas" aria-label="Reglas">?</button>
            `)}
            <button class="standup-btn" data-shared-bj="stand-up" title="Levantarse de la mesa (Esc)">
              <span>← <span class="pg-hide-mobile">Levantarse</span></span>
              <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        <footer class="betting-dock fp-betting-dock">
          ${dockControlsHtml}
        </footer>

        ${this.renderRulesModal()}
      </div>
    `;

    this.bindSharedDomEvents(snap, mySeat.bet);
    bindUtilityGroup(this.root);
  }

  private bindSharedDomEvents(snap: SharedBlackjackSnapshot, currentBet: number): void {
    this.root.querySelectorAll<HTMLElement>('[data-shared-bj]').forEach((el) => {
      el.addEventListener('click', () => {
        this.sound.unlock();
        if (!this.sharedSession) return;
        const act = el.dataset.sharedBj;
        switch (act) {
          case 'bet-up':
            this.stepSharedBet(currentBet, 1);
            break;
          case 'bet-down':
            this.stepSharedBet(currentBet, -1);
            break;
          case 'toggle-ready':
            this.sharedSession.submitAction({ type: 'toggle_ready' });
            break;
          case 'deal':
            this.sharedSession.submitAction({ type: 'deal' });
            break;
          case 'hit':
            this.sharedSession.submitAction({ type: 'hit' });
            break;
          case 'stand':
            this.sound.playCheck();
            this.sharedSession.submitAction({ type: 'stand' });
            break;
          case 'double':
            this.sharedSession.submitAction({ type: 'double' });
            break;
          case 'rebuy':
            this.sharedSession.submitAction({ type: 'rebuy', amount: STARTING_CHIPS });
            break;
          case 'toggle-bots':
            this.sharedSession.setFillWithBots(!snap.fillWithBots);
            break;
          case 'stand-up':
            this.callbacks.onStandUp();
            break;
          case 'toggle-mute':
            this.sound.toggleMute();
            this.callbacks.onSoundToggle();
            this.refresh();
            break;
          case 'open-rules':
            this.showRules = true;
            this.refresh();
            break;
        }
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-bj-action="close-rules"]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (el.classList.contains('modal-backdrop') && e.target !== el) return;
        this.showRules = false;
        this.refresh();
      });
    });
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
