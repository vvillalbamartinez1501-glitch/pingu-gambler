import { createDeck, shuffleDeck } from '../poker/deck';
import { Card } from '../poker/types';

export type BlackjackPhase = 'betting' | 'player_turn' | 'dealer_turn' | 'resolved';

export type BlackjackOutcome = 'none' | 'blackjack' | 'win' | 'lose' | 'bust' | 'push';

export type BlackjackEventType =
  | 'deal'
  | 'player_hit'
  | 'double_down'
  | 'dealer_reveal'
  | 'dealer_hit'
  | 'resolved'
  | 'bet_changed'
  | 'reshuffle'
  | 'seat_changed';

export interface BlackjackEvent {
  type: BlackjackEventType;
  outcome?: BlackjackOutcome;
}

export interface HandScore {
  total: number;
  isSoft: boolean;
  isBlackjack: boolean;
  isBust: boolean;
  canSplit: boolean;
}

export interface BlackjackNpcSeat {
  seatIndex: number;
  seatLabel: string;
  name: string;
  occupied: boolean;
  cards: Card[];
  score: HandScore;
  outcome: BlackjackOutcome;
  bet: number;
}

export interface BlackjackState {
  handNumber: number;
  phase: BlackjackPhase;
  bet: number;
  activeBet: number;
  playerCards: Card[];
  dealerCards: Card[];
  dealerHoleRevealed: boolean;
  playerScore: HandScore;
  dealerScore: HandScore;
  dealerVisibleScore: number;
  outcome: BlackjackOutcome;
  payout: number;
  statusMessage: string;
  canDouble: boolean;
  shoeRemaining: number;
  npcSeats: BlackjackNpcSeat[];
}

export const BJ_BET_STEPS = [10, 20, 50, 100, 250];
const DECK_COUNT = 6;
const RESHUFFLE_THRESHOLD = 60;

function cardPointValue(card: Card): number {
  if (card.rank === 14) return 11; // Ace
  if (card.rank >= 10) return 10;  // 10, J, Q, K
  return card.rank;
}

export function scoreBlackjackHand(cards: Card[]): HandScore {
  let total = 0;
  let acesAsEleven = 0;

  for (const c of cards) {
    const val = cardPointValue(c);
    total += val;
    if (c.rank === 14) acesAsEleven++;
  }

  while (total > 21 && acesAsEleven > 0) {
    total -= 10;
    acesAsEleven--;
  }

  const isSoft = acesAsEleven > 0 && total <= 21;
  const isBlackjack = cards.length === 2 && total === 21;
  const isBust = total > 21;
  const canSplit =
    cards.length === 2 && cardPointValue(cards[0]) === cardPointValue(cards[1]);

  return { total, isSoft, isBlackjack, isBust, canSplit };
}

export class BlackjackEngine {
  private shoe: Card[] = [];
  private betIndex = 1; // Default 20
  private state: BlackjackState;
  private listeners: Array<(state: BlackjackState, event?: BlackjackEvent) => void> = [];

  constructor() {
    this.buildShoe();
    this.state = {
      handNumber: 0,
      phase: 'betting',
      bet: BJ_BET_STEPS[this.betIndex],
      activeBet: 0,
      playerCards: [],
      dealerCards: [],
      dealerHoleRevealed: false,
      playerScore: scoreBlackjackHand([]),
      dealerScore: scoreBlackjackHand([]),
      dealerVisibleScore: 0,
      outcome: 'none',
      payout: 0,
      statusMessage: 'Ajusta tu apuesta y pulsa Repartir',
      canDouble: false,
      shoeRemaining: this.shoe.length,
      npcSeats: [
        {
          seatIndex: 0,
          seatLabel: 'Silla Izq.',
          name: 'Lady Frost',
          occupied: true,
          cards: [],
          score: scoreBlackjackHand([]),
          outcome: 'none',
          bet: 0,
        },
        {
          seatIndex: 1,
          seatLabel: 'Silla Der.',
          name: 'Chill Bill',
          occupied: true,
          cards: [],
          score: scoreBlackjackHand([]),
          outcome: 'none',
          bet: 0,
        },
      ],
    };
  }

  public getNpcSeats(): BlackjackNpcSeat[] {
    return this.state.npcSeats;
  }

