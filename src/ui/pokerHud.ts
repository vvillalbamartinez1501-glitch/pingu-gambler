import { SoundEngine } from '../audio/soundEngine';
import type { SharedPokerViewState } from '../multiplayer/sharedTableManager';
import type {
  SharedPokerAction,
  SharedPokerSeatSnapshot,
  SharedPokerSnapshot,
  SharedTableSession,
} from '../multiplayer/sharedTableSession';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { ActionConstraints, GameEvent, GameState, Player } from '../poker/types';
import { SeatScreenAnchor } from '../world3d/pokerTable3D';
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

export interface PokerHudOptions {
  onStandUp?: () => void;
  onSoundToggle?: () => void;
}

/**
 * Minimalist diegetic HUD floating cleanly over the 3D first-person poker table.
 * Renders zero 2D table/cards — only floating rival nameplates tracked to 3D penguins,
 * a discreet top pot/status bar, and bottom betting controls.
 */
export class PokerHud {
  private readonly root: HTMLElement;
  private readonly engine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly options: PokerHudOptions;

  private botTimer: number | null = null;
  private runoutTimer: number | null = null;
  private countdownTimer: number | null = null;
  private raiseValue = 0;
  private showRulesModal = false;
  private showNpcModal = false;
  private active = false;
  private lastAnchors: SeatScreenAnchor[] = [];
  private readonly rivalTagEls = new Map<number, HTMLElement>();
  private readonly lastAnchorTransform = new Map<number, string>();
  private sharedSession: SharedTableSession<
    SharedPokerViewState,
    SharedPokerAction,
    GameEvent
  > | null = null;
  private sharedUnsubscribe: (() => void) | null = null;

  constructor(
    root: HTMLElement,
    engine: PokerEngine,
    sound: SoundEngine,
    options: PokerHudOptions = {}
  ) {
    this.root = root;
    this.engine = engine;
    this.sound = sound;
    this.options = options;

    this.engine.subscribe((state, event) => {
      if (this.isSharedMode()) return;
      if (this.active && event?.type === 'rebuy') {
        this.sound.playChipBet();
      }
      this.render(state);
      if (this.active) {
        this.scheduleAutomation(state);
      }
    });

    this.bindGlobalShortcuts();
    this.render(this.engine.getState());
  }

