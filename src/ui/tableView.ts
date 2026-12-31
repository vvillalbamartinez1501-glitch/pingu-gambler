import { SoundEngine } from '../audio/soundEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { GameEvent, GameState, Player } from '../poker/types';
import { renderCard } from './cards';
import { renderPenguinAvatar } from './penguins';

const FISH_CHIP_SVG = `
  <svg class="fish-chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" fill="#132c3d" stroke="#f5b841" stroke-width="1.8"/>
    <circle cx="12" cy="12" r="7.5" fill="none" stroke="#f5b841" stroke-width="0.9" stroke-dasharray="2.5 2"/>
    <path d="M7.5 12 C9.5 9.2 13.5 9.2 15.8 12 C13.5 14.8 9.5 14.8 7.5 12 Z" fill="#fbbf24"/>
    <polygon points="15.2,12 18.2,9.8 18.2,14.2" fill="#f59e0b"/>
    <circle cx="10.3" cy="11.5" r="0.85" fill="#081521"/>
  </svg>
`;

export interface TableViewOptions {
  onStandUp?: () => void;
  onSoundToggle?: () => void;
}

export class TableView {
  private root: HTMLElement;
  private engine: PokerEngine;
  private sound: SoundEngine;
  private options: TableViewOptions;
  private botTimer: number | null = null;
  private runoutTimer: number | null = null;
  private raiseValue = 0;
  private showRulesModal = false;
  private lastCommunityCount = 0;
  private lastHandNumber = 0;
  private active = false;

  constructor(
    root: HTMLElement,
    engine: PokerEngine,
    sound: SoundEngine,
    options: TableViewOptions = {}
  ) {
    this.root = root;
    this.engine = engine;
    this.sound = sound;
    this.options = options;

    this.engine.subscribe((state, event) => {
      if (this.active) {
        this.handleEngineEvent(state, event);
      }
      this.render(state);
      if (this.active) {
        this.scheduleAutomation(state);
      }
    });

    this.bindGlobalShortcuts();
    this.render(this.engine.getState());
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
    if (isActive) {
      const state = this.engine.getState();
      if (state.street === 'idle') {
        this.engine.startNewHand();
      } else {
        this.render(state);
        this.scheduleAutomation(state);
      }
    } else {
      this.clearTimers();
      this.showRulesModal = false;
    }
  }

  public refresh(): void {
    this.render(this.engine.getState());
  }

  private bindGlobalShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (e.key === 'Escape') {
        if (this.showRulesModal) {
          this.showRulesModal = false;
          this.render(this.engine.getState());
        } else {
          this.options.onStandUp?.();
        }
        return;
      }

      if (this.showRulesModal) return;