  public setNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    const npc = this.state.npcSeats[seatIndex];
    if (!npc || npc.occupied === occupied) return false;
    npc.occupied = occupied;
    if (!occupied) {
      npc.cards = [];
      npc.score = scoreBlackjackHand([]);
      npc.outcome = 'none';
      npc.bet = 0;
    }
    this.emit({ type: 'seat_changed' });
    return true;
  }

  public getState(): BlackjackState {
    return this.state;
  }

  public subscribe(listener: (state: BlackjackState, event?: BlackjackEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private emit(event?: BlackjackEvent): void {
    this.state.shoeRemaining = this.shoe.length;
    for (const l of this.listeners) {
      l(this.state, event);
    }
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
    if (this.shoe.length === 0) {
      this.buildShoe();
    }
    return this.shoe.pop()!;
  }

  public increaseBet(): number {
    if (this.state.phase !== 'betting' && this.state.phase !== 'resolved') {
      return this.state.bet;
    }
    this.betIndex = Math.min(BJ_BET_STEPS.length - 1, this.betIndex + 1);
    this.state.bet = BJ_BET_STEPS[this.betIndex];
    this.emit({ type: 'bet_changed' });
    return this.state.bet;
  }

  public decreaseBet(): number {
    if (this.state.phase !== 'betting' && this.state.phase !== 'resolved') {
      return this.state.bet;
    }
    this.betIndex = Math.max(0, this.betIndex - 1);
    this.state.bet = BJ_BET_STEPS[this.betIndex];
    this.emit({ type: 'bet_changed' });
    return this.state.bet;
  }

  public isHandActive(): boolean {
    return this.state.phase === 'player_turn' || this.state.phase === 'dealer_turn';
  }

  /**
   * Starts a new Blackjack hand. Returns the bet amount to deduct from the shared bankroll,
   * or 0 if the deal could not start (insufficient chips or hand already active).
   */
  public deal(availableChips: number): number {
    if (this.isHandActive()) return 0;
    const bet = this.state.bet;
    if (availableChips < bet) return 0;

    if (this.shoe.length < RESHUFFLE_THRESHOLD) {
      this.buildShoe();
      this.emit({ type: 'reshuffle' });
    }

    this.state.handNumber += 1;
    this.state.activeBet = bet;
    this.state.outcome = 'none';
    this.state.payout = 0;
    this.state.dealerHoleRevealed = false;

    const p1 = this.drawCard();
    const d1 = this.drawCard();
    const p2 = this.drawCard();
    const d2 = this.drawCard();

    this.state.playerCards = [p1, p2];
    this.state.dealerCards = [d1, d2];

    // Deal 2 cards from the same 6-deck shoe to each occupied NPC chair
    for (const npc of this.state.npcSeats) {
      npc.outcome = 'none';
      if (npc.occupied) {
        npc.bet = Math.min(50, Math.max(10, bet));
        npc.cards = [this.drawCard(), this.drawCard()];
        npc.score = scoreBlackjackHand(npc.cards);
      } else {
        npc.bet = 0;
        npc.cards = [];
        npc.score = scoreBlackjackHand([]);
      }
    }

    this.recomputeScores(availableChips - bet);

    // Check immediate Natural Blackjack
    if (this.state.playerScore.isBlackjack || this.state.dealerScore.isBlackjack) {
      this.state.dealerHoleRevealed = true;
      this.recomputeScores(availableChips - bet);
      this.resolveHand();
      return bet;
    }

    this.state.phase = 'player_turn';
    this.recomputeScores(availableChips - bet);
    this.state.statusMessage = 'Tu turno — ¿Pedir, Plantarse o Doblar?';
    this.emit({ type: 'deal' });
    return bet;
  }

  public hit(availableChips: number): boolean {
    if (this.state.phase !== 'player_turn') return false;

    this.state.playerCards.push(this.drawCard());
    this.recomputeScores(availableChips);

    if (this.state.playerScore.isBust) {
      this.state.dealerHoleRevealed = true;
      this.recomputeScores(availableChips);
      this.state.phase = 'resolved';
      this.state.outcome = 'bust';
      this.state.payout = 0;
      this.state.statusMessage = `Te pasaste (${this.state.playerScore.total}) — Gana la banca`;
      this.emit({ type: 'player_hit' });
      this.emit({ type: 'resolved', outcome: 'bust' });
      return true;
    }

    if (this.state.playerScore.total === 21) {
      this.state.phase = 'dealer_turn';
      this.state.dealerHoleRevealed = true;
      this.recomputeScores(availableChips);
      this.state.statusMessage = '¡21! Turno del crupier...';
      this.emit({ type: 'player_hit' });
      this.emit({ type: 'dealer_reveal' });
      return true;
    }

    this.state.statusMessage = `Tu mano suma ${this.state.playerScore.total}`;
    this.emit({ type: 'player_hit' });
    return true;
  }

  public stand(availableChips: number): boolean {
    if (this.state.phase !== 'player_turn') return false;

    this.state.phase = 'dealer_turn';
    this.state.dealerHoleRevealed = true;
    this.recomputeScores(availableChips);
    this.state.statusMessage = 'El crupier revela su carta oculta...';
    this.emit({ type: 'dealer_reveal' });
    return true;
  }

  /**
   * Doubles the active bet, draws exactly 1 card, and ends the player's turn.
   * Returns extra bet deducted (or 0 if not allowed).
   */
  public doubleDown(availableChips: number): number {
    if (
      this.state.phase !== 'player_turn' ||
      this.state.playerCards.length !== 2 ||
      availableChips < this.state.activeBet
    ) {
      return 0;
    }

    const extra = this.state.activeBet;
    this.state.activeBet += extra;
    this.state.playerCards.push(this.drawCard());
    this.recomputeScores(availableChips - extra);

    if (this.state.playerScore.isBust) {
      this.state.dealerHoleRevealed = true;
      this.recomputeScores(availableChips - extra);
      this.state.phase = 'resolved';
      this.state.outcome = 'bust';
      this.state.payout = 0;
      this.state.statusMessage = `Doblaste y te pasaste (${this.state.playerScore.total})`;
      this.emit({ type: 'double_down' });
      this.emit({ type: 'resolved', outcome: 'bust' });
      return extra;
    }

    this.state.phase = 'dealer_turn';
    this.state.dealerHoleRevealed = true;
    this.recomputeScores(availableChips - extra);
    this.state.statusMessage = `Doblaste a ${this.state.playerScore.total} — Turno del crupier...`;
    this.emit({ type: 'double_down' });
    this.emit({ type: 'dealer_reveal' });
    return extra;
  }

  /**
   * Advances one step of the dealer's turn (Dealer stands on all 17).
   * Returns true if dealer needs another step, false when hand is resolved.
   */
  public stepDealer(): boolean {
    if (this.state.phase !== 'dealer_turn') return false;

    if (this.state.dealerScore.total < 17) {
      this.state.dealerCards.push(this.drawCard());
      this.recomputeScores(0);
      this.state.statusMessage = `El crupier pide carta (${this.state.dealerScore.total})`;
      this.emit({ type: 'dealer_hit' });
      return true;
    }

    this.resolveHand();
    return false;
  }

  private playNpcHandsAndResolve(): void {
    const d = this.state.dealerScore;
    for (const npc of this.state.npcSeats) {
      if (!npc.occupied || npc.cards.length === 0) {
        npc.outcome = 'none';
        continue;
      }
      // Simple Blackjack NPC strategy: hit until 17+
      while (!npc.score.isBust && npc.score.total < 17) {
        npc.cards.push(this.drawCard());
        npc.score = scoreBlackjackHand(npc.cards);
      }
      if (npc.score.isBust) {
        npc.outcome = 'bust';
      } else if (npc.score.isBlackjack && !d.isBlackjack) {
        npc.outcome = 'blackjack';
      } else if (d.isBlackjack && !npc.score.isBlackjack) {
        npc.outcome = 'lose';
      } else if (d.isBust || npc.score.total > d.total) {
        npc.outcome = 'win';
      } else if (npc.score.total < d.total) {
        npc.outcome = 'lose';
      } else {
        npc.outcome = 'push';
      }
    }
  }

  private resolveHand(): void {
    const p = this.state.playerScore;
    const d = this.state.dealerScore;
    const bet = this.state.activeBet;

    this.playNpcHandsAndResolve();
    this.state.phase = 'resolved';

    if (p.isBlackjack && !d.isBlackjack) {
      this.state.outcome = 'blackjack';
      this.state.payout = Math.floor(bet * 2.5); // 3:2 payout
      this.state.statusMessage = `¡BLACKJACK NATURAL (3:2)! Ganas +${this.state.payout - bet}`;
    } else if (d.isBlackjack && !p.isBlackjack) {
      this.state.outcome = 'lose';
      this.state.payout = 0;
      this.state.statusMessage = 'Blackjack del crupier — Gana la banca';
    } else if (p.isBlackjack && d.isBlackjack) {
      this.state.outcome = 'push';
      this.state.payout = bet;
      this.state.statusMessage = 'Empate de Blackjack (Push) — Apuesta devuelta';
    } else if (d.isBust) {
      this.state.outcome = 'win';
      this.state.payout = bet * 2;
      this.state.statusMessage = `¡El crupier se pasa (${d.total})! Ganas +${bet}`;
    } else if (p.total > d.total) {
      this.state.outcome = 'win';
      this.state.payout = bet * 2;
      this.state.statusMessage = `¡Ganas ${p.total} contra ${d.total}! +${bet}`;
    } else if (p.total < d.total) {
      this.state.outcome = 'lose';
      this.state.payout = 0;
      this.state.statusMessage = `El crupier gana ${d.total} contra ${p.total}`;
    } else {
      this.state.outcome = 'push';
      this.state.payout = bet;
      this.state.statusMessage = `Empate en ${p.total} (Push) — Apuesta devuelta`;
    }

    this.emit({ type: 'resolved', outcome: this.state.outcome });
  }

  private recomputeScores(remainingChips: number): void {
    this.state.playerScore = scoreBlackjackHand(this.state.playerCards);
    this.state.dealerScore = scoreBlackjackHand(this.state.dealerCards);
    this.state.dealerVisibleScore = this.state.dealerHoleRevealed
      ? this.state.dealerScore.total
      : this.state.dealerCards.length > 0
      ? cardPointValue(this.state.dealerCards[0])
      : 0;
    this.state.canDouble =
      this.state.phase === 'player_turn' &&
      this.state.playerCards.length === 2 &&
      remainingChips >= this.state.activeBet;
  }
}