  public setSharedSession(
    session: SharedTableSession<SharedPokerViewState, SharedPokerAction, GameEvent> | null
  ): void {
    this.sharedUnsubscribe?.();
    this.sharedSession = session;
    if (session) {
      this.sharedUnsubscribe = session.subscribe((view, event) => {
        if (!this.isSharedMode()) return;
        if (this.active && event?.type === 'rebuy') {
          this.sound.playChipBet();
        }
        if (view) {
          this.renderShared(view);
          this.updateCountdownTimer(view.snapshot.turnDeadlineAt);
        } else if (this.active) {
          this.render(this.engine.getState());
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
    if (isActive) {
      if (this.isSharedMode() && this.sharedSession) {
        this.clearTimers();
        this.sharedSession.sitLocal();
        const view = this.sharedSession.getSnapshot();
        if (view) {
          this.renderShared(view);
          this.updateCountdownTimer(view.snapshot.turnDeadlineAt);
        }
        return;
      }
      const state = this.engine.getState();
      if (state.street === 'idle' && this.engine.canStartNextHand()) {
        this.engine.startNewHand();
      } else {
        this.render(state);
        this.scheduleAutomation(state);
      }
    } else {
      this.clearTimers();
      this.updateCountdownTimer(null);
      if (this.sharedSession) {
        this.sharedSession.leaveLocal();
      }
      this.showRulesModal = false;
      this.showNpcModal = false;
    }
  }

  public refresh(): void {
    if (this.isSharedMode() && this.sharedSession) {
      const view = this.sharedSession.getSnapshot();
      if (view) {
        this.renderShared(view);
        return;
      }
    }
    this.render(this.engine.getState());
  }

  /** Updates projected 2D coordinates of rival nameplates at 60 FPS with cached DOM refs */
  public updateSeatAnchors(anchors: SeatScreenAnchor[]): void {
    this.lastAnchors = anchors;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isCompact = vw <= 640;
    const padX = isCompact ? Math.min(54, Math.max(40, vw * 0.14)) : 84;
    const topEl = this.root.querySelector<HTMLElement>('.fp-top-hud');
    const dockEl = this.root.querySelector<HTMLElement>('.fp-betting-dock');
    const minY = Math.max(isCompact ? 110 : 122, (topEl?.offsetHeight ?? 96) + (isCompact ? 54 : 62));
    const maxY = Math.max(minY + 24, vh - (dockEl?.offsetHeight ?? 140) - 10);

    for (const a of anchors) {
      let el = this.rivalTagEls.get(a.seatIndex);
      if (!el) {
        const found = this.root.querySelector<HTMLElement>(`.rival-tag[data-seat="${a.seatIndex}"]`);
        if (!found) continue;
        this.rivalTagEls.set(a.seatIndex, found);
        el = found;
      }
      if (!a.visible) {
        if (el.style.opacity !== '0') el.style.opacity = '0';
        continue;
      }
      const clampedX = Math.round(Math.max(padX, Math.min(vw - padX, a.x)) * 2) * 0.5;
      const clampedY = Math.round(Math.max(minY, Math.min(maxY, a.y)) * 2) * 0.5;
      const nextTransform = `translate3d(${clampedX}px, ${clampedY}px, 0) translate(-50%, -100%)`;
      if (this.lastAnchorTransform.get(a.seatIndex) !== nextTransform) {
        this.lastAnchorTransform.set(a.seatIndex, nextTransform);
        el.style.transform = nextTransform;
      }
      if (el.style.opacity !== '') el.style.opacity = '';
    }
  }

  private bindGlobalShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (e.key === 'Escape') {
        if (this.showNpcModal) {
          this.showNpcModal = false;
          this.refresh();
        } else if (this.showRulesModal) {
          this.showRulesModal = false;
          this.refresh();
        } else {
          this.options.onStandUp?.();
        }
        return;
      }

      if (this.showRulesModal || this.showNpcModal) return;

      if (this.isSharedMode() && this.sharedSession) {
        const view = this.sharedSession.getSnapshot();
        if (!view) return;
        const snap = view.snapshot;
        if (snap.street === 'showdown' || snap.street === 'idle') {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.sharedSession.submitAction({ type: 'start_hand' });
          }
          return;
        }
        const myId = this.sharedSession.getLocalPlayerId();
        const active = snap.seats[snap.activePlayerIndex];
        if (!active || active.id !== myId) return;
        const constraints = this.computeSharedConstraints(snap, snap.activePlayerIndex);
        if (!constraints) return;
        const key = e.key.toLowerCase();
        if (key === 'f') {
          this.sound.unlock();
          this.sharedSession.submitAction({ type: 'fold' });
        } else if (key === 'c') {
          this.sound.unlock();
          if (constraints.canCheck) this.sharedSession.submitAction({ type: 'check' });
          else if (constraints.canCall) this.sharedSession.submitAction({ type: 'call' });
        } else if (key === 'r' && constraints.canRaise) {
          this.sound.unlock();
          this.sharedSession.submitAction({
            type: 'raise',
            amount: this.raiseValue || constraints.minRaiseTo,
          });
        }
        return;
      }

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
        this.engine.applyAction({
          type: 'raise',
          amount: this.raiseValue || constraints.minRaiseTo,
        });
      }
    });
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
      const delay = 720 + Math.floor(Math.random() * 580);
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

