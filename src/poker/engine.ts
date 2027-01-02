import { EconomyManager } from '../economy/economyManager';
import { generateArcticCasinoName } from '../profile/playerProfile';
import type { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';
import { decideBotAction } from './botAI';
import { createDeck, shuffleDeck } from './deck';
import { evaluateHand } from './evaluator';
import { calculateSidePots, distributePots } from './pots';
import {
  ActionConstraints,
  Card,
  EvaluatedHand,
  GameEvent,
  GameState,
  Player,
  PlayerAction,
} from './types';

const STORAGE_KEY = 'pingu_gambler_save_v1';
export const STARTING_CHIPS = 1000;
export const SMALL_BLIND = 10;
export const BIG_BLIND = 20;

interface SavedProgress {
  chips: number;
  handsWon: number;
}

function loadSavedProgress(): SavedProgress | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    if (typeof parsed.chips === 'number' && parsed.chips >= 0) {
      return {
        chips: Math.floor(parsed.chips),
        handsWon: typeof parsed.handsWon === 'number' ? parsed.handsWon : 0,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function saveProgress(chips: number, handsWon: number): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ chips, handsWon }));
  } catch {
    // Ignore storage errors
  }
}

function presetToAccessory(preset: ChibiPenguinPreset): Player['accessory'] {
  if (
    preset === 'tophat' ||
    preset === 'monocle' ||
    preset === 'sunglasses' ||
    preset === 'bowtie' ||
    preset === 'scarf'
  ) {
    return preset;
  }
  return 'tophat';
}

export function createInitialPlayers(savedChips?: number, humanName?: string): Player[] {
  return [
    {
      id: 'human',
      name: humanName ?? generateArcticCasinoName(),
      title: 'VIP del Iceberg',
      isHuman: true,
      seatIndex: 0,
      accessory: 'tophat',
      accentColor: '#f5b841',
      chips: savedChips !== undefined && savedChips > 0 ? savedChips : STARTING_CHIPS,
      holeCards: [],
      currentBet: 0,
      totalContribution: 0,
      folded: false,
      allIn: false,
      eliminated: false,
      seated: true,
      hasActedThisRound: false,
      lastAction: null,
      expression: 'neutral',
      wonAmount: 0,
    },
    {
      id: 'bot-1',
      name: 'Sir Reginald',
      title: 'El Aristócrata',
      isHuman: false,
      seatIndex: 1,
      accessory: 'tophat',
      accentColor: '#d4af37',
      personality: 'tight',
      chips: STARTING_CHIPS,
      holeCards: [],
      currentBet: 0,
      totalContribution: 0,
      folded: false,
      allIn: false,
      eliminated: false,
      seated: true,
      hasActedThisRound: false,
      lastAction: null,
      expression: 'neutral',
      wonAmount: 0,
    },
    {
      id: 'bot-2',
      name: 'Lady Frost',
      title: 'La Estratega',
      isHuman: false,
      seatIndex: 2,
      accessory: 'monocle',
      accentColor: '#7dd3fc',
      personality: 'tricky',
      chips: STARTING_CHIPS,
      holeCards: [],
      currentBet: 0,
      totalContribution: 0,
      folded: false,
      allIn: false,
      eliminated: false,
      seated: true,
      hasActedThisRound: false,
      lastAction: null,
      expression: 'neutral',
      wonAmount: 0,
    },
    {
      id: 'bot-3',
      name: 'Chill Bill',
      title: 'Tiburón Polar',
      isHuman: false,
      seatIndex: 3,
      accessory: 'sunglasses',
      accentColor: '#fb7185',
      personality: 'aggressive',
      chips: STARTING_CHIPS,
      holeCards: [],
      currentBet: 0,
      totalContribution: 0,
      folded: false,
      allIn: false,
      eliminated: false,
      seated: true,
      hasActedThisRound: false,
      lastAction: null,
      expression: 'neutral',
      wonAmount: 0,
    },
    {
      id: 'bot-4',
      name: 'Capitán Krill',
      title: 'Viejo Lobo',
      isHuman: false,
      seatIndex: 4,
      accessory: 'bowtie',
      accentColor: '#34d399',
      personality: 'balanced',
      chips: STARTING_CHIPS,
      holeCards: [],
      currentBet: 0,
      totalContribution: 0,
      folded: false,
      allIn: false,
      eliminated: false,
      seated: true,
      hasActedThisRound: false,
      lastAction: null,
      expression: 'neutral',
      wonAmount: 0,
    },
  ];
}

