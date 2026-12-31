/**
 * Decoupled game logic for Glacial Boxes ("Cajas Sorpresa 3D").
 * Zero Three.js or DOM dependencies — pure state, sealed layout generation,
 * combinatorial multiplier scaling, Cash Out, and round resolution.
 */

export type BoxCountOption = 6 | 9 | 12;

export type BoxPrizeType = 'gold_fish' | 'ice_gem' | 'multiplier_star';
export type BoxTrapType = 'boot' | 'urchin' | 'frost_bomb';

export type BoxesPhase = 'idle' | 'playing' | 'cashed_out' | 'cleared' | 'busted';

export interface BoxCell {
  index: number;
  kind: 'prize' | 'trap';
  prizeType?: BoxPrizeType;
  trapType?: BoxTrapType;
  opened: boolean;
  /** Marginal chips added to the pot when this prize box was opened */
  revealedBonusChips: number;
  /** Cumulative multiplier achieved when this box was opened */
  revealedMultiplier: number;
  /** Order in which this box was opened (1-based), or 0 if not opened by player */
  openOrder: number;
}

export interface BoxesHistoryEntry {
  id: number;
  bet: number;
  boxCount: BoxCountOption;
  trapCount: number;
  openedSafe: number;
  outcome: 'cashout' | 'cleared' | 'bust';
  multiplier: number;
  payout: number;
}

export interface BoxesOpenResult {
  outcome: 'prize' | 'cleared' | 'trap';
  box: BoxCell;
  openedSafeCount: number;
  safeTotal: number;
  currentMultiplier: number;
  currentPot: number;
  nextMultiplier: number | null;
  /** Non-zero only when outcome === 'cleared' (auto cash-out on full clear) */
  payout: number;
}

export interface BoxesCashOutResult {
  payout: number;
  multiplier: number;
  openedSafeCount: number;
  safeTotal: number;
}

export interface BoxesState {
  phase: BoxesPhase;
  bet: number;
  boxCount: BoxCountOption;
  trapCount: number;
  boxes: BoxCell[];
  openedSafeCount: number;
  safeTotal: number;
  currentMultiplier: number;
  currentPot: number;
  nextMultiplier: number | null;
  nextPot: number | null;
  canCashOut: boolean;
  lastPayout: number;
  roundsPlayed: number;
  biggestWin: number;
  history: BoxesHistoryEntry[];
}

export const BOX_COUNT_OPTIONS: readonly BoxCountOption[] = [6, 9, 12];
export const BOXES_MIN_BET = 5;
export const BOXES_MAX_BET = 2500;
export const BOXES_HOUSE_EDGE = 0.03;

const PRIZE_TYPES: readonly BoxPrizeType[] = ['gold_fish', 'ice_gem', 'multiplier_star'];
const TRAP_TYPES: readonly BoxTrapType[] = ['boot', 'urchin', 'frost_bomb'];

export function getTrapLimits(boxCount: BoxCountOption): { min: number; max: number; defaultTraps: number } {
  if (boxCount === 6) return { min: 1, max: 4, defaultTraps: 2 };
  if (boxCount === 12) return { min: 1, max: 9, defaultTraps: 4 };
  return { min: 1, max: 6, defaultTraps: 3 };
}

/**
 * Computes the fair combinatorial multiplier after opening `openedSafe` prize boxes
 * out of `boxCount` total boxes containing `trapCount` traps, with a 3% house edge.
 */
export function computeBoxesMultiplier(
  boxCount: BoxCountOption,
  trapCount: number,
  openedSafe: number
): number {
  const safeTotal = boxCount - trapCount;
  if (openedSafe <= 0 || safeTotal <= 0) return 1.0;
  const clamped = Math.min(openedSafe, safeTotal);

  let survivalProb = 1;
  for (let i = 0; i < clamped; i++) {
    survivalProb *= (safeTotal - i) / (boxCount - i);
  }
  if (survivalProb <= 0) return 1.0;

  const raw = (1 - BOXES_HOUSE_EDGE) / survivalProb;
  const rounded = Math.round(raw * 100) / 100;
  return Math.max(1.04, rounded);
}

