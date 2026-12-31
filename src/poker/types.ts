export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

/** 2..10, 11=J, 12=Q, 13=K, 14=A */
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  suit: Suit;
  rank: Rank;
  id: string;
}

export enum HandCategory {
  HighCard = 0,
  OnePair = 1,
  TwoPair = 2,
  ThreeOfAKind = 3,
  Straight = 4,
  Flush = 5,
  FullHouse = 6,
  FourOfAKind = 7,
  StraightFlush = 8,
  RoyalFlush = 9,
}

export interface EvaluatedHand {
  category: HandCategory;
  name: string;
  /** Lexicographical tiebreaker values from most to least significant */
  tiebreakers: number[];
  /** Numeric composite score for quick comparison */
  score: number;
  bestFive: Card[];
}

export type PenguinAccessory = 'tophat' | 'monocle' | 'sunglasses' | 'bowtie' | 'scarf';

export type PenguinExpression =
  | 'neutral'
  | 'thinking'
  | 'confident'
  | 'nervous'
  | 'folded'
  | 'happy'
  | 'shocked';

export type BotPersonality = 'tight' | 'aggressive' | 'balanced' | 'tricky';

export interface Player {
  id: string;
  name: string;
  title: string;
  isHuman: boolean;
  seatIndex: number;
  accessory: PenguinAccessory;
  accentColor: string;
  personality?: BotPersonality;
  chips: number;
  holeCards: Card[];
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

export type Street = 'idle' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export interface PotSlice {
  amount: number;
  eligiblePlayerIds: string[];
}

export interface ShowdownWinner {
  playerId: string;
  amount: number;
  potIndex: number;
  handName: string;
  winningCardIds: string[];
}

export type ActionType = 'fold' | 'check' | 'call' | 'raise';

export interface PlayerAction {
  type: ActionType;
  /** For 'raise', total street bet amount to raise TO */
  amount?: number;
}

export interface ActionConstraints {
  canCheck: boolean;
  canCall: boolean;
  callAmount: number;
  canRaise: boolean;
  minRaiseTo: number;
  maxRaiseTo: number;
  potTotal: number;
}

export type GameEventType =
  | 'new_hand'
  | 'deal_cards'
  | 'chip_bet'
  | 'check'
  | 'fold'
  | 'community_cards'
  | 'showdown'
  | 'win'
  | 'rebuy'
  | 'seat_change';

export interface GameEvent {
  type: GameEventType;
  playerId?: string;
  detail?: string;
}

export interface GameState {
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
  players: Player[];
  pots: PotSlice[];
  winners: ShowdownWinner[];
  winningCardIds: string[];
  statusMessage: string;
  handsWonByHuman: number;
  isRunout: boolean;
}
