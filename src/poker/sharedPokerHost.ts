import { EconomyManager } from '../economy/economyManager';
import {
  SharedPokerAction,
  SharedPokerPrivatePayload,
  SharedPokerSeatSnapshot,
  SharedPokerSnapshot,
  SharedTablePlayerProfile,
} from '../multiplayer/sharedTableSession';
import { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';
import { decideBotAction } from './botAI';
import { createDeck, shuffleDeck } from './deck';
import { BIG_BLIND, SMALL_BLIND, STARTING_CHIPS } from './engine';
import { evaluateHand } from './evaluator';
import { calculateSidePots, distributePots } from './pots';
import {
  ActionConstraints,
  BotPersonality,
  Card,
  EvaluatedHand,
  GameEvent,
  PenguinAccessory,
  Player,
  PotSlice,
  ShowdownWinner,
  Street,
} from './types';

export const POKER_TURN_DURATION_MS = 25_000;
const MAX_POKER_SEATS = 5;

interface BotBlueprint {
  id: string;
  name: string;
  title: string;
  preset: ChibiPenguinPreset;
  accessory: PenguinAccessory;
  accentColor: string;
  personality: BotPersonality;
}

const BOT_BLUEPRINTS: BotBlueprint[] = [
  {
    id: 'bot-1',
    name: 'Sir Reginald',
    title: 'El Aristócrata',
    preset: 'tophat',
    accessory: 'tophat',
    accentColor: '#d4af37',
    personality: 'tight',
  },
  {
    id: 'bot-2',
    name: 'Lady Frost',
    title: 'La Estratega',
    preset: 'monocle',
    accessory: 'monocle',
    accentColor: '#7dd3fc',
    personality: 'tricky',
  },
  {
    id: 'bot-3',
    name: 'Chill Bill',
    title: 'Tiburón Polar',
    preset: 'sunglasses',
    accessory: 'sunglasses',
    accentColor: '#fb7185',
    personality: 'aggressive',
  },
  {
    id: 'bot-4',
    name: 'Capitán Krill',
    title: 'Viejo Lobo',
    preset: 'bowtie',
    accessory: 'bowtie',
    accentColor: '#34d399',
    personality: 'balanced',
  },
  {
    id: 'bot-5',
    name: 'Barón Iceberg',
    title: 'Veterano Polar',
    preset: 'scarf',
    accessory: 'scarf',
    accentColor: '#a78bfa',
    personality: 'balanced',
  },
];

interface InternalPokerSeat extends Player {
  preset: ChibiPenguinPreset;
}

function presetToAccessory(preset: ChibiPenguinPreset): PenguinAccessory {
  if (
    preset === 'tophat' ||
    preset === 'monocle' ||
    preset === 'sunglasses' ||
    preset === 'bowtie' ||
    preset === 'scarf'
  ) {
    return preset;
  }
  return 'scarf';
}

function createEmptySeat(seatIndex: number): InternalPokerSeat {
  return {
    id: `empty-${seatIndex}`,
    name: `Asiento ${seatIndex + 1}`,
    title: 'Libre',
    isHuman: false,
    seatIndex,
    preset: 'scarf',
    accessory: 'scarf',
    accentColor: '#94a3b8',
    chips: 0,
    holeCards: [],
    currentBet: 0,
    totalContribution: 0,
    folded: true,
    allIn: false,
    eliminated: true,
    seated: false,
    hasActedThisRound: true,
    lastAction: null,
    expression: 'neutral',
    wonAmount: 0,
  };
}

function createBotSeat(seatIndex: number, bp: BotBlueprint): InternalPokerSeat {
  return {
    id: `${bp.id}-s${seatIndex}`,
    name: bp.name,
    title: bp.title,
    isHuman: false,
    seatIndex,
    preset: bp.preset,
    accessory: bp.accessory,
    accentColor: bp.accentColor,
    personality: bp.personality,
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
  };
}

/**
 * Host-authoritative Texas Hold'em engine for multiplayer shared tables.
 * - Shuffles deck, deals cards, validates all bets/turns, resolves side pots.
 * - Integrates atomically with EconomyManager (competitive & shared_pot) without double debits.
 * - Redacts remote private hole cards when building per-viewer snapshots.
 */
export class SharedPokerHost {
  private readonly economy: EconomyManager;
  private readonly resolveEconomyId: (netPlayerId: string) => string;
  private readonly onEconomyMutated?: () => void;

  private seats: InternalPokerSeat[] = [];
  private deck: Card[] = [];
  private fillWithBots = true;
  private revision = 0;

  private handNumber = 0;
  private street: Street = 'idle';
  private smallBlind = SMALL_BLIND;
  private bigBlind = BIG_BLIND;
  private dealerIndex = -1;
  private smallBlindIndex = -1;
  private bigBlindIndex = -1;
  private activePlayerIndex = -1;
  private currentBet = 0;
  private minRaiseDelta = BIG_BLIND;
  private communityCards: Card[] = [];
  private pots: PotSlice[] = [];
  private winners: ShowdownWinner[] = [];
  private winningCardIds: string[] = [];
  private statusMessage = 'Mesa compartida lista — esperando jugadores';
  private isRunout = false;
  private turnDeadlineAt: number | null = null;

  private listeners: Array<(event?: GameEvent) => void> = [];

  constructor(
    economy: EconomyManager,
    resolveEconomyId: (netPlayerId: string) => string,
    onEconomyMutated?: () => void
  ) {
    this.economy = economy;
    this.resolveEconomyId = resolveEconomyId;
    this.onEconomyMutated = onEconomyMutated;
    for (let i = 0; i < MAX_POKER_SEATS; i++) {
      this.seats.push(createEmptySeat(i));
    }
  }

  public subscribe(listener: (event?: GameEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public getHumanCount(): number {
    return this.seats.filter((s) => s.seated && s.isHuman).length;
  }

  public getSeatedHumanIds(): string[] {
    return this.seats.filter((s) => s.seated && s.isHuman).map((s) => s.id);
  }

  public isFillWithBots(): boolean {
    return this.fillWithBots;
  }

  public getStreet(): Street {
    return this.street;
  }

  public isRunoutActive(): boolean {
    return this.isRunout && this.street !== 'showdown' && this.street !== 'idle';
  }

  public isActiveTurnBot(): boolean {
    if (this.activePlayerIndex < 0 || this.street === 'idle' || this.street === 'showdown') {
      return false;
    }
    const active = this.seats[this.activePlayerIndex];
    return Boolean(active && !active.isHuman && !active.folded && !active.eliminated);
  }

  public sitHuman(profile: SharedTablePlayerProfile): number {
    const existing = this.seats.find((s) => s.seated && s.isHuman && s.id === profile.id);
    if (existing) {
      existing.name = profile.name;
      existing.preset = profile.preset;
      existing.accessory = presetToAccessory(profile.preset);
      this.syncHumanBalancesFromEconomy();
      this.emit();
      return existing.seatIndex;
    }

    // Priority: empty seat first, then replace a bot seat (preferring folded/eliminated bot)
    let targetIdx = this.seats.findIndex((s) => !s.seated);
    if (targetIdx === -1) {
      targetIdx = this.seats.findIndex((s) => !s.isHuman && (s.eliminated || s.folded));
    }
    if (targetIdx === -1) {
      targetIdx = this.seats.findIndex((s) => !s.isHuman);
    }
    if (targetIdx === -1) {
      return -1; // Table full of 5 humans
    }

    const prevSeat = this.seats[targetIdx];
    const isMidHand = this.street !== 'idle' && this.street !== 'showdown';
    const wasReplacingActiveBot =
      isMidHand && prevSeat.seated && !prevSeat.isHuman && !prevSeat.folded && !prevSeat.eliminated;
    const wasBotTurn = wasReplacingActiveBot && this.activePlayerIndex === targetIdx;

    const econId = this.resolveEconomyId(profile.id);
    const chips = this.economy.getPlayerBalance(econId);

    this.seats[targetIdx] = {
      id: profile.id,
      name: profile.name,
      title: 'Jugador VIP',
      isHuman: true,
      seatIndex: targetIdx,
      preset: profile.preset,
      accessory: presetToAccessory(profile.preset),
      accentColor: '#f5b841',
      chips,
      holeCards: [],
      currentBet: 0,
      totalContribution: 0,
      folded: isMidHand,
      allIn: false,
      eliminated: isMidHand,
      seated: true,
      hasActedThisRound: isMidHand,
      lastAction: isMidHand ? 'Entra en la próxima' : null,
      expression: 'neutral',
      wonAmount: 0,
    };

    if (this.fillWithBots) {
      this.populateBotsInEmptySeats(isMidHand);
    }

    this.statusMessage = `${profile.name} se ha sentado en la mesa`;
    this.emit({ type: 'seat_change', playerId: profile.id, detail: 'joined' });

    if (wasReplacingActiveBot && (wasBotTurn || this.activeInHand().length <= 1 || this.isBettingRoundComplete())) {
      this.advanceTurnOrStreet();
    }

    return targetIdx;
  }

  public leaveHuman(playerId: string, options?: { kicked?: boolean }): boolean {
    const idx = this.seats.findIndex((s) => s.seated && s.isHuman && s.id === playerId);
    if (idx === -1) return false;

    const player = this.seats[idx];
    const isMidHand = this.street !== 'idle' && this.street !== 'showdown';
    const wasInHand = isMidHand && !player.folded && !player.eliminated;
    const wasTurn = this.activePlayerIndex === idx;
    const leavingName = player.name;
    const kicked = Boolean(options?.kicked);

    if (wasInHand) {
      // Auto-fold cleanly so pot contributions remain valid and hand never hangs
      player.folded = true;
      player.eliminated = true;
      player.hasActedThisRound = true;
      player.lastAction = kicked ? 'Expulsado' : 'Se levantó';
      player.expression = 'folded';
    }

    // Free seat (keep totalContribution in seat until hand ends if mid-hand, otherwise empty immediately)
    player.seated = false;
    player.isHuman = false;
    player.id = `left-${playerId}-${this.handNumber}`;

    if (!isMidHand) {
      this.seats[idx] = createEmptySeat(idx);
      if (this.fillWithBots && this.getHumanCount() > 0) {
        this.populateBotsInEmptySeats(false);
      }
    }

    this.statusMessage = kicked
      ? `${leavingName} fue expulsado de la mesa`
      : `${leavingName} abandonó la mesa`;
    this.emit({ type: 'seat_change', playerId, detail: kicked ? 'kicked' : 'left' });

    if (this.getHumanCount() === 0) {
      // If a mid-hand table aborts with no humans left in Shared Pot mode, refund pending human contributions
      if (isMidHand && this.economy.getMode() === 'shared_pot') {
        const pendingRefund = this.seats.reduce(
          (sum, s) => (s.id.startsWith('left-') && s.totalContribution > 0 ? sum + s.totalContribution : sum),
          0
        );
        if (pendingRefund > 0) {
          this.economy.reportCredit(
            pendingRefund,
            kicked ? 'Anulación Póker (expulsado)' : 'Anulación Póker',
            this.economy.getLocalPlayerId()
          );
          this.onEconomyMutated?.();
        }
      }
      this.resetToIdle();
      return true;
    }

    if (wasInHand && (wasTurn || this.activeInHand().length <= 1 || this.isBettingRoundComplete())) {
      this.advanceTurnOrStreet();
    }

    return true;
  }

  public setFillWithBots(fill: boolean): void {
    if (this.fillWithBots === fill) return;
    this.fillWithBots = fill;
    const isMidHand = this.street !== 'idle' && this.street !== 'showdown';

    if (fill) {
      if (this.getHumanCount() > 0) {
        this.populateBotsInEmptySeats(isMidHand);
      }
      this.statusMessage = 'Modo mesa: Humanos + Bots en huecos libres';
      this.emit({ type: 'seat_change', detail: 'bots_on' });
    } else {
      let needAdvance = false;
      for (let i = 0; i < this.seats.length; i++) {
        const s = this.seats[i];
        if (!s.seated || s.isHuman) continue;
        const wasInHand = isMidHand && !s.folded && !s.eliminated;
        const wasTurn = this.activePlayerIndex === i;
        if (wasInHand) {
          s.folded = true;
          s.eliminated = true;
          s.hasActedThisRound = true;
          s.seated = false;
          if (wasTurn || this.activeInHand().length <= 1 || this.isBettingRoundComplete()) {
            needAdvance = true;
          }
        } else {
          this.seats[i] = createEmptySeat(i);
        }
      }
      this.statusMessage = 'Modo mesa: Solo jugadores humanos';
      this.emit({ type: 'seat_change', detail: 'bots_off' });

      if (needAdvance) {
        this.advanceTurnOrStreet();
      }
    }
  }

  public canStartNextHand(): boolean {
    this.syncHumanBalancesFromEconomy();
    const funded = this.seats.filter((s) => s.seated && s.chips > 0);
    return funded.length >= 2 && this.getHumanCount() >= 1;
  }

  public startNewHand(): boolean {
    if (this.street !== 'idle' && this.street !== 'showdown') return false;

    // Clean up any ghost left seats and refill bots if enabled
    for (let i = 0; i < this.seats.length; i++) {
      if (!this.seats[i].seated) {
        this.seats[i] = createEmptySeat(i);
      } else if (!this.seats[i].isHuman && this.seats[i].chips <= 0) {
        this.seats[i].chips = STARTING_CHIPS;
      }
    }
    if (this.fillWithBots && this.getHumanCount() > 0) {
      this.populateBotsInEmptySeats(false);
    }

    this.syncHumanBalancesFromEconomy();

    for (const p of this.seats) {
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

    const activeSeats = this.seats.filter((p) => !p.eliminated);
    if (activeSeats.length < 2) {
      this.statusMessage = this.fillWithBots
        ? 'Se necesitan al menos 2 jugadores con fichas'
        : 'Esperando al menos 2 humanos sentados con fichas...';
      this.emit();
      return false;
    }

    this.handNumber += 1;
    this.street = 'preflop';
    this.communityCards = [];
    this.winners = [];
    this.winningCardIds = [];
    this.pots = [];
    this.currentBet = 0;
    this.minRaiseDelta = this.bigBlind;
    this.isRunout = false;
    this.turnDeadlineAt = null;

    this.dealerIndex = this.getNextOccupiedSeat(this.dealerIndex, (p) => !p.eliminated);
    if (activeSeats.length === 2) {
      this.smallBlindIndex = this.dealerIndex;
      this.bigBlindIndex = this.getNextOccupiedSeat(this.dealerIndex, (p) => !p.eliminated);
    } else {
      this.smallBlindIndex = this.getNextOccupiedSeat(this.dealerIndex, (p) => !p.eliminated);
      this.bigBlindIndex = this.getNextOccupiedSeat(this.smallBlindIndex, (p) => !p.eliminated);
    }

    this.deck = shuffleDeck(createDeck());
    for (let round = 0; round < 2; round++) {
      for (const p of this.seats) {
        if (!p.eliminated) {
          p.holeCards.push(this.deck.pop()!);
        }
      }
    }

    this.postBlind(this.smallBlindIndex, this.smallBlind, 'SB');
    this.postBlind(this.bigBlindIndex, this.bigBlind, 'BB');

    this.currentBet = Math.max(
      this.seats[this.smallBlindIndex].currentBet,
      this.seats[this.bigBlindIndex].currentBet
    );
    this.pots = calculateSidePots(this.seats);

    const firstToAct = this.getNextOccupiedSeat(
      this.bigBlindIndex,
      (p) => !p.eliminated && !p.folded && !p.allIn
    );

    this.activePlayerIndex = firstToAct;
    this.statusMessage = `Mano #${this.handNumber} — Ciegas ${this.smallBlind}/${this.bigBlind}`;

    if (firstToAct >= 0) {
      this.seats[firstToAct].expression = 'thinking';
      this.armTurnTimerForActive();
    }

    this.emit({ type: 'deal_cards' });

    if (this.shouldRunoutImmediately()) {
      this.isRunout = true;
      this.activePlayerIndex = -1;
      this.turnDeadlineAt = null;
      this.emit({ type: 'new_hand' });
    }

    return true;
  }

  public applyHumanAction(playerId: string, action: SharedPokerAction): boolean {
    if (action.type === 'start_hand') {
      return this.startNewHand();
    }

    if (action.type === 'rebuy') {
      if (this.street !== 'idle' && this.street !== 'showdown') return false;
      const seat = this.seats.find((s) => s.seated && s.isHuman && s.id === playerId);
      if (!seat) return false;
      const amount = Math.max(100, Math.floor(action.amount ?? STARTING_CHIPS));
      const econId = this.resolveEconomyId(playerId);
      this.economy.reportCredit(amount, 'Recarga', econId);
      this.syncHumanBalancesFromEconomy();
      seat.eliminated = false;
      seat.expression = 'happy';
      this.statusMessage = `${seat.name} recargó +${amount} peces dorados`;
      this.onEconomyMutated?.();
      this.emit({ type: 'rebuy', playerId });
      return true;
    }

    if (this.activePlayerIndex < 0 || this.street === 'idle' || this.street === 'showdown') {
      return false;
    }
    const active = this.seats[this.activePlayerIndex];
    if (!active || !active.isHuman || active.id !== playerId) {
      return false;
    }

    return this.executeSeatAction(this.activePlayerIndex, action);
  }

  public stepBotTurn(): boolean {
    if (!this.isActiveTurnBot()) return false;
    const idx = this.activePlayerIndex;
    const bot = this.seats[idx];
    const constraints = this.getActionConstraints(idx);
    if (!constraints) return false;
    const decision = decideBotAction(bot, this.communityCards, this.street, constraints, this.bigBlind);
    return this.executeSeatAction(idx, decision);
  }

  public stepRunout(): boolean {
    if (!this.isRunoutActive()) return false;
    this.advanceStreet();
    return this.street !== 'showdown';
  }

  public checkTurnTimeout(now = Date.now()): boolean {
    if (
      this.turnDeadlineAt === null ||
      now < this.turnDeadlineAt ||
      this.activePlayerIndex < 0 ||
      this.street === 'idle' ||
      this.street === 'showdown'
    ) {
      return false;
    }
    const active = this.seats[this.activePlayerIndex];
    if (!active || !active.isHuman) {
      this.turnDeadlineAt = null;
      return false;
    }
    const constraints = this.getActionConstraints(this.activePlayerIndex);
    if (!constraints) return false;
    return this.executeSeatAction(
      this.activePlayerIndex,
      constraints.canCheck ? { type: 'check' } : { type: 'fold' }
    );
  }

  public getActionConstraints(playerIndex = this.activePlayerIndex): ActionConstraints | null {
    if (playerIndex < 0 || this.street === 'showdown' || this.street === 'idle') {
      return null;
    }
    const player = this.seats[playerIndex];
    if (!player || player.folded || player.allIn || player.eliminated) {
      return null;
    }

    const callAmount = Math.max(0, this.currentBet - player.currentBet);
    const actualCall = Math.min(callAmount, player.chips);
    const canCheck = callAmount === 0;
    const canCall = callAmount > 0 && player.chips > 0;
    const maxRaiseTo = player.currentBet + player.chips;
    const desiredMinRaiseTo =
      this.currentBet === 0 ? this.bigBlind : this.currentBet + this.minRaiseDelta;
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
    return this.seats.reduce((sum, p) => sum + p.totalContribution, 0);
  }

  /**
   * Builds a per-viewer payload: public table snapshot (redacting all unrevealed hole cards)
   * plus privatePayload containing ONLY the viewer's own hole cards & live hand evaluation.
   */
  public buildClientEnvelope(
    viewerPlayerId: string,
    event?: GameEvent
  ): {
    tableId: 'poker';
    revision: number;
    snapshot: SharedPokerSnapshot;
    privatePayload?: SharedPokerPrivatePayload;
    event?: GameEvent;
  } {
    const isRealShowdown =
      this.street === 'showdown' && this.winners.some((w) => w.handName !== 'Por retiro');

    const seats: SharedPokerSeatSnapshot[] = this.seats.map((s) => {
      const revealCards = isRealShowdown && !s.folded && !s.eliminated;
      return {
        seatIndex: s.seatIndex,
        id: s.id,
        name: s.name,
        title: s.title,
        isHuman: s.isHuman,
        preset: s.preset,
        accessory: s.accessory,
        accentColor: s.accentColor,
        chips: s.chips,
        holeCards: revealCards ? s.holeCards.map((c) => ({ ...c })) : [],
        hasHiddenCards: s.holeCards.length > 0 && !s.folded && !s.eliminated,
        currentBet: s.currentBet,
        totalContribution: s.totalContribution,
        folded: s.folded,
        allIn: s.allIn,
        eliminated: s.eliminated,
        seated: s.seated,
        hasActedThisRound: s.hasActedThisRound,
        lastAction: s.lastAction,
        expression: s.expression,
        wonAmount: s.wonAmount,
        evaluatedHand: revealCards ? s.evaluatedHand : undefined,
      };
    });

    let privatePayload: SharedPokerPrivatePayload | undefined;
    const viewerSeat = this.seats.find((s) => s.seated && s.isHuman && s.id === viewerPlayerId);
    if (viewerSeat && viewerSeat.holeCards.length > 0) {
      let liveEval = viewerSeat.evaluatedHand;
      if (!liveEval && !viewerSeat.folded && this.communityCards.length >= 3) {
        liveEval = evaluateHand([...viewerSeat.holeCards, ...this.communityCards]);
      }
      privatePayload = {
        holeCards: viewerSeat.holeCards.map((c) => ({ ...c })),
        evaluatedHand: liveEval,
      };
    }

    const snapshot: SharedPokerSnapshot = {
      tableId: 'poker',
      revision: this.revision,
      fillWithBots: this.fillWithBots,
      humanCount: this.getHumanCount(),
      handNumber: this.handNumber,
      street: this.street,
      smallBlind: this.smallBlind,
      bigBlind: this.bigBlind,
      dealerIndex: this.dealerIndex,
      smallBlindIndex: this.smallBlindIndex,
      bigBlindIndex: this.bigBlindIndex,
      activePlayerIndex: this.activePlayerIndex,
      currentBet: this.currentBet,
      minRaiseDelta: this.minRaiseDelta,
      communityCards: this.communityCards.map((c) => ({ ...c })),
      seats,
      pots: this.pots.map((p) => ({
        amount: p.amount,
        eligiblePlayerIds: [...p.eligiblePlayerIds],
      })),
      winners: this.winners.map((w) => ({
        ...w,
        winningCardIds: [...w.winningCardIds],
      })),
      winningCardIds: [...this.winningCardIds],
      statusMessage: this.statusMessage,
      isRunout: this.isRunout,
      turnDeadlineAt: this.turnDeadlineAt,
      turnDurationMs: POKER_TURN_DURATION_MS,
    };

    return {
      tableId: 'poker',
      revision: this.revision,
      snapshot,
      privatePayload,
      event,
    };
  }

  private executeSeatAction(
    seatIdx: number,
    action: { type: 'fold' | 'check' | 'call' | 'raise'; amount?: number }
  ): boolean {
    const player = this.seats[seatIdx];
    const constraints = this.getActionConstraints(seatIdx);
    if (!player || !constraints) return false;

    let eventType: GameEvent['type'] = 'chip_bet';

    if (action.type === 'fold') {
      player.folded = true;
      player.hasActedThisRound = true;
      player.lastAction = 'Retirarse';
      player.expression = 'folded';
      this.statusMessage = `${player.name} se retira`;
      eventType = 'fold';
    } else if (action.type === 'check') {
      if (!constraints.canCheck) return false;
      player.hasActedThisRound = true;
      player.lastAction = 'Pasar';
      player.expression = 'neutral';
      this.statusMessage = `${player.name} pasa`;
      eventType = 'check';
    } else if (action.type === 'call') {
      if (!constraints.canCall) return false;
      const desired = Math.min(player.chips, this.currentBet - player.currentBet);
      const paid = this.debitPlayerChips(player, desired);
      if (paid <= 0) return false;
      player.currentBet += paid;
      player.totalContribution += paid;
      player.hasActedThisRound = true;
      if (player.chips === 0) {
        player.allIn = true;
        player.lastAction = `All-In ${player.currentBet}`;
        player.expression = 'nervous';
        this.statusMessage = `${player.name} va All-In (${player.currentBet})`;
      } else {
        player.lastAction = `Igualar ${paid}`;
        player.expression = 'neutral';
        this.statusMessage = `${player.name} iguala ${paid}`;
      }
      eventType = 'chip_bet';
    } else if (action.type === 'raise') {
      if (!constraints.canRaise) return false;
      const requested = action.amount ?? constraints.minRaiseTo;
      const targetBet = Math.max(
        constraints.minRaiseTo,
        Math.min(constraints.maxRaiseTo, Math.floor(requested))
      );
      const desiredAdd = targetBet - player.currentBet;
      if (desiredAdd <= 0 || desiredAdd > player.chips) return false;

      const added = this.debitPlayerChips(player, desiredAdd);
      if (added <= 0) return false;

      const actualTarget = player.currentBet + added;
      const prevBet = this.currentBet;
      const raiseDelta = actualTarget - prevBet;

      player.currentBet = actualTarget;
      player.totalContribution += added;
      player.hasActedThisRound = true;

      if (actualTarget > prevBet) {
        this.currentBet = actualTarget;
        if (raiseDelta >= this.minRaiseDelta) {
          this.minRaiseDelta = raiseDelta;
          for (const other of this.seats) {
            if (other.id !== player.id && !other.folded && !other.allIn && !other.eliminated) {
              other.hasActedThisRound = false;
            }
          }
        }
      }

      if (player.chips === 0) {
        player.allIn = true;
        player.lastAction = `All-In ${actualTarget}`;
        player.expression = 'confident';
        this.statusMessage = `${player.name} va All-In a ${actualTarget}`;
      } else {
        const verb = prevBet === 0 ? 'Apuesta' : 'Sube a';
        player.lastAction = `${verb} ${actualTarget}`;
        player.expression = 'confident';
        this.statusMessage = `${player.name} ${verb.toLowerCase()} ${actualTarget}`;
      }
      eventType = 'chip_bet';
    }

    this.pots = calculateSidePots(this.seats);
    this.emit({ type: eventType, playerId: player.id });
    this.advanceTurnOrStreet();
    return true;
  }

  private postBlind(seatIndex: number, blindAmount: number, label: string): void {
    const player = this.seats[seatIndex];
    const desired = Math.min(player.chips, blindAmount);
    const paid = this.debitPlayerChips(player, desired);
    player.currentBet += paid;
    player.totalContribution += paid;
    player.lastAction = `${label} ${paid}`;
    if (player.chips === 0) {
      player.allIn = true;
    }
  }

  private debitPlayerChips(player: InternalPokerSeat, amount: number): number {
    const clean = Math.max(0, Math.floor(amount));
    if (clean === 0) return 0;

    if (!player.isHuman) {
      const paid = Math.min(player.chips, clean);
      player.chips -= paid;
      return paid;
    }

    const econId = this.resolveEconomyId(player.id);
    const available = this.economy.getPlayerBalance(econId);
    const toDebit = Math.min(available, clean);
    if (toDebit <= 0) {
      player.chips = 0;
      return 0;
    }

    const res = this.economy.requestDebit(toDebit, 'Póker', econId);
    if (!res.ok) {
      this.syncHumanBalancesFromEconomy();
      return 0;
    }
    this.syncHumanBalancesFromEconomy();
    this.onEconomyMutated?.();
    return toDebit;
  }

  private creditPlayerChips(player: InternalPokerSeat, amount: number): void {
    const clean = Math.max(0, Math.floor(amount));
    if (clean === 0) return;

    if (!player.isHuman) {
      player.chips += clean;
      return;
    }

    const econId = this.resolveEconomyId(player.id);
    this.economy.reportCredit(clean, 'Póker', econId);
    this.syncHumanBalancesFromEconomy();
    this.onEconomyMutated?.();
  }

  private syncHumanBalancesFromEconomy(): void {
    for (const s of this.seats) {
      if (s.seated && s.isHuman) {
        s.chips = this.economy.getPlayerBalance(this.resolveEconomyId(s.id));
      }
    }
  }

  private populateBotsInEmptySeats(isMidHand: boolean): void {
    const usedNames = new Set(this.seats.filter((s) => s.seated).map((s) => s.name));
    for (let i = 0; i < MAX_POKER_SEATS; i++) {
      if (this.seats[i].seated) continue;
      const bp =
        BOT_BLUEPRINTS.find((b) => !usedNames.has(b.name)) ?? BOT_BLUEPRINTS[i % BOT_BLUEPRINTS.length];
      usedNames.add(bp.name);
      const bot = createBotSeat(i, bp);
      if (isMidHand) {
        bot.eliminated = true;
        bot.folded = true;
        bot.hasActedThisRound = true;
      }
      this.seats[i] = bot;
    }
  }

  private resetToIdle(): void {
    this.street = 'idle';
    this.activePlayerIndex = -1;
    this.isRunout = false;
    this.turnDeadlineAt = null;
    this.communityCards = [];
    this.pots = [];
    this.winners = [];
    this.winningCardIds = [];
    this.currentBet = 0;
    for (let i = 0; i < MAX_POKER_SEATS; i++) {
      this.seats[i] = createEmptySeat(i);
    }
    this.statusMessage = 'Mesa compartida lista — esperando jugadores';
    this.emit();
  }

  private getNextOccupiedSeat(fromIndex: number, predicate: (p: InternalPokerSeat) => boolean): number {
    const n = this.seats.length;
    for (let offset = 1; offset <= n; offset++) {
      const idx = (fromIndex + offset + n) % n;
      if (predicate(this.seats[idx])) return idx;
    }
    return -1;
  }

  private activeInHand(): InternalPokerSeat[] {
    return this.seats.filter((p) => !p.eliminated && !p.folded);
  }

  private canActPlayers(): InternalPokerSeat[] {
    return this.seats.filter((p) => !p.eliminated && !p.folded && !p.allIn);
  }

  private shouldRunoutImmediately(): boolean {
    const remaining = this.activeInHand();
    if (remaining.length <= 1) return false;
    const canAct = this.canActPlayers();
    if (canAct.length === 0) return true;
    if (canAct.length === 1) {
      return canAct[0].currentBet >= this.currentBet;
    }
    return false;
  }

  private isBettingRoundComplete(): boolean {
    const canAct = this.canActPlayers();
    if (canAct.length === 0) return true;
    return canAct.every((p) => p.hasActedThisRound && p.currentBet === this.currentBet);
  }

  private armTurnTimerForActive(): void {
    if (this.activePlayerIndex >= 0 && this.seats[this.activePlayerIndex]?.isHuman) {
      this.turnDeadlineAt = Date.now() + POKER_TURN_DURATION_MS;
    } else {
      this.turnDeadlineAt = null;
    }
  }

  private advanceTurnOrStreet(): void {
    const remaining = this.activeInHand();
    if (remaining.length === 1) {
      this.resolveSingleWinner(remaining[0]);
      return;
    }
    if (remaining.length === 0) {
      this.street = 'showdown';
      this.activePlayerIndex = -1;
      this.turnDeadlineAt = null;
      this.emit();
      return;
    }

    if (this.isBettingRoundComplete()) {
      if (this.shouldRunoutImmediately() && this.street !== 'river') {
        this.isRunout = true;
        this.activePlayerIndex = -1;
        this.turnDeadlineAt = null;
        this.emit();
        return;
      }
      this.advanceStreet();
      return;
    }

    const nextIdx = this.getNextOccupiedSeat(
      this.activePlayerIndex,
      (p) =>
        !p.eliminated &&
        !p.folded &&
        !p.allIn &&
        (!p.hasActedThisRound || p.currentBet < this.currentBet)
    );

    if (nextIdx === -1) {
      this.advanceStreet();
      return;
    }

    this.activePlayerIndex = nextIdx;
    this.seats[nextIdx].expression = 'thinking';
    this.armTurnTimerForActive();
    this.emit();
  }

  private advanceStreet(): void {
    for (const p of this.seats) {
      p.currentBet = 0;
      p.hasActedThisRound = false;
      if (!p.folded && !p.eliminated) {
        p.lastAction = p.allIn ? 'All-In' : null;
        p.expression = p.allIn ? 'nervous' : 'neutral';
      }
    }
    this.currentBet = 0;
    this.minRaiseDelta = this.bigBlind;

    if (this.street === 'preflop') {
      this.street = 'flop';
      this.deck.pop();
      this.communityCards.push(this.deck.pop()!, this.deck.pop()!, this.deck.pop()!);
      this.statusMessage = 'Flop en la mesa';
    } else if (this.street === 'flop') {
      this.street = 'turn';
      this.deck.pop();
      this.communityCards.push(this.deck.pop()!);
      this.statusMessage = 'Turn revelado';
    } else if (this.street === 'turn') {
      this.street = 'river';
      this.deck.pop();
      this.communityCards.push(this.deck.pop()!);
      this.statusMessage = 'River — Última ronda de apuestas';
    } else if (this.street === 'river') {
      this.resolveShowdown();
      return;
    }

    if (this.isRunout || this.shouldRunoutImmediately()) {
      this.isRunout = true;
      this.activePlayerIndex = -1;
      this.turnDeadlineAt = null;
      this.emit({ type: 'community_cards', detail: this.street });
      return;
    }

    const firstPostflop = this.getNextOccupiedSeat(
      this.dealerIndex,
      (p) => !p.eliminated && !p.folded && !p.allIn
    );
    this.activePlayerIndex = firstPostflop;
    if (firstPostflop >= 0) {
      this.seats[firstPostflop].expression = 'thinking';
    }
    this.armTurnTimerForActive();
    this.emit({ type: 'community_cards', detail: this.street });
  }

  private resolveSingleWinner(winner: InternalPokerSeat): void {
    const totalPot = this.getTotalPot();
    this.creditPlayerChips(winner, totalPot);
    winner.wonAmount = totalPot;
    winner.expression = 'happy';

    this.street = 'showdown';
    this.activePlayerIndex = -1;
    this.isRunout = false;
    this.turnDeadlineAt = null;
    this.winners = [
      {
        playerId: winner.id,
        amount: totalPot,
        potIndex: 0,
        handName: 'Por retiro',
        winningCardIds: [],
      },
    ];
    this.winningCardIds = [];
    this.statusMessage = `${winner.name} gana ${totalPot} fichas`;
    this.emit({ type: 'win', playerId: winner.id });
  }

  private resolveShowdown(): void {
    this.street = 'showdown';
    this.activePlayerIndex = -1;
    this.isRunout = false;
    this.turnDeadlineAt = null;

    const evaluations = new Map<string, EvaluatedHand>();
    for (const p of this.activeInHand()) {
      const hand = evaluateHand([...p.holeCards, ...this.communityCards]);
      p.evaluatedHand = hand;
      evaluations.set(p.id, hand);
    }

    const pots = calculateSidePots(this.seats);
    this.pots = pots;
    const winners = distributePots(pots, this.seats, evaluations, this.dealerIndex);
    this.winners = winners;

    const winnerTotals = new Map<string, number>();
    const highlightCards = new Set<string>();
    for (const w of winners) {
      winnerTotals.set(w.playerId, (winnerTotals.get(w.playerId) ?? 0) + w.amount);
      if (w.potIndex === 0) {
        for (const cid of w.winningCardIds) highlightCards.add(cid);
      }
    }
    this.winningCardIds = Array.from(highlightCards);

    for (const p of this.seats) {
      const won = winnerTotals.get(p.id) ?? 0;
      p.wonAmount = won;
      if (won > 0) {
        this.creditPlayerChips(p, won);
        p.expression = 'happy';
      } else if (!p.folded && !p.eliminated) {
        p.expression = 'shocked';
      }
    }

    const mainPotWinners = winners.filter((w) => w.potIndex === 0);
    if (mainPotWinners.length === 1) {
      const w = mainPotWinners[0];
      const player = this.seats.find((p) => p.id === w.playerId);
      if (player) {
        this.statusMessage = `${player.name} gana ${winnerTotals.get(w.playerId)} con ${w.handName}`;
      }
    } else if (mainPotWinners.length > 1) {
      const names = mainPotWinners
        .map((w) => this.seats.find((p) => p.id === w.playerId)?.name)
        .filter(Boolean)
        .join(' y ');
      this.statusMessage = `Empate (${mainPotWinners[0].handName}): reparten ${names}`;
    }

    this.emit({ type: 'showdown' });
  }

  private emit(event?: GameEvent): void {
    this.revision += 1;
    for (const l of this.listeners) {
      l(event);
    }
  }
}