  private renderRivalTag(player: Player, state: GameState): string {
    if (player.isHuman || !player.seated || player.eliminated) return '';

    const isActive = state.activePlayerIndex === player.seatIndex && state.street !== 'showdown';
    const isDealer = state.dealerIndex === player.seatIndex;
    const isWinner = state.street === 'showdown' && player.wonAmount > 0;

    const classes = [
      'rival-tag',
      isActive ? 'is-active' : '',
      player.folded ? 'is-folded' : '',
      isWinner ? 'is-winner' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const dealerDot = isDealer ? `<span class="tag-dealer" title="Dealer">D</span>` : '';
    const winTag = isWinner ? `<span class="tag-win">+${player.wonAmount}</span>` : '';
    const actionText =
      state.street === 'showdown' && !player.folded && player.evaluatedHand
        ? player.evaluatedHand.name
        : player.lastAction;
    const actionPill = actionText
      ? `<div class="tag-action ${player.folded ? 'is-fold' : player.allIn ? 'is-allin' : ''}">${actionText}</div>`
      : '';

    return `
      <div class="${classes}" data-seat="${player.seatIndex}">
        <div class="tag-header">
          <span class="tag-name">${player.name}</span>
          ${dealerDot}
          ${winTag}
        </div>
        <div class="tag-chips">
          ${FISH_CHIP_SVG}
          <span>${player.chips.toLocaleString('es-ES')}</span>
        </div>
        ${actionPill}
      </div>
    `;
  }

  private renderBettingDock(state: GameState): string {
    const human = state.players[0];
    const handHint =
      !human.folded && human.evaluatedHand
        ? `<span class="self-hand-pill">${human.evaluatedHand.name}</span>`
        : '';
    const dealerSelf =
      state.dealerIndex === 0 ? `<span class="tag-dealer" title="Dealer">D</span>` : '';

    const selfSummary = `
      <div class="self-summary-pill">
        <span class="self-label">${human.name}</span>
        ${dealerSelf}
        <span class="self-chips">${FISH_CHIP_SVG} ${human.chips.toLocaleString('es-ES')}</span>
        ${handHint}
      </div>
    `;

    if (state.street === 'idle') {
      if (this.engine.getSeatedNpcCount() === 0) {
        return `
          ${selfSummary}
          <div class="dock-inner dock-center">
            <div class="dock-message">No hay pingüinos sentados en la mesa</div>
            <button class="btn btn-gold btn-lg" data-npc-action="toggle-panel">🐧 Llamar Pingüinos</button>
          </div>
        `;
      }
      return `
        ${selfSummary}
        <div class="dock-inner dock-center">
          <button class="btn btn-gold btn-lg" data-action="start-hand">Repartir Cartas</button>
        </div>
      `;
    }

    if (state.street === 'showdown') {
      if (this.engine.getSeatedNpcCount() === 0) {
        return `
          ${selfSummary}
          <div class="dock-inner dock-center">
            <div class="dock-message">Mesa vacía — llama al menos a 1 pingüino para seguir</div>
            <button class="btn btn-gold btn-lg" data-npc-action="toggle-panel">🐧 Llamar Pingüinos</button>
          </div>
        `;
      }
      if (this.engine.isHumanBusted()) {
        return `
          ${selfSummary}
          <div class="dock-inner dock-center">
            <div class="dock-message">Te quedaste sin peces dorados</div>
            <button class="btn btn-gold btn-lg" data-action="next-hand">
              ${FISH_CHIP_SVG} Recargar +${STARTING_CHIPS.toLocaleString('es-ES')}
            </button>
          </div>
        `;
      }

      if (this.engine.isTableClearedByHuman()) {
        return `
          ${selfSummary}
          <div class="dock-inner dock-center">
            <div class="dock-message dock-victory">¡Campeón del Iceberg Lounge!</div>
            <button class="btn btn-gold btn-lg" data-action="next-hand">Invitar Nueva Mesa</button>
          </div>
        `;
      }

      return `
        ${selfSummary}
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
        ${selfSummary}
        <div class="dock-inner dock-center">
          <div class="dock-waiting">
            <span class="pulse-dot"></span>
            <span>${waitText}</span>
          </div>
        </div>
      `;
    }

    const c = this.engine.getActionConstraints();
    if (!c) return selfSummary;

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
      ${selfSummary}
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
            <p>Observa tus <strong>2 cartas privadas en 3D</strong> frente a ti y combínalas con las <strong>5 comunitarias</strong> del centro de la mesa. Mueve el ratón ligeramente para mirar a tus rivales.</p>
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
    const hasActiveAllIn = state.players.some((p) => !p.folded && !p.eliminated && p.allIn);

    const sidePotsHtml =
      state.pots.length > 1 && (hasActiveAllIn || state.street === 'showdown')
        ? `<div class="side-pots">
            ${state.pots
              .map(
                (p, i) =>
                  `<span class="side-pot-pill">${i === 0 ? 'Principal' : `Sec. ${i}`}: ${p.amount}</span>`
              )
              .join('')}
          </div>`
        : '';

    const seatLabels = ['', 'Silla Oeste', 'Silla Noroeste', 'Silla Noreste', 'Silla Este'];
    const npcSeats: NpcSeatInfo[] = state.players.slice(1).map((p) => ({
      game: 'poker',
      seatIndex: p.seatIndex,
      seatLabel: seatLabels[p.seatIndex] ?? `Silla ${p.seatIndex}`,
      npcName: p.name,
      occupied: p.seated,
      extraInfo: `${p.chips.toLocaleString('es-ES')} peces${p.seated && p.eliminated ? ' · Entra en la siguiente mano' : ''}`,
    }));

    this.root.innerHTML = `
      <div class="fp-poker-hud">
        <div class="rival-tags-layer">
          ${state.players.map((p) => this.renderRivalTag(p, state)).join('')}
        </div>

        <header class="top-hud fp-top-hud">
          <div class="fp-pot-cluster">
            <div class="pot-banner">
              ${FISH_CHIP_SVG}
              <span class="pot-label">Bote</span>
              <span class="pot-amount">${totalPot.toLocaleString('es-ES')}</span>
            </div>
            <div class="table-status-pill">${state.statusMessage}</div>
            ${sidePotsHtml}
          </div>

          <div class="hud-actions">
            <div class="wins-pill" title="Manos ganadas">
              <span>🏆</span>
              <span>${state.handsWonByHuman}</span>
            </div>
            ${renderUtilityGroup(`
              ${renderNpcSeatsButton(npcSeats, this.showNpcModal)}
              <button class="icon-btn" data-action="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
                ${isMuted ? '🔇' : '🔊'}
              </button>
              <button class="icon-btn" data-action="open-rules" title="Reglas y jerarquía" aria-label="Reglas">
                ?
              </button>
            `)}
            <button class="standup-btn" data-action="stand-up" title="Volver a caminar por el casino (Esc)">
              <span>← <span class="pg-hide-mobile">Levantarse</span></span>
              <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        <footer class="betting-dock fp-betting-dock">
          ${this.renderBettingDock(state)}
        </footer>

        ${renderNpcSeatsModal(
          "Texas Hold'em",
          npcSeats,
          this.showNpcModal,
          'Puedes echar o llamar pingüinos en cualquier momento. Necesitas al menos 1 NPC sentado para repartir.'
        )}
        ${this.renderRulesModal()}
      </div>
    `;

    this.rivalTagEls.clear();
    this.lastAnchorTransform.clear();

    if (this.lastAnchors.length > 0) {
      this.updateSeatAnchors(this.lastAnchors);
    }

    this.bindDomEvents();
    bindUtilityGroup(this.root);
  }

  private computeSharedConstraints(
    snap: SharedPokerSnapshot,
    seatIndex: number
  ): ActionConstraints | null {
    if (seatIndex < 0 || snap.street === 'idle' || snap.street === 'showdown') return null;
    const p = snap.seats[seatIndex];
    if (!p || p.folded || p.allIn || p.eliminated) return null;
    const callAmount = Math.max(0, snap.currentBet - p.currentBet);
    const actualCall = Math.min(callAmount, p.chips);
    const canCheck = callAmount === 0;
    const canCall = callAmount > 0 && p.chips > 0;
    const maxRaiseTo = p.currentBet + p.chips;
    const desiredMin =
      snap.currentBet === 0 ? snap.bigBlind : snap.currentBet + snap.minRaiseDelta;
    const canRaise = p.chips > callAmount;
    const minRaiseTo = Math.min(maxRaiseTo, desiredMin);
    const potTotal = snap.seats.reduce((sum, s) => sum + s.totalContribution, 0);
    return {
      canCheck,
      canCall,
      callAmount: actualCall,
      canRaise,
      minRaiseTo,
      maxRaiseTo,
      potTotal,
    };
  }

  private renderShared(view: SharedPokerViewState): void {
    const snap = view.snapshot;
    const myId = this.sharedSession?.getLocalPlayerId() ?? 'human';
    const localSeatIdx = snap.seats.findIndex((s) => s.seated && s.isHuman && s.id === myId);
    const shift = localSeatIdx >= 0 ? localSeatIdx : 0;
    const n = snap.seats.length;
    const mapIdx = (hostIdx: number) => (hostIdx < 0 ? -1 : (hostIdx - shift + n) % n);

    const localSeat: SharedPokerSeatSnapshot | undefined =
      localSeatIdx >= 0 ? snap.seats[localSeatIdx] : undefined;
    const totalPot = snap.seats.reduce((sum, s) => sum + s.totalContribution, 0);
    const isMuted = this.sound.isMuted();
    const secsLeft =
      snap.turnDeadlineAt !== null
        ? Math.max(0, Math.ceil((snap.turnDeadlineAt - Date.now()) / 1000))
        : null;

    const rivalTagsHtml = snap.seats
      .map((s, hostIdx) => {
        const visualSeat = mapIdx(hostIdx);
        if (visualSeat === 0 || !s.seated || s.eliminated) return '';
        const isActive = snap.activePlayerIndex === hostIdx && snap.street !== 'showdown';
        const isDealer = snap.dealerIndex === hostIdx;
        const isWinner = snap.street === 'showdown' && s.wonAmount > 0;
        const classes = [
          'rival-tag',
          isActive ? 'is-active' : '',
          s.folded ? 'is-folded' : '',
          isWinner ? 'is-winner' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const dealerDot = isDealer ? `<span class="tag-dealer" title="Dealer">D</span>` : '';
        const winTag = isWinner ? `<span class="tag-win">+${s.wonAmount}</span>` : '';
        const humanBadge = s.isHuman ? `<span class="tag-human-badge" title="Jugador humano">👤</span>` : '';
        const actionText =
          snap.street === 'showdown' && !s.folded && s.evaluatedHand
            ? s.evaluatedHand.name
            : s.lastAction;
        const actionPill = actionText
          ? `<div class="tag-action ${s.folded ? 'is-fold' : s.allIn ? 'is-allin' : ''}">${actionText}</div>`
          : '';
        return `
          <div class="${classes}" data-seat="${visualSeat}">
            <div class="tag-header">
              ${humanBadge}
              <span class="tag-name">${s.name}</span>
              ${dealerDot}
              ${winTag}
            </div>
            <div class="tag-chips">
              ${FISH_CHIP_SVG}
              <span>${s.chips.toLocaleString('es-ES')}</span>
            </div>
            ${actionPill}
          </div>
        `;
      })
      .join('');

    const handEval = view.privatePayload?.evaluatedHand ?? localSeat?.evaluatedHand;
    const handHint =
      localSeat && !localSeat.folded && handEval
        ? `<span class="self-hand-pill">${handEval.name}</span>`
        : '';
    const dealerSelf =
      localSeatIdx >= 0 && snap.dealerIndex === localSeatIdx
        ? `<span class="tag-dealer" title="Dealer">D</span>`
        : '';

    const selfSummary = `
      <div class="self-summary-pill">
        <span class="self-label">${localSeat?.name ?? this.engine.getState().players[0]?.name ?? 'PinguAllIn'}</span>
        ${dealerSelf}
        <span class="self-chips">${FISH_CHIP_SVG} ${(localSeat?.chips ?? 0).toLocaleString('es-ES')}</span>
        ${handHint}
      </div>
    `;

    let dockHtml = '';
    const fundedCount = snap.seats.filter((s) => s.seated && s.chips > 0).length;

    if (snap.street === 'idle' || snap.street === 'showdown') {
      if (localSeat && localSeat.chips <= 0) {
        dockHtml = `
          ${selfSummary}
          <div class="dock-inner dock-center">
            <div class="dock-message">Te quedaste sin peces dorados</div>
            <button class="btn btn-gold btn-lg" data-shared-poker="rebuy">
              ${FISH_CHIP_SVG} Recargar +${STARTING_CHIPS.toLocaleString('es-ES')}
            </button>
          </div>
        `;
      } else if (fundedCount < 2) {
        dockHtml = `
          ${selfSummary}
          <div class="dock-inner dock-center">
            <div class="dock-waiting">
              <span class="pulse-dot"></span>
              <span>${snap.fillWithBots ? 'Esperando jugadores con fichas...' : 'Solo humanos: espera a que otro amigo se siente en la mesa'}</span>
            </div>
          </div>
        `;
      } else {
        dockHtml = `
          ${selfSummary}
          <div class="dock-inner dock-center">
            <div class="dock-message">${snap.statusMessage}</div>
            <button class="btn btn-gold btn-lg" data-shared-poker="start-hand">
              ${snap.street === 'showdown' ? 'Siguiente Mano' : 'Repartir Cartas'}
            </button>
          </div>
        `;
      }
    } else {
      const activeSeat = snap.seats[snap.activePlayerIndex];
      const isMyTurn = Boolean(activeSeat && activeSeat.isHuman && activeSeat.id === myId);
      const timerBadge =
        secsLeft !== null ? `<span class="shared-turn-countdown">${secsLeft}s</span>` : '';

      if (!isMyTurn) {
        const waitText = snap.isRunout
          ? 'All-In — Revelando cartas comunitarias...'
          : activeSeat
          ? `Turno de ${activeSeat.name}...`
          : snap.statusMessage;
        dockHtml = `
          ${selfSummary}
          <div class="dock-inner dock-center">
            <div class="dock-waiting">
              <span class="pulse-dot"></span>
              <span>${waitText}</span>
              ${timerBadge}
            </div>
          </div>
        `;
      } else {
        const c = this.computeSharedConstraints(snap, snap.activePlayerIndex);
        if (c) {
          const currentRaise = Math.max(
            c.minRaiseTo,
            Math.min(c.maxRaiseTo, this.raiseValue || c.minRaiseTo)
          );
          this.raiseValue = currentRaise;
          const halfPot = Math.max(
            c.minRaiseTo,
            Math.min(
              c.maxRaiseTo,
              Math.round((snap.currentBet + Math.max(snap.bigBlind, c.potTotal * 0.5)) / 5) * 5
            )
          );
          const fullPot = Math.max(
            c.minRaiseTo,
            Math.min(
              c.maxRaiseTo,
              Math.round((snap.currentBet + Math.max(snap.bigBlind, c.potTotal)) / 5) * 5
            )
          );
          const raiseVerb =
            currentRaise >= c.maxRaiseTo
              ? 'All-In'
              : snap.currentBet === 0
              ? 'Apostar'
              : 'Subir a';
          const raiseControls = c.canRaise
            ? `
              <div class="raise-cluster">
                <div class="quick-bets">
                  <button class="btn-chip-preset" data-shared-preset="${c.minRaiseTo}">Mín</button>
                  <button class="btn-chip-preset" data-shared-preset="${halfPot}">½ Bote</button>
                  <button class="btn-chip-preset" data-shared-preset="${fullPot}">Bote</button>
                  <button class="btn-chip-preset" data-shared-preset="${c.maxRaiseTo}">All-In</button>
                </div>
                <div class="slider-row">
                  <input type="range" class="raise-slider shared-raise-slider" min="${c.minRaiseTo}" max="${c.maxRaiseTo}" step="5" value="${currentRaise}" aria-label="Cantidad de apuesta" />
                  <span class="raise-readout">${currentRaise}</span>
                </div>
              </div>
              <button class="btn btn-gold" data-shared-poker="raise">
                <span>${raiseVerb}</span>
                <strong class="btn-raise-amount">${currentRaise}</strong>
              </button>
            `
            : '';

          dockHtml = `
            ${selfSummary}
            <div class="dock-inner dock-controls">
              <span class="shared-your-turn-pill">¡Tu turno! ${timerBadge}</span>
              <button class="btn btn-fold" data-shared-poker="fold" title="Atajo: F">Retirarse</button>
              ${
                c.canCheck
                  ? `<button class="btn btn-call" data-shared-poker="check" title="Atajo: C">Pasar</button>`
                  : `<button class="btn btn-call" data-shared-poker="call" title="Atajo: C">Igualar <strong>${c.callAmount}</strong></button>`
              }
              ${raiseControls}
            </div>
          `;
        }
      }
    }

    const botsToggleBtn = `
      <button class="shared-bots-toggle ${snap.fillWithBots ? 'is-on' : 'is-off'}" data-shared-poker="toggle-bots" title="Alternar relleno de asientos vacíos con bots">
        ${snap.fillWithBots ? '🤖 Bots: ON' : '👥 Solo Humanos'}
      </button>
    `;

    this.root.innerHTML = `
      <div class="fp-poker-hud">
        <div class="rival-tags-layer">
          ${rivalTagsHtml}
        </div>

        <header class="top-hud fp-top-hud">
          <div class="fp-pot-cluster">
            <div class="pot-banner">
              ${FISH_CHIP_SVG}
              <span class="pot-label">Bote</span>
              <span class="pot-amount">${totalPot.toLocaleString('es-ES')}</span>
            </div>
            <div class="shared-table-badge">
              <span>🌐 Mesa Compartida · ${snap.humanCount} ${snap.humanCount === 1 ? 'humano' : 'humanos'}</span>
            </div>
            <div class="table-status-pill">${snap.statusMessage}</div>
          </div>

          <div class="hud-actions">
            ${renderUtilityGroup(`
              ${botsToggleBtn}
              <button class="icon-btn" data-shared-poker="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
                ${isMuted ? '🔇' : '🔊'}
              </button>
              <button class="icon-btn" data-shared-poker="open-rules" title="Reglas" aria-label="Reglas">?</button>
            `)}
            <button class="standup-btn" data-shared-poker="stand-up" title="Levantarse de la mesa (Esc)">
              <span>← <span class="pg-hide-mobile">Levantarse</span></span>
              <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        <footer class="betting-dock fp-betting-dock">
          ${dockHtml}
        </footer>

        ${this.renderRulesModal()}
      </div>
    `;

    this.rivalTagEls.clear();
    this.lastAnchorTransform.clear();
    if (this.lastAnchors.length > 0) {
      this.updateSeatAnchors(this.lastAnchors);
    }

    this.bindSharedDomEvents(snap);
    bindUtilityGroup(this.root);
  }

  private bindSharedDomEvents(snap: SharedPokerSnapshot): void {
    this.root.querySelectorAll<HTMLElement>('[data-shared-poker]').forEach((el) => {
      el.addEventListener('click', () => {
        this.sound.unlock();
        const act = el.dataset.sharedPoker;
        if (!this.sharedSession) return;
        switch (act) {
          case 'start-hand':
            this.sharedSession.submitAction({ type: 'start_hand' });
            break;
          case 'rebuy':
            this.sharedSession.submitAction({ type: 'rebuy', amount: STARTING_CHIPS });
            break;
          case 'fold':
            this.sharedSession.submitAction({ type: 'fold' });
            break;
          case 'check':
            this.sharedSession.submitAction({ type: 'check' });
            break;
          case 'call':
            this.sharedSession.submitAction({ type: 'call' });
            break;
          case 'raise':
            this.sharedSession.submitAction({ type: 'raise', amount: this.raiseValue });
            break;
          case 'toggle-bots':
            this.sharedSession.setFillWithBots(!snap.fillWithBots);
            break;
          case 'stand-up':
            this.options.onStandUp?.();
            break;
          case 'toggle-mute':
            this.sound.toggleMute();
            this.options.onSoundToggle?.();
            this.refresh();
            break;
          case 'open-rules':
            this.showRulesModal = true;
            this.refresh();
            break;
        }
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-action="close-rules"]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (el.classList.contains('modal-backdrop') && e.target !== el) return;
        this.showRulesModal = false;
        this.refresh();
      });
    });

    const slider = this.root.querySelector<HTMLInputElement>('.shared-raise-slider');
    const readout = this.root.querySelector<HTMLElement>('.raise-readout');
    const raiseAmountLabel = this.root.querySelector<HTMLElement>('.btn-raise-amount');
    const updateRaiseUi = (val: number) => {
      this.raiseValue = val;
      if (slider) slider.value = String(val);
      if (readout) readout.textContent = String(val);
      if (raiseAmountLabel) raiseAmountLabel.textContent = String(val);
    };
    slider?.addEventListener('input', () => updateRaiseUi(Number(slider.value)));
    this.root.querySelectorAll<HTMLButtonElement>('[data-shared-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.unlock();
        updateRaiseUi(Number(btn.dataset.sharedPreset));
      });
    });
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

    bindNpcSeatsEvents(this.root, {
      onToggleOpen: () => {
        this.sound.unlock();
        this.showRulesModal = false;
        this.showNpcModal = !this.showNpcModal;
        this.render(this.engine.getState());
      },
      onClose: () => {
        this.showNpcModal = false;
        this.render(this.engine.getState());
      },
      onSetSeat: (seatIndex, occupied) => {
        this.sound.unlock();
        if (this.engine.setSeatOccupied(seatIndex, occupied)) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
        }
      },
      onSetAll: (occupied) => {
        this.sound.unlock();
        let changed = false;
        for (let i = 1; i <= 4; i++) {
          if (this.engine.setSeatOccupied(i, occupied)) changed = true;
        }
        if (changed) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
        }
      },
    });
  }
}