      const state = this.engine.getState();
      if (state.street === 'showdown') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.handleNextHandOrRebuy();
        }
        return;
      }

      const active = state.players[state.activePlayerIndex];
      if (!active || !active.isHuman) return;

      const constraints = this.engine.getActionConstraints();
      if (!constraints) return;

      const key = e.key.toLowerCase();
      if (key === 'f') {
        this.sound.unlock();
        this.engine.applyAction({ type: 'fold' });
      } else if (key === 'c') {
        this.sound.unlock();
        if (constraints.canCheck) this.engine.applyAction({ type: 'check' });
        else if (constraints.canCall) this.engine.applyAction({ type: 'call' });
      } else if (key === 'r' && constraints.canRaise) {
        this.sound.unlock();
        this.engine.applyAction({ type: 'raise', amount: this.raiseValue || constraints.minRaiseTo });
      }
    });
  }

  private handleEngineEvent(state: GameState, event?: GameEvent): void {
    if (!event) return;
    switch (event.type) {
      case 'deal_cards':
        this.sound.playCardDeal(0);
        this.sound.playCardDeal(0.08);
        this.sound.playCardDeal(0.16);
        break;
      case 'chip_bet':
        this.sound.playChipBet();
        break;
      case 'check':
        this.sound.playCheck();
        break;
      case 'fold':
        this.sound.playFold();
        break;
      case 'community_cards':
        if (event.detail === 'flop') {
          this.sound.playCardDeal(0);
          this.sound.playCardDeal(0.09);
          this.sound.playCardDeal(0.18);
        } else {
          this.sound.playCardDeal(0);
        }
        break;
      case 'showdown':
        this.sound.playShowdown();
        if (state.players[0].wonAmount > 0) {
          setTimeout(() => this.sound.playWin(), 220);
        }
        break;
      case 'win':
        if (event.playerId === 'human') {
          this.sound.playWin();
        } else {
          this.sound.playChipBet();
        }
        break;
      case 'rebuy':
        this.sound.playChipBet();
        break;
    }
  }

  private clearTimers(): void {
    if (this.botTimer !== null) {
      window.clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.runoutTimer !== null) {
      window.clearTimeout(this.runoutTimer);
      this.runoutTimer = null;
    }
  }

  private scheduleAutomation(state: GameState): void {
    this.clearTimers();
    if (!this.active) return;

    if (state.street === 'showdown' || state.street === 'idle') {
      return;
    }

    if (state.isRunout) {
      this.runoutTimer = window.setTimeout(() => {
        this.engine.stepRunout();
      }, 950);
      return;
    }

    const active = state.players[state.activePlayerIndex];
    if (active && !active.isHuman) {
      const delay = 650 + Math.floor(Math.random() * 600);
      this.botTimer = window.setTimeout(() => {
        const decision = this.engine.computeBotDecision();
        if (decision) {
          this.engine.applyAction(decision);
        }
      }, delay);
    } else if (active && active.isHuman) {
      const constraints = this.engine.getActionConstraints();
      if (constraints) {
        this.raiseValue = constraints.minRaiseTo;
      }
    }
  }

  private handleNextHandOrRebuy(): void {
    this.sound.unlock();
    if (this.engine.isHumanBusted()) {
      this.engine.rebuyHuman(STARTING_CHIPS);
      this.engine.startNewHand();
      return;
    }
    if (this.engine.isTableClearedByHuman()) {
      this.engine.resetBots();
      this.engine.startNewHand();
      return;
    }
    this.engine.startNewHand();
  }

  private renderSeat(player: Player, state: GameState): string {
    const isActive = state.activePlayerIndex === player.seatIndex && state.street !== 'showdown';
    const isDealer = state.dealerIndex === player.seatIndex;
    const isWinner = state.street === 'showdown' && player.wonAmount > 0;
    const showFaceUp =
      player.isHuman ||
      (state.street === 'showdown' && !player.folded && state.winners.some((w) => w.handName !== 'Por retiro'));

    const classes = [
      'seat',
      `seat-${player.seatIndex}`,
      player.isHuman ? 'seat-human' : 'seat-bot',
      isActive ? 'is-active' : '',
      player.folded ? 'is-folded' : '',
      player.eliminated ? 'is-eliminated' : '',
      isWinner ? 'is-winner' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const cardSize = player.isHuman ? 'lg' : 'sm';
    const dealAnim = state.handNumber !== this.lastHandNumber;

    const cardsHtml =
      player.holeCards.length > 0
        ? `<div class="seat-cards">
            ${player.holeCards
              .map((card, i) => {
                const isWinningCard =
                  state.street === 'showdown' &&
                  state.winningCardIds.includes(card.id) &&
                  isWinner;
                const dimmed =
                  player.folded ||
                  (state.street === 'showdown' &&
                    state.winningCardIds.length > 0 &&
                    !isWinningCard &&
                    isWinner);
                return renderCard(card, {
                  faceDown: !showFaceUp,
                  size: cardSize,
                  highlight: isWinningCard,
                  dimmed,
                  dealDelayMs: dealAnim ? i * 90 + player.seatIndex * 45 : 0,
                });
              })
              .join('')}
          </div>`
        : '';

    const betPill =
      player.currentBet > 0
        ? `<div class="seat-bet-pill">${FISH_CHIP_SVG}<span>${player.currentBet}</span></div>`
        : '';

    const actionBadge = player.lastAction
      ? `<div class="action-badge ${player.folded ? 'badge-fold' : player.allIn ? 'badge-allin' : ''}">${player.lastAction}</div>`
      : '';

    const winBadge = isWinner ? `<div class="win-pill">+${player.wonAmount}</div>` : '';

    const dealerButton = isDealer
      ? `<div class="dealer-puck" title="Repartidor (Dealer)">D</div>`
      : '';

    const handLabel =
      (player.isHuman || state.street === 'showdown') &&
      !player.folded &&
      player.evaluatedHand
        ? `<div class="hand-rank-tag">${player.evaluatedHand.name}</div>`
        : '';

    return `
      <div class="${classes}" data-seat="${player.seatIndex}">
        ${betPill}
        <div class="seat-card-wrap">
          ${cardsHtml}
          ${handLabel}
        </div>
        <div class="seat-pod">
          <div class="avatar-ring">
            ${renderPenguinAvatar(player.accessory, player.expression, player.accentColor)}
            ${dealerButton}
            ${winBadge}
          </div>
          <div class="seat-info">
            <div class="seat-name">${player.name}</div>
            <div class="seat-chips">
              ${FISH_CHIP_SVG}
              <span>${player.eliminated ? 'Eliminado' : player.chips.toLocaleString('es-ES')}</span>
            </div>
          </div>
          ${actionBadge}
        </div>
      </div>
    `;
  }

  private renderBettingDock(state: GameState): string {
    if (state.street === 'idle') {
      return `
        <div class="dock-inner dock-center">
          <button class="btn btn-gold btn-lg" data-action="start-hand">Repartir Cartas</button>
        </div>
      `;
    }

    if (state.street === 'showdown') {
      if (this.engine.isHumanBusted()) {
        return `
          <div class="dock-inner dock-center">
            <div class="dock-message">Te quedaste sin peces dorados</div>
            <button class="btn btn-gold btn-lg" data-action="next-hand">
              ${FISH_CHIP_SVG} Recargar +${STARTING_CHIPS.toLocaleString('es-ES')} y Seguir
            </button>
          </div>
        `;
      }

      if (this.engine.isTableClearedByHuman()) {
        return `
          <div class="dock-inner dock-center">
            <div class="dock-message dock-victory">¡Campeón del Iceberg Lounge! Has vencido a toda la mesa.</div>
            <button class="btn btn-gold btn-lg" data-action="next-hand">Invitar Nueva Mesa</button>
          </div>
        `;
      }

      return `
        <div class="dock-inner dock-center">
          <div class="dock-message">${state.statusMessage}</div>
          <button class="btn btn-gold btn-lg" data-action="next-hand">Siguiente Mano</button>
        </div>
      `;
    }

    const active = state.players[state.activePlayerIndex];
    if (!active || !active.isHuman) {
      const waitText = state.isRunout
        ? 'All-In — Revelando cartas comunitarias...'
        : active
        ? `Turno de ${active.name}...`
        : state.statusMessage;
      return `
        <div class="dock-inner dock-center">
          <div class="dock-waiting">
            <span class="pulse-dot"></span>
            <span>${waitText}</span>
          </div>
        </div>
      `;
    }

    const c = this.engine.getActionConstraints();
    if (!c) return '';

    const currentRaise = Math.max(c.minRaiseTo, Math.min(c.maxRaiseTo, this.raiseValue || c.minRaiseTo));
    this.raiseValue = currentRaise;

    const halfPot = Math.max(
      c.minRaiseTo,
      Math.min(c.maxRaiseTo, Math.round((state.currentBet + Math.max(state.bigBlind, c.potTotal * 0.5)) / 5) * 5)
    );
    const fullPot = Math.max(
      c.minRaiseTo,
      Math.min(c.maxRaiseTo, Math.round((state.currentBet + Math.max(state.bigBlind, c.potTotal)) / 5) * 5)
    );

    const raiseVerb =
      currentRaise >= c.maxRaiseTo
        ? 'All-In'
        : state.currentBet === 0
        ? 'Apostar'
        : 'Subir a';

    const raiseControls = c.canRaise
      ? `
        <div class="raise-cluster">
          <div class="quick-bets">
            <button class="btn-chip-preset" data-preset="${c.minRaiseTo}">Mín</button>
            <button class="btn-chip-preset" data-preset="${halfPot}">½ Bote</button>
            <button class="btn-chip-preset" data-preset="${fullPot}">Bote</button>
            <button class="btn-chip-preset" data-preset="${c.maxRaiseTo}">All-In</button>
          </div>
          <div class="slider-row">
            <input
              type="range"
              class="raise-slider"
              min="${c.minRaiseTo}"
              max="${c.maxRaiseTo}"
              step="5"
              value="${currentRaise}"
              aria-label="Cantidad de apuesta"
            />
            <span class="raise-readout">${currentRaise}</span>
          </div>
        </div>
        <button class="btn btn-gold" data-action="raise">
          <span>${raiseVerb}</span>
          <strong class="btn-raise-amount">${currentRaise}</strong>
        </button>
      `
      : '';

    return `
      <div class="dock-inner dock-controls">
        <button class="btn btn-fold" data-action="fold" title="Atajo: F">Retirarse</button>
        ${
          c.canCheck
            ? `<button class="btn btn-call" data-action="check" title="Atajo: C">Pasar</button>`
            : `<button class="btn btn-call" data-action="call" title="Atajo: C">Igualar <strong>${c.callAmount}</strong></button>`
        }
        ${raiseControls}
      </div>
    `;
  }

  private renderRulesModal(): string {
    if (!this.showRulesModal) return '';
    return `
      <div class="modal-backdrop" data-action="close-rules">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Guía de Texas Hold'em">
          <div class="modal-header">
            <h2>Iceberg Lounge — Texas Hold'em</h2>
            <button class="icon-btn" data-action="close-rules" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <p>Compite contra 4 pingüinos de élite con personalidad propia. Recibes <strong>2 cartas privadas</strong> y se revelan <strong>5 cartas comunitarias</strong> (Flop, Turn y River) para formar la mejor mano de 5 cartas.</p>
            <div class="hand-ladder">
              <div><strong>1. Escalera Real</strong> — A K Q J 10 del mismo palo</div>
              <div><strong>2. Escalera de Color</strong> — 5 consecutivas del mismo palo</div>
              <div><strong>3. Póker</strong> — 4 cartas del mismo valor</div>
              <div><strong>4. Full House</strong> — Trío + Pareja</div>
              <div><strong>5. Color</strong> — 5 cartas del mismo palo</div>
              <div><strong>6. Escalera</strong> — 5 cartas consecutivas</div>
              <div><strong>7. Trío</strong> — 3 cartas del mismo valor</div>
              <div><strong>8. Doble Pareja</strong> — Dos parejas distintas</div>
              <div><strong>9. Pareja</strong> — Dos cartas iguales</div>
              <div><strong>10. Carta Alta</strong> — La carta más alta decide</div>
            </div>
            <p class="shortcuts-hint"><strong>Atajos:</strong> <code>F</code> Retirarse · <code>C</code> Pasar/Igualar · <code>R</code> Subir · <code>Enter</code> Siguiente mano · <code>Esc</code> Levantarse</p>
          </div>
        </div>
      </div>
    `;
  }

  public render(state: GameState): void {
    const totalPot = this.engine.getTotalPot();
    const isMuted = this.sound.isMuted();
    const newCommunityStart = this.lastCommunityCount;

    const communitySlots = Array.from({ length: 5 }, (_, idx) => {
      const card = state.communityCards[idx];
      if (!card) {
        return `<div class="community-slot-empty"></div>`;
      }
      const isWinning =
        state.street === 'showdown' && state.winningCardIds.includes(card.id);
      const dimmed =
        state.street === 'showdown' &&
        state.winningCardIds.length > 0 &&
        !isWinning;
      const isNewlyDealt = idx >= newCommunityStart;
      return renderCard(card, {
        size: 'md',
        highlight: isWinning,
        dimmed,
        dealDelayMs: isNewlyDealt ? (idx - newCommunityStart) * 110 : 0,
      });
    }).join('');

    const hasActiveAllIn = state.players.some((p) => !p.folded && !p.eliminated && p.allIn);
    const sidePotsHtml =
      state.pots.length > 1 && (hasActiveAllIn || state.street === 'showdown')
        ? `<div class="side-pots">
            ${state.pots
              .map(
                (p, i) =>
                  `<span class="side-pot-pill">${i === 0 ? 'Principal' : `Secundario ${i}`}: ${p.amount}</span>`
              )
              .join('')}
          </div>`
        : '';

    this.root.innerHTML = `
      <div class="lounge-shell poker-hud-shell">
        <header class="top-hud">
          <div class="brand-pill">
            <span class="brand-crest">❄</span>
            <div class="brand-text">
              <span class="brand-title">MESA VIP · TEXAS HOLD'EM</span>
              <span class="brand-sub">Mano #${state.handNumber || 1} · Ciegas ${state.smallBlind}/${state.bigBlind}</span>
            </div>
          </div>

          <div class="hud-actions">
            <button class="standup-btn" data-action="stand-up" title="Volver a caminar por el casino (Esc)">
              <span>← Levantarse</span>
              <kbd>Esc</kbd>
            </button>
            <div class="wins-pill" title="Manos ganadas">
              <span>🏆</span>
              <span>${state.handsWonByHuman}</span>
            </div>
            <button class="icon-btn" data-action="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
              ${isMuted ? '🔇' : '🔊'}
            </button>
            <button class="icon-btn" data-action="open-rules" title="Jerarquía de manos y reglas" aria-label="Reglas">
              ?
            </button>
          </div>
        </header>

        <main class="table-stage">
          <div class="poker-table poker-table-3d-overlay">
            <div class="table-rim table-rim-glass">
              <div class="table-felt table-felt-glass">
                <div class="board-center">
                  <div class="pot-banner">
                    ${FISH_CHIP_SVG}
                    <span class="pot-label">Bote</span>
                    <span class="pot-amount">${totalPot.toLocaleString('es-ES')}</span>
                  </div>
                  ${sidePotsHtml}
                  <div class="community-cards">
                    ${communitySlots}
                  </div>
                  <div class="table-status-pill">${state.statusMessage}</div>
                </div>
              </div>
            </div>

            <div class="seats-layer">
              ${state.players.map((p) => this.renderSeat(p, state)).join('')}
            </div>
          </div>
        </main>

        <footer class="betting-dock">
          ${this.renderBettingDock(state)}
        </footer>

        ${this.renderRulesModal()}
      </div>
    `;

    this.lastCommunityCount = state.communityCards.length;
    this.lastHandNumber = state.handNumber;
    this.bindDomEvents();
  }

  private bindDomEvents(): void {
    this.root.querySelectorAll<HTMLElement>('[data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (el.classList.contains('modal-backdrop') && e.target !== el) return;
        this.sound.unlock();
        const action = el.dataset.action;

        switch (action) {
          case 'start-hand':
          case 'next-hand':
            this.handleNextHandOrRebuy();
            break;
          case 'fold':
            this.engine.applyAction({ type: 'fold' });
            break;
          case 'check':
            this.engine.applyAction({ type: 'check' });
            break;
          case 'call':
            this.engine.applyAction({ type: 'call' });
            break;
          case 'raise':
            this.engine.applyAction({ type: 'raise', amount: this.raiseValue });
            break;
          case 'stand-up':
            this.options.onStandUp?.();
            break;
          case 'toggle-mute':
            this.sound.toggleMute();
            this.options.onSoundToggle?.();
            this.render(this.engine.getState());
            break;
          case 'open-rules':
            this.showRulesModal = true;
            this.render(this.engine.getState());
            break;
          case 'close-rules':
            this.showRulesModal = false;
            this.render(this.engine.getState());
            break;
        }
      });
    });

    const slider = this.root.querySelector<HTMLInputElement>('.raise-slider');
    const readout = this.root.querySelector<HTMLElement>('.raise-readout');
    const raiseAmountLabel = this.root.querySelector<HTMLElement>('.btn-raise-amount');
    const raiseBtnSpan = this.root.querySelector<HTMLElement>('[data-action="raise"] span');

    const updateRaiseUi = (val: number) => {
      this.raiseValue = val;
      if (slider) slider.value = String(val);
      if (readout) readout.textContent = String(val);
      if (raiseAmountLabel) raiseAmountLabel.textContent = String(val);
      const constraints = this.engine.getActionConstraints();
      const state = this.engine.getState();
      if (raiseBtnSpan && constraints) {
        raiseBtnSpan.textContent =
          val >= constraints.maxRaiseTo
            ? 'All-In'
            : state.currentBet === 0
            ? 'Apostar'
            : 'Subir a';
      }
    };

    if (slider) {
      slider.addEventListener('input', () => {
        updateRaiseUi(Number(slider.value));
      });
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.unlock();
        updateRaiseUi(Number(btn.dataset.preset));
      });
    });
  }
}
