import type {
  BlackjackEvent,
  BlackjackOutcome,
  HandScore,
} from '../blackjack/blackjackEngine';
import type {
  Card,
  EvaluatedHand,
  GameEvent,
  PenguinAccessory,
  PenguinExpression,
  PotSlice,
  ShowdownWinner,
  Street,
} from '../poker/types';
import type { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';

export type SharedTableId = 'poker' | 'blackjack';

export interface SharedTablePlayerProfile {
  id: string;
  name: string;
  preset: ChibiPenguinPreset;
}

// ============================================================================
// Common SharedTableSession interface (extensible for future multiplayer tables)
// ============================================================================

export interface SharedTableSession<TSnapshot, TAction, TEvent = unknown> {
  readonly tableId: SharedTableId;
  isActive(): boolean;
  isHost(): boolean;
  getLocalPlayerId(): string;
  getSnapshot(): TSnapshot | null;
  sitLocal(): void;
  leaveLocal(): void;
  submitAction(action: TAction): boolean;
  setFillWithBots(fillWithBots: boolean): void;
  requestResync(): void;
  subscribe(listener: (snapshot: TSnapshot | null, event?: TEvent) => void): () => void;
}

// ============================================================================
// Shared Poker (Texas Hold'em) Snapshot & Action Types
// ============================================================================

export interface SharedPokerSeatSnapshot {
  seatIndex: number;
  id: string;
  name: string;
  title: string;
  isHuman: boolean;
  preset: ChibiPenguinPreset;
  accessory: PenguinAccessory;
  accentColor: string;
  chips: number;
  /** Redacted (`[]`) for remote non-folded players until showdown; viewer receives their own via privatePayload */
  holeCards: Card[];
  hasHiddenCards: boolean;
  currentBet: number;
  totalContribution: number;
  folded: boolean;
  allIn: boolean;
  eliminated: boolean;
  seated: boolean;
  hasActedThisRound: boolean;
  lastAction: string | null;
  expression: PenguinExpression;
  wonAmount: number;
  evaluatedHand?: EvaluatedHand;
}

export interface SharedPokerPrivatePayload {
  holeCards: Card[];
  evaluatedHand?: EvaluatedHand;
}

export interface SharedPokerSnapshot {
  tableId: 'poker';
  revision: number;
  fillWithBots: boolean;
  humanCount: number;
  handNumber: number;
  street: Street;
  smallBlind: number;
  bigBlind: number;
  dealerIndex: number;
  smallBlindIndex: number;
  bigBlindIndex: number;
  activePlayerIndex: number;
  currentBet: number;
  minRaiseDelta: number;
  communityCards: Card[];
  seats: SharedPokerSeatSnapshot[];
  pots: PotSlice[];
  winners: ShowdownWinner[];
  winningCardIds: string[];
  statusMessage: string;
  isRunout: boolean;
  turnDeadlineAt: number | null;
  turnDurationMs: number;
}

export type SharedPokerAction =
  | { type: 'start_hand' }
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'raise'; amount: number }
  | { type: 'rebuy'; amount?: number };

// ============================================================================
// Shared Blackjack (6-Deck Shoe) Snapshot & Action Types
// ============================================================================

export type SharedBlackjackPhase = 'betting' | 'player_turns' | 'dealer_turn' | 'resolved';

export interface SharedBlackjackSeatSnapshot {
  seatIndex: number;
  seatLabel: string;
  playerId: string | null;
  name: string;
  preset: ChibiPenguinPreset;
  isHuman: boolean;
  occupied: boolean;
  ready: boolean;
  bet: number;
  activeBet: number;
  cards: Card[];
  score: HandScore;
  outcome: BlackjackOutcome;
  payout: number;
  acted: boolean;
  canDouble: boolean;
  balance: number;
}

export interface SharedBlackjackSnapshot {
  tableId: 'blackjack';
  revision: number;
  fillWithBots: boolean;
  humanCount: number;
  handNumber: number;
  phase: SharedBlackjackPhase;
  activeSeatIndex: number;
  dealerCards: Card[];
  dealerHoleRevealed: boolean;
  dealerScore: HandScore;
  dealerVisibleScore: number;
  shoeRemaining: number;
  statusMessage: string;
  seats: SharedBlackjackSeatSnapshot[];
  turnDeadlineAt: number | null;
  turnDurationMs: number;
}

export type SharedBlackjackAction =
  | { type: 'set_bet'; bet: number }
  | { type: 'toggle_ready' }
  | { type: 'deal' }
  | { type: 'hit' }
  | { type: 'stand' }
  | { type: 'double' }
  | { type: 'rebuy'; amount?: number };

export type SharedTableAction =
  | { tableId: 'poker'; action: SharedPokerAction }
  | { tableId: 'blackjack'; action: SharedBlackjackAction };

export type SharedTableStatePayload =
  | {
      tableId: 'poker';
      revision: number;
      snapshot: SharedPokerSnapshot;
      privatePayload?: SharedPokerPrivatePayload;
      event?: GameEvent;
    }
  | {
      tableId: 'blackjack';
      revision: number;
      snapshot: SharedBlackjackSnapshot;
      event?: BlackjackEvent;
      actorId?: string;
    };