export class BoxesEngine {
  private readonly rng: () => number;
  private phase: BoxesPhase = 'idle';
  private bet = 50;
  private boxCount: BoxCountOption = 9;
  private trapCount = 3;
  private boxes: BoxCell[] = [];
  private openedSafeCount = 0;
  private currentMultiplier = 1.0;
  private currentPot = 0;
  private lastPayout = 0;
  private roundsPlayed = 0;
  private biggestWin = 0;
  private history: BoxesHistoryEntry[] = [];
  private historySeq = 1;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
    this.boxes = this.createPreviewBoxes(this.boxCount);
  }

  private createPreviewBoxes(count: BoxCountOption): BoxCell[] {
    const cells: BoxCell[] = [];
    for (let i = 0; i < count; i++) {
      cells.push({
        index: i,
        kind: 'prize',
        prizeType: PRIZE_TYPES[i % PRIZE_TYPES.length],
        opened: false,
        revealedBonusChips: 0,
        revealedMultiplier: 1,
        openOrder: 0,
      });
    }
    return cells;
  }

  public isRoundActive(): boolean {
    return this.phase === 'playing';
  }

  public setBet(amount: number, maxAvailable?: number): number {
    if (this.phase === 'playing') return this.bet;
    const cap =
      maxAvailable !== undefined
        ? Math.max(BOXES_MIN_BET, Math.min(BOXES_MAX_BET, Math.floor(maxAvailable)))
        : BOXES_MAX_BET;
    const clamped = Math.max(BOXES_MIN_BET, Math.min(cap, Math.floor(amount)));
    this.bet = clamped;
    return this.bet;
  }

  public adjustBetHalf(maxAvailable: number): number {
    return this.setBet(Math.floor(this.bet / 2), maxAvailable);
  }

  public adjustBetDouble(maxAvailable: number): number {
    return this.setBet(this.bet * 2, maxAvailable);
  }

  public setBetMin(): number {
    return this.setBet(BOXES_MIN_BET);
  }

  public setBetMax(maxAvailable: number): number {
    return this.setBet(Math.min(BOXES_MAX_BET, Math.floor(maxAvailable)), maxAvailable);
  }

  public setBoxCount(count: BoxCountOption): boolean {
    if (this.phase === 'playing') return false;
    if (!BOX_COUNT_OPTIONS.includes(count)) return false;
    this.boxCount = count;
    const limits = getTrapLimits(count);
    if (this.trapCount < limits.min || this.trapCount > limits.max) {
      this.trapCount = limits.defaultTraps;
    }
    this.phase = 'idle';
    this.openedSafeCount = 0;
    this.currentMultiplier = 1.0;
    this.currentPot = 0;
    this.lastPayout = 0;
    this.boxes = this.createPreviewBoxes(count);
    return true;
  }

  public setTrapCount(traps: number): boolean {
    if (this.phase === 'playing') return false;
    const limits = getTrapLimits(this.boxCount);
    const clamped = Math.max(limits.min, Math.min(limits.max, Math.floor(traps)));
    this.trapCount = clamped;
    if (this.phase !== 'idle') {
      this.phase = 'idle';
      this.boxes = this.createPreviewBoxes(this.boxCount);
    }
    return true;
  }

  /**
   * Starts a new round, sealing all box contents upfront via Fisher-Yates shuffle.
   * Returns `{ cost }` to deduct from the shared bankroll, or `null` if invalid/insufficient chips.
   */
  public startRound(availableChips: number): { cost: number } | null {
    if (this.phase === 'playing') return null;
    if (availableChips < this.bet || this.bet < BOXES_MIN_BET) return null;

    const indices: number[] = [];
    for (let i = 0; i < this.boxCount; i++) {
      indices.push(i);
    }

    // Fisher-Yates shuffle to pick trap slots upfront (zero reactive rigging)
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = indices[i];
      indices[i] = indices[j];
      indices[j] = tmp;
    }

    const trapSet = new Set(indices.slice(0, this.trapCount));
    const sealed: BoxCell[] = [];
    for (let i = 0; i < this.boxCount; i++) {
      if (trapSet.has(i)) {
        const trapType = TRAP_TYPES[Math.floor(this.rng() * TRAP_TYPES.length)];
        sealed.push({
          index: i,
          kind: 'trap',
          trapType,
          opened: false,
          revealedBonusChips: 0,
          revealedMultiplier: 0,
          openOrder: 0,
        });
      } else {
        const prizeType = PRIZE_TYPES[Math.floor(this.rng() * PRIZE_TYPES.length)];
        sealed.push({
          index: i,
          kind: 'prize',
          prizeType,
          opened: false,
          revealedBonusChips: 0,
          revealedMultiplier: 1,
          openOrder: 0,
        });
      }
    }

    this.boxes = sealed;
    this.phase = 'playing';
    this.openedSafeCount = 0;
    this.currentMultiplier = 1.0;
    this.currentPot = 0;
    this.lastPayout = 0;

    return { cost: this.bet };
  }

  public openBox(index: number): BoxesOpenResult | null {
    if (this.phase !== 'playing') return null;
    const box = this.boxes[index];
    if (!box || box.opened) return null;

    const safeTotal = this.boxCount - this.trapCount;
    box.opened = true;
    box.openOrder = this.openedSafeCount + 1;

    if (box.kind === 'trap') {
      this.phase = 'busted';
      this.currentMultiplier = 0;
      this.currentPot = 0;
      this.lastPayout = 0;
      this.roundsPlayed++;
      this.pushHistory('bust', 0, 0);

      return {
        outcome: 'trap',
        box: { ...box },
        openedSafeCount: this.openedSafeCount,
        safeTotal,
        currentMultiplier: 0,
        currentPot: 0,
        nextMultiplier: null,
        payout: 0,
      };
    }

    // Prize box opened
    const prevPot = this.currentPot;
    this.openedSafeCount++;
    this.currentMultiplier = computeBoxesMultiplier(
      this.boxCount,
      this.trapCount,
      this.openedSafeCount
    );
    this.currentPot = Math.max(this.bet + 1, Math.floor(this.bet * this.currentMultiplier));
    box.revealedBonusChips = Math.max(1, this.currentPot - prevPot);
    box.revealedMultiplier = this.currentMultiplier;

    if (this.openedSafeCount >= safeTotal) {
      // Cleared all safe boxes -> automatic full payout!
      this.phase = 'cleared';
      this.lastPayout = this.currentPot;
      this.roundsPlayed++;
      if (this.lastPayout > this.biggestWin) {
        this.biggestWin = this.lastPayout;
      }
      this.pushHistory('cleared', this.currentMultiplier, this.lastPayout);

      return {
        outcome: 'cleared',
        box: { ...box },
        openedSafeCount: this.openedSafeCount,
        safeTotal,
        currentMultiplier: this.currentMultiplier,
        currentPot: this.currentPot,
        nextMultiplier: null,
        payout: this.lastPayout,
      };
    }

    const nextMult = computeBoxesMultiplier(
      this.boxCount,
      this.trapCount,
      this.openedSafeCount + 1
    );

    return {
      outcome: 'prize',
      box: { ...box },
      openedSafeCount: this.openedSafeCount,
      safeTotal,
      currentMultiplier: this.currentMultiplier,
      currentPot: this.currentPot,
      nextMultiplier: nextMult,
      payout: 0,
    };
  }

  public openRandomBox(): BoxesOpenResult | null {
    if (this.phase !== 'playing') return null;
    const closed = this.boxes.filter((b) => !b.opened);
    if (closed.length === 0) return null;
    const pick = closed[Math.floor(this.rng() * closed.length)];
    return this.openBox(pick.index);
  }

  public cashOut(): BoxesCashOutResult | null {
    if (this.phase !== 'playing' || this.openedSafeCount < 1) return null;
    const safeTotal = this.boxCount - this.trapCount;
    const payout = this.currentPot;
    const mult = this.currentMultiplier;

    this.phase = 'cashed_out';
    this.lastPayout = payout;
    this.roundsPlayed++;
    if (payout > this.biggestWin) {
      this.biggestWin = payout;
    }
    this.pushHistory('cashout', mult, payout);

    return {
      payout,
      multiplier: mult,
      openedSafeCount: this.openedSafeCount,
      safeTotal,
    };
  }

  private pushHistory(outcome: 'cashout' | 'cleared' | 'bust', multiplier: number, payout: number): void {
    this.history.unshift({
      id: this.historySeq++,
      bet: this.bet,
      boxCount: this.boxCount,
      trapCount: this.trapCount,
      openedSafe: this.openedSafeCount,
      outcome,
      multiplier,
      payout,
    });
    if (this.history.length > 8) {
      this.history.pop();
    }
  }

  public getState(): BoxesState {
    const safeTotal = this.boxCount - this.trapCount;
    const nextMult =
      this.phase === 'playing' && this.openedSafeCount < safeTotal
        ? computeBoxesMultiplier(this.boxCount, this.trapCount, this.openedSafeCount + 1)
        : this.phase === 'idle'
        ? computeBoxesMultiplier(this.boxCount, this.trapCount, 1)
        : null;
    const nextPot = nextMult !== null ? Math.max(this.bet + 1, Math.floor(this.bet * nextMult)) : null;

    return {
      phase: this.phase,
      bet: this.bet,
      boxCount: this.boxCount,
      trapCount: this.trapCount,
      boxes: this.boxes.map((b) => ({ ...b })),
      openedSafeCount: this.openedSafeCount,
      safeTotal,
      currentMultiplier: this.currentMultiplier,
      currentPot: this.currentPot,
      nextMultiplier: nextMult,
      nextPot,
      canCashOut: this.phase === 'playing' && this.openedSafeCount >= 1,
      lastPayout: this.lastPayout,
      roundsPlayed: this.roundsPlayed,
      biggestWin: this.biggestWin,
      history: this.history.map((h) => ({ ...h })),
    };
  }
}
