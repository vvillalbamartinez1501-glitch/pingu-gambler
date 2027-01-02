import { EconomyManager } from '../economy/economyManager';
import {
  SharedBlackjackAction,
  SharedBlackjackPhase,
  SharedBlackjackSeatSnapshot,
  SharedBlackjackSnapshot,
  SharedTablePlayerProfile,
} from '../multiplayer/sharedTableSession';
import { createDeck, shuffleDeck } from '../poker/deck';
import { STARTING_CHIPS } from '../poker/engine';
import { Card } from '../poker/types';
import { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';
import {
  BJ_BET_STEPS,
  BlackjackEvent,
  BlackjackOutcome,
  HandScore,
  scoreBlackjackHand,
} from './blackjackEngine';

export const BJ_TURN_DURATION_MS = 20_000;
const DECK_COUNT = 6;
const RESHUFFLE_THRESHOLD = 60;
const SEAT_LABELS = ['Silla Izq.', 'Silla Centro', 'Silla Der.'];
const SEAT_PRIORITY = [1, 0, 2]; // First human takes Center, then Left, then Right

interface BotSeatConfig {
  name: string;
  preset: ChibiPenguinPreset;
}

const BJ_BOT_CONFIGS: BotSeatConfig[] = [
  { name: 'Lady Frost', preset: 'monocle' },
  { name: 'Sir Reginald', preset: 'tophat' },
  { name: 'Chill Bill', preset: 'sunglasses' },
];

interface InternalBjSeat {
  seatIndex: number;
  seatLabel: string;
  playerId: string | null;
  name: string;
  preset: ChibiPenguinPreset;
  isHuman: boolean;
  occupied: boolean;
  pendingLeave: boolean;
  ready: boolean;
  bet: number;
  activeBet: number;
  cards: Card[];
  score: HandScore;
  outcome: BlackjackOutcome;
  payout: number;
  acted: boolean;
}

function cardVisibleValue(card: Card): number {
  if (card.rank === 14) return 11;
  if (card.rank >= 10) return 10;
  return card.rank;
}

function createEmptyBjSeat(seatIndex: number): InternalBjSeat {
  return {
    seatIndex,
    seatLabel: SEAT_LABELS[seatIndex] ?? `Silla ${seatIndex + 1}`,
    playerId: null,
    name: `Libre`,
    preset: 'scarf',
    isHuman: false,
    occupied: false,
    pendingLeave: false,
    ready: false,
    bet: BJ_BET_STEPS[1],
    activeBet: 0,
    cards: [],
    score: scoreBlackjackHand([]),
    outcome: 'none',
    payout: 0,
    acted: false,
  };
}

function createBotBjSeat(seatIndex: number): InternalBjSeat {
  const cfg = BJ_BOT_CONFIGS[seatIndex % BJ_BOT_CONFIGS.length];
  return {
    seatIndex,
    seatLabel: SEAT_LABELS[seatIndex] ?? `Silla ${seatIndex + 1}`,
    playerId: null,
    name: cfg.name,
    preset: cfg.preset,
    isHuman: false,
    occupied: true,
    pendingLeave: false,
    ready: true,
    bet: 20,
    activeBet: 0,
    cards: [],
    score: scoreBlackjackHand([]),
    outcome: 'none',
    payout: 0,
    acted: false,
  };
}

/**
 * Host-authoritative Blackjack engine for multiplayer shared tables (up to 3 human seats + shared 6-deck shoe).
 * - All seated humans play against the same Croupier from the same 6-deck shoe in turn order.
 * - Integrates atomically with EconomyManager (competitive & shared_pot) without double debits.
 * - Handles mid-hand disconnects / stand-ups cleanly by auto-standing and advancing the turn.
 */
export class SharedBlackjackHost {
  private readonly economy: EconomyManager;
  private readonly resolveEconomyId: (netPlayerId: string) => string;
  private readonly onEconomyMutated?: () => void;

  private shoe: Card[] = [];
  private seats: InternalBjSeat[] = [];
  private fillWithBots = true;
  private revision = 0;

  private handNumber = 0;
  private phase: SharedBlackjackPhase = 'betting';
  private activeSeatIndex = -1;
  private dealerCards: Card[] = [];
  private dealerHoleRevealed = false;
  private dealerScore: HandScore = scoreBlackjackHand([]);
  private dealerVisibleScore = 0;
  private statusMessage = 'Ajusta tu apuesta y pulsa Repartir';
  private turnDeadlineAt: number | null = null;

  private listeners: Array<(event?: BlackjackEvent, actorId?: string) => void> = [];

  constructor(
    economy: EconomyManager,
    resolveEconomyId: (netPlayerId: string) => string,
    onEconomyMutated?: () => void
  ) {
    this.economy = economy;
    this.resolveEconomyId = resolveEconomyId;
    this.onEconomyMutated = onEconomyMutated;
    this.buildShoe();
    for (let i = 0; i < 3; i++) {
      this.seats.push(createEmptyBjSeat(i));
    }
  }

  public subscribe(listener: (event?: BlackjackEvent, actorId?: string) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public getHumanCount(): number {
    return this.seats.filter((s) => s.occupied && s.isHuman && !s.pendingLeave).length;
  }

  public getSeatedHumanIds(): string[] {
    return this.seats
      .filter((s) => s.occupied && s.isHuman && !s.pendingLeave && s.playerId)
      .map((s) => s.playerId!);
  }

  public getPhase(): SharedBlackjackPhase {
    return this.phase;
  }

  public isFillWithBots(): boolean {
    return this.fillWithBots;
  }

  public sitHuman(profile: SharedTablePlayerProfile): number {
    const existing = this.seats.find((s) => s.isHuman && s.playerId === profile.id);
    if (existing) {
      existing.name = profile.name;
      existing.preset = profile.preset;
      existing.pendingLeave = false;
      this.emit({ type: 'seat_changed' }, profile.id);
      return existing.seatIndex;
    }

    // Priority: empty seat first (Center -> Left -> Right), then replace a bot seat
    let targetIdx = SEAT_PRIORITY.find((idx) => !this.seats[idx].occupied) ?? -1;
    if (targetIdx === -1) {
      targetIdx = SEAT_PRIORITY.find((idx) => !this.seats[idx].isHuman) ?? -1;
    }
    if (targetIdx === -1) return -1;

    const isMidHand = this.phase === 'player_turns' || this.phase === 'dealer_turn';
    this.seats[targetIdx] = {
      seatIndex: targetIdx,
      seatLabel: SEAT_LABELS[targetIdx] ?? `Silla ${targetIdx + 1}`,
      playerId: profile.id,
      name: profile.name,
      preset: profile.preset,
      isHuman: true,
      occupied: true,
      pendingLeave: false,
      ready: false,
      bet: BJ_BET_STEPS[1],
      activeBet: 0,
      cards: [],
      score: scoreBlackjackHand([]),
      outcome: 'none',
      payout: 0,
      acted: isMidHand,
    };

    if (this.fillWithBots) {
      this.populateBots();
    }

    this.statusMessage = `${profile.name} se sentó en ${this.seats[targetIdx].seatLabel}`;
    this.emit({ type: 'seat_changed' }, profile.id);
    return targetIdx;
  }

  public leaveHuman(playerId: string, options?: { kicked?: boolean }): boolean {
    const idx = this.seats.findIndex((s) => s.isHuman && s.playerId === playerId);
    if (idx === -1) return false;

    const seat = this.seats[idx];
    const leavingName = seat.name;
    const kicked = Boolean(options?.kicked);
    const isMidHand = this.phase === 'player_turns' || this.phase === 'dealer_turn';

    if (isMidHand && seat.cards.length > 0) {
      const wasTurn = this.phase === 'player_turns' && this.activeSeatIndex === idx;

      if (kicked) {
        // Policy on kick: in Shared Pot mode, cleanly refund the unresolved bet so the pot stays intact,
        // free the seat immediately, and advance turns so the hand never stalls.
        if (this.economy.getMode() === 'shared_pot' && seat.activeBet > 0) {
          this.economy.reportCredit(
            seat.activeBet,
            'Apuesta anulada (expulsado)',
            this.economy.getLocalPlayerId()
          );
          this.onEconomyMutated?.();
        }
        this.seats[idx] = createEmptyBjSeat(idx);
        if (this.getHumanCount() === 0) {
          this.resetToBetting();
          return true;
        }
        this.statusMessage = `${leavingName} fue expulsado de la mesa`;
        this.emit({ type: 'seat_changed' }, playerId);
        if (wasTurn) {
          this.advanceToNextHumanOrDealer();
        }
        return true;
      }

      // Auto-stand cleanly so already-placed bet still resolves against dealer without hanging
      seat.pendingLeave = true;
      seat.acted = true;
      this.statusMessage = `${leavingName} dejó la mesa (se planta automáticamente)`;
      this.emit({ type: 'seat_changed' }, playerId);
      if (wasTurn) {
        this.advanceToNextHumanOrDealer();
      }
      return true;
    }

    this.seats[idx] = createEmptyBjSeat(idx);
    if (this.getHumanCount() === 0) {
      this.resetToBetting();
      return true;
    }
    if (this.fillWithBots) {
      this.populateBots();
    }
    this.statusMessage = kicked
      ? `${leavingName} fue expulsado de la mesa`
      : `${leavingName} se levantó de la mesa`;
    this.emit({ type: 'seat_changed' }, playerId);
    return true;
  }

  public setFillWithBots(fill: boolean): void {
    if (this.fillWithBots === fill) return;
    this.fillWithBots = fill;
    if (fill) {
      if (this.getHumanCount() > 0) {
        this.populateBots();
      }
    } else {
      for (let i = 0; i < this.seats.length; i++) {
        if (this.seats[i].occupied && !this.seats[i].isHuman) {
          this.seats[i] = createEmptyBjSeat(i);
        }
      }
    }
    this.emit({ type: 'seat_changed' });
  }

  public applyHumanAction(playerId: string, action: SharedBlackjackAction): boolean {
    const seatIdx = this.seats.findIndex(
      (s) => s.occupied && s.isHuman && !s.pendingLeave && s.playerId === playerId
    );
    if (seatIdx === -1) return false;
    const seat = this.seats[seatIdx];

    if (action.type === 'rebuy') {
      if (this.phase === 'player_turns' || this.phase === 'dealer_turn') return false;
      const amount = Math.max(100, Math.floor(action.amount ?? STARTING_CHIPS));
      this.economy.reportCredit(amount, 'Recarga', this.resolveEconomyId(playerId));
      this.onEconomyMutated?.();
      this.statusMessage = `${seat.name} recargó +${amount} peces dorados`;
      this.emit({ type: 'bet_changed' }, playerId);
      return true;
    }

    if (action.type === 'set_bet') {
      if (this.phase !== 'betting' && this.phase !== 'resolved') return false;
      if (!BJ_BET_STEPS.includes(action.bet)) return false;
      seat.bet = action.bet;
      seat.ready = false;
      this.emit({ type: 'bet_changed' }, playerId);
      return true;
    }

    if (action.type === 'toggle_ready') {
      if (this.phase !== 'betting' && this.phase !== 'resolved') return false;
      const bal = this.economy.getPlayerBalance(this.resolveEconomyId(playerId));
      if (!seat.ready && bal < seat.bet) return false;
      seat.ready = !seat.ready;
      const humans = this.seats.filter((s) => s.occupied && s.isHuman && !s.pendingLeave);
      const allReady = humans.length > 0 && humans.every((h) => h.ready);
      if (allReady) {
        return this.startDeal();
      }
      this.statusMessage = seat.ready
        ? `${seat.name} está listo (${seat.bet})`
        : `${seat.name} ajustando apuesta`;
      this.emit({ type: 'bet_changed' }, playerId);
      return true;
    }

    if (action.type === 'deal') {
      if (this.phase !== 'betting' && this.phase !== 'resolved') return false;
      return this.startDeal();
    }

    // Turn-based actions
    if (this.phase !== 'player_turns' || this.activeSeatIndex !== seatIdx) {
      return false;
    }

    if (action.type === 'hit') {
      seat.cards.push(this.drawCard());
      seat.score = scoreBlackjackHand(seat.cards);

      if (seat.score.isBust) {
        seat.outcome = 'bust';
        seat.acted = true;
        this.statusMessage = `${seat.name} se pasó (${seat.score.total})`;
        this.emit({ type: 'player_hit' }, playerId);
        this.advanceToNextHumanOrDealer();
        return true;
      }

      if (seat.score.total === 21) {
        seat.acted = true;
        this.statusMessage = `¡${seat.name} alcanza 21!`;
        this.emit({ type: 'player_hit' }, playerId);
        this.advanceToNextHumanOrDealer();
        return true;
      }

      this.statusMessage = `${seat.name} pide carta (${seat.score.total})`;
      this.armTurnTimer();
      this.emit({ type: 'player_hit' }, playerId);
      return true;
    }

    if (action.type === 'stand') {
      seat.acted = true;
      this.statusMessage = `${seat.name} se planta en ${seat.score.total}`;
      this.emit({ type: 'bet_changed' }, playerId);
      this.advanceToNextHumanOrDealer();
      return true;
    }

    if (action.type === 'double') {
      if (seat.cards.length !== 2) return false;
      const econId = this.resolveEconomyId(playerId);
      const debit = this.economy.requestDebit(seat.activeBet, 'Blackjack', econId);
      if (!debit.ok) return false;
      this.onEconomyMutated?.();

      seat.activeBet += seat.activeBet;
      seat.cards.push(this.drawCard());
      seat.score = scoreBlackjackHand(seat.cards);
      seat.acted = true;

      if (seat.score.isBust) {
        seat.outcome = 'bust';
        this.statusMessage = `${seat.name} dobló y se pasó (${seat.score.total})`;
      } else {
        this.statusMessage = `${seat.name} dobló a ${seat.score.total}`;
      }
      this.emit({ type: 'double_down' }, playerId);
      this.advanceToNextHumanOrDealer();
      return true;
    }

    return false;
  }

  public checkTurnTimeout(now = Date.now()): boolean {
    if (
      this.phase !== 'player_turns' ||
      this.turnDeadlineAt === null ||
      now < this.turnDeadlineAt ||
      this.activeSeatIndex < 0
    ) {
      return false;
    }
    const seat = this.seats[this.activeSeatIndex];
    if (!seat || !seat.isHuman) {
      this.turnDeadlineAt = null;
      return false;
    }
    seat.acted = true;
    this.statusMessage = `Tiempo agotado — ${seat.name} se planta en ${seat.score.total}`;
    this.emit({ type: 'bet_changed' }, seat.playerId ?? undefined);
    this.advanceToNextHumanOrDealer();
    return true;
  }

  public stepDealer(): boolean {
    if (this.phase !== 'dealer_turn') return false;

    if (this.dealerScore.total < 17) {
      this.dealerCards.push(this.drawCard());
      this.recomputeDealerScore();
      this.statusMessage = `El crupier pide carta (${this.dealerScore.total})`;
      this.emit({ type: 'dealer_hit' });
      return true;
    }

    this.resolveHand();
    return false;
  }

  public buildSnapshot(): SharedBlackjackSnapshot {
    return {
      tableId: 'blackjack',
      revision: this.revision,
      fillWithBots: this.fillWithBots,
      humanCount: this.getHumanCount(),
      handNumber: this.handNumber,
      phase: this.phase,
      activeSeatIndex: this.activeSeatIndex,
      dealerCards: this.dealerCards.map((c) => ({ ...c })),
      dealerHoleRevealed: this.dealerHoleRevealed,
      dealerScore: { ...this.dealerScore },
      dealerVisibleScore: this.dealerVisibleScore,
      shoeRemaining: this.shoe.length,
      statusMessage: this.statusMessage,
      seats: this.seats.map((s) => this.serializeSeat(s)),
      turnDeadlineAt: this.turnDeadlineAt,
      turnDurationMs: BJ_TURN_DURATION_MS,
    };
  }

  private serializeSeat(s: InternalBjSeat): SharedBlackjackSeatSnapshot {
    const balance =
      s.isHuman && s.playerId
        ? this.economy.getPlayerBalance(this.resolveEconomyId(s.playerId))
        : 650;
    const canDouble =
      this.phase === 'player_turns' &&
      this.activeSeatIndex === s.seatIndex &&
      s.isHuman &&
      s.cards.length === 2 &&
      balance >= s.activeBet;

    return {
      seatIndex: s.seatIndex,
      seatLabel: s.seatLabel,
      playerId: s.playerId,
      name: s.name,
      preset: s.preset,
      isHuman: s.isHuman,
      occupied: s.occupied,
      ready: s.ready,
      bet: s.bet,
      activeBet: s.activeBet,
      cards: s.cards.map((c) => ({ ...c })),
      score: { ...s.score },
      outcome: s.outcome,
      payout: s.payout,
      acted: s.acted,
      canDouble,
      balance,
    };
  }

  private startDeal(): boolean {
    // Cleanup any seats that left mid-previous-hand
    this.cleanupPendingLeaves();
    if (this.fillWithBots && this.getHumanCount() > 0) {
      this.populateBots();
    }

    if (this.shoe.length < RESHUFFLE_THRESHOLD) {
      this.buildShoe();
      this.emit({ type: 'reshuffle' });
    }

    // Debit each seated human's bet atomically via EconomyManager
    let fundedHumans = 0;
    const participatingSeats: InternalBjSeat[] = [];

    for (const s of this.seats) {
      s.cards = [];
      s.score = scoreBlackjackHand([]);
      s.outcome = 'none';
      s.payout = 0;
      s.activeBet = 0;
      s.acted = false;
      s.ready = false;

      if (!s.occupied) continue;

      if (s.isHuman && s.playerId) {
        const econId = this.resolveEconomyId(s.playerId);
        const debit = this.economy.requestDebit(s.bet, 'Blackjack', econId);
        if (debit.ok) {
          s.activeBet = s.bet;
          fundedHumans += 1;
          participatingSeats.push(s);
        } else {
          s.acted = true;
        }
      } else {
        s.activeBet = 20;
        participatingSeats.push(s);
      }
    }

    if (fundedHumans === 0) {
      this.statusMessage = 'Saldo insuficiente para repartir — recarga fichas';
      this.emit();
      return false;
    }

    this.onEconomyMutated?.();
    this.handNumber += 1;
    this.dealerHoleRevealed = false;
    this.dealerCards = [this.drawCard(), this.drawCard()];

    for (const s of participatingSeats) {
      s.cards = [this.drawCard(), this.drawCard()];
      s.score = scoreBlackjackHand(s.cards);
      if (s.isHuman && s.score.isBlackjack) {
        s.acted = true;
      }
    }

    this.recomputeDealerScore();

    // If dealer has Natural Blackjack, resolve immediately
    if (this.dealerScore.isBlackjack) {
      this.dealerHoleRevealed = true;
      this.recomputeDealerScore();
      this.resolveHand();
      return true;
    }

    this.phase = 'player_turns';
    this.activeSeatIndex = -1;
    this.emit({ type: 'deal' });
    this.advanceToNextHumanOrDealer();
    return true;
  }

  private advanceToNextHumanOrDealer(): void {
    const nextIdx = this.seats.findIndex(
      (s) => s.occupied && s.isHuman && s.cards.length > 0 && !s.acted && !s.score.isBust
    );

    if (nextIdx !== -1) {
      this.activeSeatIndex = nextIdx;
      this.armTurnTimer();
      const seat = this.seats[nextIdx];
      this.statusMessage = `Turno de ${seat.name} (${seat.score.total})`;
      this.emit();
      return;
    }

    // All human seats finished -> bots play, then dealer turn
    this.activeSeatIndex = -1;
    this.turnDeadlineAt = null;
    this.playBotHands();

    const anySurviving = this.seats.some(
      (s) => s.occupied && s.cards.length > 0 && !s.score.isBust
    );

    this.dealerHoleRevealed = true;
    this.recomputeDealerScore();

    if (!anySurviving) {
      this.resolveHand();
      return;
    }

    this.phase = 'dealer_turn';
    this.statusMessage = 'El crupier revela su carta oculta...';
    this.emit({ type: 'dealer_reveal' });
  }

  private playBotHands(): void {
    for (const s of this.seats) {
      if (!s.occupied || s.isHuman || s.cards.length === 0) continue;
      while (!s.score.isBust && s.score.total < 17) {
        s.cards.push(this.drawCard());
        s.score = scoreBlackjackHand(s.cards);
      }
      s.acted = true;
    }
  }

  private resolveHand(): void {
    const d = this.dealerScore;
    this.phase = 'resolved';
    this.activeSeatIndex = -1;
    this.turnDeadlineAt = null;
    this.dealerHoleRevealed = true;
    this.recomputeDealerScore();

    let anyEconomyCredit = false;
    const summaries: string[] = [];

    for (const s of this.seats) {
      if (!s.occupied || s.cards.length === 0) continue;
      const p = s.score;
      const bet = s.activeBet;

      if (p.isBust) {
        s.outcome = 'bust';
        s.payout = 0;
      } else if (p.isBlackjack && !d.isBlackjack) {
        s.outcome = 'blackjack';
        s.payout = Math.floor(bet * 2.5);
      } else if (d.isBlackjack && !p.isBlackjack) {
        s.outcome = 'lose';
        s.payout = 0;
      } else if (p.isBlackjack && d.isBlackjack) {
        s.outcome = 'push';
        s.payout = bet;
      } else if (d.isBust || p.total > d.total) {
        s.outcome = 'win';
        s.payout = bet * 2;
      } else if (p.total < d.total) {
        s.outcome = 'lose';
        s.payout = 0;
      } else {
        s.outcome = 'push';
        s.payout = bet;
      }

      if (s.isHuman && s.playerId) {
        if (s.payout > 0) {
          const creditRes = this.economy.reportCredit(
            s.payout,
            'Blackjack',
            this.resolveEconomyId(s.playerId)
          );
          if (!creditRes.ok && this.economy.getMode() === 'shared_pot') {
            this.economy.reportCredit(s.payout, 'Blackjack', this.economy.getLocalPlayerId());
          }
          anyEconomyCredit = true;
        }
        const label =
          s.outcome === 'blackjack'
            ? 'BJ!'
            : s.outcome === 'win'
            ? `+${s.payout - bet}`
            : s.outcome === 'push'
            ? 'Empate'
            : 'Pierde';
        summaries.push(`${s.name}: ${label}`);
      }
    }

    if (anyEconomyCredit) {
      this.onEconomyMutated?.();
    }

    this.statusMessage =
      summaries.length > 0
        ? `Crupier ${d.isBust ? 'se pasa' : d.total} · ${summaries.join(' · ')}`
        : `Crupier termina en ${d.total}`;

    this.cleanupPendingLeaves();
    this.emit({ type: 'resolved' });
  }

  private cleanupPendingLeaves(): void {
    for (let i = 0; i < this.seats.length; i++) {
      if (this.seats[i].pendingLeave) {
        this.seats[i] = createEmptyBjSeat(i);
      }
    }
    if (this.fillWithBots && this.getHumanCount() > 0) {
      this.populateBots();
    }
  }

  private populateBots(): void {
    for (let i = 0; i < this.seats.length; i++) {
      if (!this.seats[i].occupied) {
        this.seats[i] = createBotBjSeat(i);
      }
    }
  }

  private resetToBetting(): void {
    this.phase = 'betting';
    this.activeSeatIndex = -1;
    this.turnDeadlineAt = null;
    this.dealerCards = [];
    this.dealerHoleRevealed = false;
    this.dealerScore = scoreBlackjackHand([]);
    this.dealerVisibleScore = 0;
    for (let i = 0; i < this.seats.length; i++) {
      this.seats[i] = createEmptyBjSeat(i);
    }
    this.statusMessage = 'Ajusta tu apuesta y pulsa Repartir';
    this.emit();
  }

  private armTurnTimer(): void {
    this.turnDeadlineAt = Date.now() + BJ_TURN_DURATION_MS;
  }

  private buildShoe(): void {
    const cards: Card[] = [];
    for (let d = 0; d < DECK_COUNT; d++) {
      for (const c of createDeck()) {
        cards.push({ ...c, id: `${c.id}_d${d}` });
      }
    }
    this.shoe = shuffleDeck(cards);
  }

  private drawCard(): Card {
    if (this.shoe.length === 0) this.buildShoe();
    return this.shoe.pop()!;
  }

  private recomputeDealerScore(): void {
    this.dealerScore = scoreBlackjackHand(this.dealerCards);
    this.dealerVisibleScore = this.dealerHoleRevealed
      ? this.dealerScore.total
      : this.dealerCards.length > 0
      ? cardVisibleValue(this.dealerCards[0])
      : 0;
  }

  private emit(event?: BlackjackEvent, actorId?: string): void {
    this.revision += 1;
    for (const l of this.listeners) {
      l(event, actorId);
    }
  }
}