export class PokerEngine {
  private state: GameState;
  private deck: Card[] = [];
  private listeners: Array<(state: GameState, event?: GameEvent) => void> = [];
  private economy: EconomyManager | null = null;
  private economyUnsubscribe: (() => void) | null = null;
  private economyReasonResolver: (() => string) | null = null;
  private lastSyncedHumanChips: number;
  private syncingFromEconomy = false;

  constructor(useStorage = true) {
    const saved = useStorage ? loadSavedProgress() : null;
    this.state = {
      handNumber: 0,
      street: 'idle',
      smallBlind: SMALL_BLIND,
      bigBlind: BIG_BLIND,
      dealerIndex: -1,
      smallBlindIndex: -1,
      bigBlindIndex: -1,
      activePlayerIndex: -1,
      currentBet: 0,
      minRaiseDelta: BIG_BLIND,
      communityCards: [],
      players: createInitialPlayers(saved?.chips),
      pots: [],
      winners: [],
      winningCardIds: [],
      statusMessage: 'Bienvenido al Iceberg Lounge',
      handsWonByHuman: saved?.handsWon ?? 0,
      isRunout: false,
    };
    this.lastSyncedHumanChips = this.state.players[0]?.chips ?? STARTING_CHIPS;
  }

  /**
   * Attaches the dual-mode EconomyManager so all games using PokerEngine's bankroll
   * automatically operate against competitive or shared_pot sessions with atomic validation.
   */
  public attachEconomy(economy: EconomyManager, reasonResolver?: () => string): void {
    this.economyUnsubscribe?.();
    this.economy = economy;
    this.economyReasonResolver = reasonResolver ?? null;

    const human = this.state.players[0];
    if (human) {
      const profile = economy.getLocalProfile();
      human.name = profile.name;
      human.accessory = presetToAccessory(profile.preset);
      human.chips = economy.getActiveBalance();
      if (human.chips > 0) human.eliminated = false;
      this.lastSyncedHumanChips = human.chips;
    }

    this.economyUnsubscribe = economy.subscribe((snapshot) => {
      if (this.syncingFromEconomy) return;
      const h = this.state.players[0];
      if (!h) return;
      let changed = false;
      const profile = economy.getLocalProfile();
      const nextAccessory = presetToAccessory(profile.preset);
      if (h.name !== profile.name) {
        h.name = profile.name;
        changed = true;
      }
      if (h.accessory !== nextAccessory) {
        h.accessory = nextAccessory;
        changed = true;
      }
      if (h.chips !== snapshot.activeBalance) {
        h.chips = snapshot.activeBalance;
        if (h.chips > 0) h.eliminated = false;
        this.lastSyncedHumanChips = h.chips;
        changed = true;
      }
      if (changed) {
        this.notifyListenersOnly();
      }
    });
  }

  public getEconomy(): EconomyManager | null {
    return this.economy;
  }

  public getState(): GameState {
    return this.state;
  }

  public subscribe(listener: (state: GameState, event?: GameEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private notifyListenersOnly(event?: GameEvent): void {
    for (const listener of this.listeners) {
      listener(this.state, event);
    }
  }

  private emit(event?: GameEvent): void {
    const human = this.state.players[0];
    if (human) {
      if (this.economy) {
        const delta = Math.floor(human.chips - this.lastSyncedHumanChips);
        if (delta !== 0) {
          this.syncingFromEconomy = true;
          try {
            if (delta < 0) {
              this.economy.requestDebit(-delta, 'Póker');
            } else {
              this.economy.reportCredit(delta, 'Póker');
            }
            human.chips = this.economy.getActiveBalance();
            this.lastSyncedHumanChips = human.chips;
          } finally {
            this.syncingFromEconomy = false;
          }
        }
      } else {
        saveProgress(human.chips, this.state.handsWonByHuman);
      }
    }
    this.notifyListenersOnly(event);
  }

  private getNextOccupiedSeat(fromIndex: number, predicate: (p: Player) => boolean): number {
    const n = this.state.players.length;
    for (let offset = 1; offset <= n; offset++) {
      const idx = (fromIndex + offset + n) % n;
      if (predicate(this.state.players[idx])) {
        return idx;
      }
    }
    return -1;
  }

  private activeInHand(): Player[] {
    return this.state.players.filter((p) => !p.eliminated && !p.folded);
  }

  private canActPlayers(): Player[] {
    return this.state.players.filter((p) => !p.eliminated && !p.folded && !p.allIn);
  }

  public canStartNextHand(): boolean {
    const funded = this.state.players.filter((p) => p.seated && p.chips > 0);
    return funded.length >= 2 && this.state.players[0].chips > 0;
  }

  public getSeatedNpcCount(): number {
    return this.state.players.slice(1).filter((p) => p.seated).length;
  }

  public setSeatOccupied(seatIndex: number, occupied: boolean): boolean {
    if (seatIndex <= 0 || seatIndex >= this.state.players.length) return false;
    const player = this.state.players[seatIndex];
    if (!player || player.seated === occupied) return false;

    player.seated = occupied;

    if (!occupied) {
      const wasActiveHand = this.state.street !== 'idle' && this.state.street !== 'showdown';
      const wasTurn = this.state.activePlayerIndex === seatIndex;
      const wasStillInHand = wasActiveHand && !player.folded && !player.eliminated;

      player.eliminated = true;
      player.folded = true;
      player.hasActedThisRound = true;
      player.lastAction = wasStillInHand ? 'Se levantó' : null;
      player.expression = 'folded';
      this.state.statusMessage = `${player.name} ha dejado su silla`;
      this.emit({ type: 'seat_change', playerId: player.id, detail: 'kicked' });

      if (wasStillInHand && (wasTurn || this.activeInHand().length <= 1 || this.isBettingRoundComplete())) {
        this.advanceTurnOrStreet();
      }
      return true;
    }

    // Calling penguin to sit on this chair
    if (player.chips <= 0) {
      player.chips = STARTING_CHIPS;
    }
    const isBetweenHands = this.state.street === 'idle' || this.state.street === 'showdown';
    if (isBetweenHands) {
      player.eliminated = false;
      player.folded = false;
      player.lastAction = null;
      player.expression = 'neutral';
    }
    this.state.statusMessage = `${player.name} se ha sentado en la mesa`;
    this.emit({ type: 'seat_change', playerId: player.id, detail: 'called' });
    return true;
  }

  public isHumanBusted(): boolean {
    return this.state.players[0].chips <= 0 && (this.state.street === 'showdown' || this.state.street === 'idle');
  }

  public isTableClearedByHuman(): boolean {
    const human = this.state.players[0];
    const seatedBots = this.state.players.slice(1).filter((p) => p.seated);
    const botsWithChips = seatedBots.filter((p) => p.chips > 0);
    return human.chips > 0 && seatedBots.length > 0 && botsWithChips.length === 0 && this.state.street === 'showdown';
  }

  public getHumanChips(): number {
    if (this.economy) {
      return this.economy.getActiveBalance();
    }
    return this.state.players[0]?.chips ?? 0;
  }

  public adjustHumanChips(delta: number, reason?: string): number {
    const human = this.state.players[0];
    if (!human) return 0;

    if (this.economy) {
      const resolvedReason = reason ?? this.economyReasonResolver?.() ?? 'Salón';
      const cleanDelta = Math.floor(delta);
      this.syncingFromEconomy = true;
      try {
        if (cleanDelta < 0) {
          this.economy.requestDebit(-cleanDelta, resolvedReason);
        } else if (cleanDelta > 0) {
          this.economy.reportCredit(cleanDelta, resolvedReason);
        }
        human.chips = this.economy.getActiveBalance();
        if (human.chips > 0) {
          human.eliminated = false;
        }
        this.lastSyncedHumanChips = human.chips;
      } finally {
        this.syncingFromEconomy = false;
      }
      this.notifyListenersOnly();
      return human.chips;
    }

    human.chips = Math.max(0, Math.floor(human.chips + delta));
    if (human.chips > 0) {
      human.eliminated = false;
    }
    this.emit();
    return human.chips;
  }

  public rebuyHuman(amount = STARTING_CHIPS): void {
    const human = this.state.players[0];
    if (this.economy) {
      this.syncingFromEconomy = true;
      try {
        this.economy.reportCredit(amount, 'Recarga');
        human.chips = this.economy.getActiveBalance();
        this.lastSyncedHumanChips = human.chips;
      } finally {
        this.syncingFromEconomy = false;
      }
    } else {
      human.chips += amount;
    }
    human.eliminated = false;
    human.expression = 'happy';
    this.state.statusMessage = `Recargaste ${amount} peces dorados. ¡De vuelta a la mesa!`;
    this.emit({ type: 'rebuy', playerId: human.id });
  }

  public resetBots(): void {
    const anySeated = this.state.players.slice(1).some((p) => p.seated);
    for (let i = 1; i < this.state.players.length; i++) {
      if (!anySeated) {
        this.state.players[i].seated = true;
      }
      if (this.state.players[i].seated) {
        this.state.players[i].chips = STARTING_CHIPS;
        this.state.players[i].eliminated = false;
        this.state.players[i].expression = 'neutral';
      }
    }
    this.state.statusMessage = '¡Nuevos retadores han llegado al Iceberg Lounge!';
    this.emit({ type: 'rebuy' });
  }

  public startNewHand(): boolean {
    // Mark busted or unseated players as eliminated
    for (const p of this.state.players) {
      p.eliminated = !p.seated || p.chips <= 0;
      p.holeCards = [];
      p.currentBet = 0;
      p.totalContribution = 0;
      p.folded = p.eliminated;
      p.allIn = false;
      p.hasActedThisRound = false;
      p.lastAction = null;
      p.expression = p.eliminated ? 'folded' : 'neutral';
      p.wonAmount = 0;
      p.evaluatedHand = undefined;
    }

    const activeSeats = this.state.players.filter((p) => !p.eliminated);
    if (activeSeats.length < 2) {
      return false;
    }

    this.state.handNumber += 1;
    this.state.street = 'preflop';
    this.state.communityCards = [];
    this.state.winners = [];
    this.state.winningCardIds = [];
    this.state.pots = [];
    this.state.currentBet = 0;
    this.state.minRaiseDelta = this.state.bigBlind;
    this.state.isRunout = false;

    // Rotate dealer button
    this.state.dealerIndex = this.getNextOccupiedSeat(
      this.state.dealerIndex,
      (p) => !p.eliminated
    );

    // Determine Small Blind and Big Blind seats (heads-up rule: dealer is SB)
    if (activeSeats.length === 2) {
      this.state.smallBlindIndex = this.state.dealerIndex;
      this.state.bigBlindIndex = this.getNextOccupiedSeat(
        this.state.dealerIndex,
        (p) => !p.eliminated
      );
    } else {
      this.state.smallBlindIndex = this.getNextOccupiedSeat(
        this.state.dealerIndex,
        (p) => !p.eliminated
      );
      this.state.bigBlindIndex = this.getNextOccupiedSeat(
        this.state.smallBlindIndex,
        (p) => !p.eliminated
      );
    }

    // Fresh shuffled deck & deal 2 cards to each active player
    this.deck = shuffleDeck(createDeck());
    for (let round = 0; round < 2; round++) {
      for (const p of this.state.players) {
        if (!p.eliminated) {
          p.holeCards.push(this.deck.pop()!);
        }
      }
    }

    // Post blinds
    this.postBlind(this.state.smallBlindIndex, this.state.smallBlind, 'SB');
    this.postBlind(this.state.bigBlindIndex, this.state.bigBlind, 'BB');

    this.state.currentBet = Math.max(
      this.state.players[this.state.smallBlindIndex].currentBet,
      this.state.players[this.state.bigBlindIndex].currentBet
    );
    this.state.pots = calculateSidePots(this.state.players);

    // First to act preflop is left of Big Blind
    const firstToAct = this.getNextOccupiedSeat(
      this.state.bigBlindIndex,
      (p) => !p.eliminated && !p.folded && !p.allIn
    );

    this.state.activePlayerIndex = firstToAct;
    this.state.statusMessage = `Mano #${this.state.handNumber} — Ciegas ${this.state.smallBlind}/${this.state.bigBlind}`;

    if (firstToAct >= 0) {
      this.state.players[firstToAct].expression = 'thinking';
    }

    this.emit({ type: 'deal_cards' });

    // Edge case: if everyone is all-in from blinds
    if (this.shouldRunoutImmediately()) {
      this.state.isRunout = true;
      this.state.activePlayerIndex = -1;
      this.emit({ type: 'new_hand' });
    }

    return true;
  }

  private postBlind(seatIndex: number, blindAmount: number, label: string): void {
    const player = this.state.players[seatIndex];
    const paid = Math.min(player.chips, blindAmount);
    player.chips -= paid;
    player.currentBet += paid;
    player.totalContribution += paid;
    player.lastAction = `${label} ${paid}`;
    if (player.chips === 0) {
      player.allIn = true;
    }
  }

  public getActionConstraints(playerIndex = this.state.activePlayerIndex): ActionConstraints | null {
    if (playerIndex < 0 || this.state.street === 'showdown' || this.state.street === 'idle') {
      return null;
    }
    const player = this.state.players[playerIndex];
    if (!player || player.folded || player.allIn || player.eliminated) {
      return null;
    }

    const callAmount = Math.max(0, this.state.currentBet - player.currentBet);
    const actualCall = Math.min(callAmount, player.chips);
    const canCheck = callAmount === 0;
    const canCall = callAmount > 0 && player.chips > 0;

    const maxRaiseTo = player.currentBet + player.chips;
    const desiredMinRaiseTo =
      this.state.currentBet === 0
        ? this.state.bigBlind
        : this.state.currentBet + this.state.minRaiseDelta;

    // Can raise if player has more chips than needed to just call
    const canRaise = player.chips > callAmount;
    const minRaiseTo = Math.min(maxRaiseTo, desiredMinRaiseTo);

    const potTotal = this.getTotalPot();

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

  public getTotalPot(): number {
    return this.state.players.reduce((sum, p) => sum + p.totalContribution, 0);
  }

  public applyAction(action: PlayerAction): boolean {
    if (this.state.activePlayerIndex < 0 || this.state.street === 'showdown' || this.state.street === 'idle') {
      return false;
    }

    const player = this.state.players[this.state.activePlayerIndex];
    const constraints = this.getActionConstraints(this.state.activePlayerIndex);
    if (!constraints) return false;

    let eventType: GameEvent['type'] = 'chip_bet';

    if (action.type === 'fold') {
      player.folded = true;
      player.hasActedThisRound = true;
      player.lastAction = 'Retirarse';
      player.expression = 'folded';
      this.state.statusMessage = `${player.name} se retira`;
      eventType = 'fold';
    } else if (action.type === 'check') {
      if (!constraints.canCheck) return false;
      player.hasActedThisRound = true;
      player.lastAction = 'Pasar';
      player.expression = 'neutral';
      this.state.statusMessage = `${player.name} pasa`;
      eventType = 'check';
    } else if (action.type === 'call') {
      if (!constraints.canCall) return false;
      const paid = Math.min(player.chips, this.state.currentBet - player.currentBet);
      player.chips -= paid;
      player.currentBet += paid;
      player.totalContribution += paid;
      player.hasActedThisRound = true;
      if (player.chips === 0) {
        player.allIn = true;
        player.lastAction = `All-In ${player.currentBet}`;
        player.expression = 'nervous';
        this.state.statusMessage = `${player.name} va All-In (${player.currentBet})`;
      } else {
        player.lastAction = `Igualar ${paid}`;
        player.expression = 'neutral';
        this.state.statusMessage = `${player.name} iguala ${paid}`;
      }
      eventType = 'chip_bet';
    } else if (action.type === 'raise') {
      if (!constraints.canRaise) return false;
      const requested = action.amount ?? constraints.minRaiseTo;
      const targetBet = Math.max(
        constraints.minRaiseTo,
        Math.min(constraints.maxRaiseTo, Math.floor(requested))
      );
      const added = targetBet - player.currentBet;
      if (added <= 0 || added > player.chips) return false;

      const prevBet = this.state.currentBet;
      const raiseDelta = targetBet - prevBet;

      player.chips -= added;
      player.currentBet = targetBet;
      player.totalContribution += added;
      player.hasActedThisRound = true;

      if (targetBet > prevBet) {
        this.state.currentBet = targetBet;
        // Full raise reopens betting for everyone else
        if (raiseDelta >= this.state.minRaiseDelta) {
          this.state.minRaiseDelta = raiseDelta;
          for (const other of this.state.players) {
            if (other.id !== player.id && !other.folded && !other.allIn && !other.eliminated) {
              other.hasActedThisRound = false;
            }
          }
        }
      }

      if (player.chips === 0) {
        player.allIn = true;
        player.lastAction = `All-In ${targetBet}`;
        player.expression = 'confident';
        this.state.statusMessage = `${player.name} va All-In a ${targetBet}`;
      } else {
        const verb = prevBet === 0 ? 'Apuesta' : 'Sube a';
        player.lastAction = `${verb} ${targetBet}`;
        player.expression = 'confident';
        this.state.statusMessage = `${player.name} ${verb.toLowerCase()} ${targetBet}`;
      }
      eventType = 'chip_bet';
    }

    this.state.pots = calculateSidePots(this.state.players);
    this.emit({ type: eventType, playerId: player.id });

    this.advanceTurnOrStreet();
    return true;
  }

  public computeBotDecision(): PlayerAction | null {
    const idx = this.state.activePlayerIndex;
    if (idx < 0) return null;
    const player = this.state.players[idx];
    if (!player || player.isHuman) return null;
    const constraints = this.getActionConstraints(idx);
    if (!constraints) return null;
    return decideBotAction(
      player,
      this.state.communityCards,
      this.state.street,
      constraints,
      this.state.bigBlind
    );
  }

  private shouldRunoutImmediately(): boolean {
    const remaining = this.activeInHand();
    if (remaining.length <= 1) return false;
    const canAct = this.canActPlayers();
    if (canAct.length === 0) return true;
    if (canAct.length === 1) {
      // Only one player has chips left; if they already matched currentBet, no more betting possible
      return canAct[0].currentBet >= this.state.currentBet;
    }
    return false;
  }

  private isBettingRoundComplete(): boolean {
    const canAct = this.canActPlayers();
    if (canAct.length === 0) return true;
    return canAct.every((p) => p.hasActedThisRound && p.currentBet === this.state.currentBet);
  }

  private advanceTurnOrStreet(): void {
    const remaining = this.activeInHand();

    // Everyone else folded -> immediate win
    if (remaining.length === 1) {
      this.resolveSingleWinner(remaining[0]);
      return;
    }

    if (this.isBettingRoundComplete()) {
      if (this.shouldRunoutImmediately() && this.state.street !== 'river') {
        this.state.isRunout = true;
        this.state.activePlayerIndex = -1;
        this.emit();
        return;
      }
      this.advanceStreet();
      return;
    }

    const nextIdx = this.getNextOccupiedSeat(
      this.state.activePlayerIndex,
      (p) => !p.eliminated && !p.folded && !p.allIn && (!p.hasActedThisRound || p.currentBet < this.state.currentBet)
    );

    if (nextIdx === -1) {
      this.advanceStreet();
      return;
    }

    this.state.activePlayerIndex = nextIdx;
    this.state.players[nextIdx].expression = 'thinking';
    this.emit();
  }

  /**
   * Advances one street during an all-in runout (called on a timer by the UI for dramatic pacing).
   */
  public stepRunout(): boolean {
    if (!this.state.isRunout || this.state.street === 'showdown') return false;
    this.advanceStreet();
    return this.getState().street !== 'showdown';
  }

  private advanceStreet(): void {
    // Reset per-street bet state
    for (const p of this.state.players) {
      p.currentBet = 0;
      p.hasActedThisRound = false;
      if (!p.folded && !p.eliminated) {
        p.lastAction = p.allIn ? 'All-In' : null;
        p.expression = p.allIn ? 'nervous' : 'neutral';
      }
    }
    this.state.currentBet = 0;
    this.state.minRaiseDelta = this.state.bigBlind;

    if (this.state.street === 'preflop') {
      this.state.street = 'flop';
      this.deck.pop(); // burn
      this.state.communityCards.push(this.deck.pop()!, this.deck.pop()!, this.deck.pop()!);
      this.state.statusMessage = 'Flop en la mesa';
    } else if (this.state.street === 'flop') {
      this.state.street = 'turn';
      this.deck.pop(); // burn
      this.state.communityCards.push(this.deck.pop()!);
      this.state.statusMessage = 'Turn revelado';
    } else if (this.state.street === 'turn') {
      this.state.street = 'river';
      this.deck.pop(); // burn
      this.state.communityCards.push(this.deck.pop()!);
      this.state.statusMessage = 'River — Última ronda de apuestas';
    } else if (this.state.street === 'river') {
      this.resolveShowdown();
      return;
    }

    // Update human live hand hint if 5+ cards available
    this.updateHumanLiveEvaluation();

    if (this.state.isRunout || this.shouldRunoutImmediately()) {
      this.state.isRunout = true;
      this.state.activePlayerIndex = -1;
      this.emit({ type: 'community_cards', detail: this.state.street });
      return;
    }

    // Postflop first to act is first active player left of dealer
    const firstPostflop = this.getNextOccupiedSeat(
      this.state.dealerIndex,
      (p) => !p.eliminated && !p.folded && !p.allIn
    );
    this.state.activePlayerIndex = firstPostflop;
    if (firstPostflop >= 0) {
      this.state.players[firstPostflop].expression = 'thinking';
    }

    this.emit({ type: 'community_cards', detail: this.state.street });
  }

  private updateHumanLiveEvaluation(): void {
    const human = this.state.players[0];
    if (!human.folded && !human.eliminated && human.holeCards.length === 2 && this.state.communityCards.length >= 3) {
      human.evaluatedHand = evaluateHand([...human.holeCards, ...this.state.communityCards]);
    }
  }

  private resolveSingleWinner(winner: Player): void {
    const totalPot = this.getTotalPot();
    winner.chips += totalPot;
    winner.wonAmount = totalPot;
    winner.expression = 'happy';

    this.state.street = 'showdown';
    this.state.activePlayerIndex = -1;
    this.state.isRunout = false;
    this.state.winners = [
      {
        playerId: winner.id,
        amount: totalPot,
        potIndex: 0,
        handName: 'Por retiro',
        winningCardIds: [],
      },
    ];
    this.state.winningCardIds = [];
    this.state.statusMessage = `${winner.name} gana ${totalPot} fichas`;

    if (winner.isHuman) {
      this.state.handsWonByHuman += 1;
    }

    this.emit({ type: 'win', playerId: winner.id });
  }

  private resolveShowdown(): void {
    this.state.street = 'showdown';
    this.state.activePlayerIndex = -1;
    this.state.isRunout = false;

    const evaluations = new Map<string, EvaluatedHand>();
    for (const p of this.activeInHand()) {
      const hand = evaluateHand([...p.holeCards, ...this.state.communityCards]);
      p.evaluatedHand = hand;
      evaluations.set(p.id, hand);
    }

    const pots = calculateSidePots(this.state.players);
    this.state.pots = pots;
    const winners = distributePots(pots, this.state.players, evaluations, this.state.dealerIndex);
    this.state.winners = winners;

    const winnerTotals = new Map<string, number>();
    const highlightCards = new Set<string>();

    for (const w of winners) {
      winnerTotals.set(w.playerId, (winnerTotals.get(w.playerId) ?? 0) + w.amount);
      if (w.potIndex === 0) {
        for (const cid of w.winningCardIds) {
          highlightCards.add(cid);
        }
      }
    }

    this.state.winningCardIds = Array.from(highlightCards);

    for (const p of this.state.players) {
      const won = winnerTotals.get(p.id) ?? 0;
      p.wonAmount = won;
      if (won > 0) {
        p.chips += won;
        p.expression = 'happy';
        if (p.isHuman) {
          this.state.handsWonByHuman += 1;
        }
      } else if (!p.folded && !p.eliminated) {
        p.expression = 'shocked';
      }
    }

    // Build concise summary message
    const mainPotWinners = winners.filter((w) => w.potIndex === 0);
    if (mainPotWinners.length === 1) {
      const w = mainPotWinners[0];
      const player = this.state.players.find((p) => p.id === w.playerId)!;
      this.state.statusMessage = `${player.name} gana ${winnerTotals.get(w.playerId)} con ${w.handName}`;
    } else if (mainPotWinners.length > 1) {
      const names = mainPotWinners
        .map((w) => this.state.players.find((p) => p.id === w.playerId)?.name)
        .filter(Boolean)
        .join(' y ');
      this.state.statusMessage = `Empate (${mainPotWinners[0].handName}): reparten ${names}`;
    }

    this.emit({ type: 'showdown' });
  }
}
