export type DiceCondition = 'over' | 'under';

export interface DiceMetrics {
  condition: DiceCondition;
  target: number;
  winChance: number;
  houseEdge: number;
  payoutMultiplier: number;
  bet: number;
  potentialPayout: number;
  potentialProfit: number;
}

export interface DiceRollResult {
  id: number;
  roll: number;
  target: number;
  condition: DiceCondition;
  winChance: number;
  payoutMultiplier: number;
  bet: number;
  won: boolean;
  payout: number;
  netProfit: number;
}

export interface DiceStats {
  totalRolls: number;
  totalWins: number;
  totalWagered: number;
  totalReturned: number;
}

export const DICE_MIN_TARGET = 2.0;
export const DICE_MAX_TARGET = 98.0;
export const DICE_DEFAULT_TARGET = 50.0;
export const DICE_DEFAULT_HOUSE_EDGE = 0.01; // 1% house edge -> 99 / winChance
export const DICE_MIN_HOUSE_EDGE = 0.005;
export const DICE_MAX_HOUSE_EDGE = 0.05;
export const DICE_MIN_BET = 10;
export const DICE_MAX_BET = 5000;
export const DICE_DEFAULT_BET = 25;
export const DICE_HISTORY_LIMIT = 18;

const BET_STEPS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];

/** Rounds a number to 2 decimal places safely. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Clamps the target threshold within safe bounds [2.00, 98.00] to avoid zero-division or invalid extremes. */
export function clampTarget(target: number): number {
  if (!Number.isFinite(target)) return DICE_DEFAULT_TARGET;
  return round2(Math.max(DICE_MIN_TARGET, Math.min(DICE_MAX_TARGET, target)));
}

/** Clamps house edge within safe casino bounds [0.5%, 5%]. */
export function clampHouseEdge(edge: number): number {
  if (!Number.isFinite(edge)) return DICE_DEFAULT_HOUSE_EDGE;
  return Math.round(Math.max(DICE_MIN_HOUSE_EDGE, Math.min(DICE_MAX_HOUSE_EDGE, edge)) * 10000) / 10000;
}

/** Computes win probability in percentage [2.00, 98.00]. */
export function calculateWinChance(condition: DiceCondition, target: number): number {
  const safeTarget = clampTarget(target);
  return condition === 'over' ? round2(100 - safeTarget) : safeTarget;
}

/** Computes fair payout multiplier applying house edge: ((1 - houseEdge) * 100) / winChance. */
export function calculateMultiplier(
  winChance: number,
  houseEdge: number = DICE_DEFAULT_HOUSE_EDGE
): number {
  const safeChance = Math.max(DICE_MIN_TARGET, Math.min(DICE_MAX_TARGET, winChance));
  const safeEdge = clampHouseEdge(houseEdge);
  const raw = ((1 - safeEdge) * 100) / safeChance;
  return Math.floor(raw * 10000) / 10000;
}

/** Computes integer chip payout for a winning roll. */
export function calculatePotentialPayout(bet: number, multiplier: number): number {
  const safeBet = Math.max(0, Math.floor(bet));
  if (safeBet <= 0 || !Number.isFinite(multiplier) || multiplier <= 0) return 0;
  return Math.floor(safeBet * multiplier);
}

/** Evaluates whether a roll in [0.00, 99.99] wins for the given condition and target. */
export function evaluateDiceRoll(
  roll: number,
  condition: DiceCondition,
  target: number
): boolean {
  const safeTarget = clampTarget(target);
  return condition === 'over' ? roll > safeTarget : roll < safeTarget;
}

export class DiceEngine {
  private condition: DiceCondition = 'over';
  private target: number = DICE_DEFAULT_TARGET;
  private houseEdge: number;
  private bet: number = DICE_DEFAULT_BET;
  private history: DiceRollResult[] = [];
  private nextRollId = 1;
  private stats: DiceStats = {
    totalRolls: 0,
    totalWins: 0,
    totalWagered: 0,
    totalReturned: 0,
  };

  constructor(houseEdge: number = DICE_DEFAULT_HOUSE_EDGE) {
    this.houseEdge = clampHouseEdge(houseEdge);
  }

  public getCondition(): DiceCondition {
    return this.condition;
  }

  public setCondition(condition: DiceCondition): void {
    this.condition = condition;
  }

  public toggleCondition(): DiceCondition {
    this.condition = this.condition === 'over' ? 'under' : 'over';
    return this.condition;
  }

  public getTarget(): number {
    return this.target;
  }

  public setTarget(target: number): number {
    this.target = clampTarget(target);
    return this.target;
  }

  public getHouseEdge(): number {
    return this.houseEdge;
  }

  public setHouseEdge(edge: number): number {
    this.houseEdge = clampHouseEdge(edge);
    return this.houseEdge;
  }

  public getBet(): number {
    return this.bet;
  }

  public setBet(amount: number, maxAvailable?: number): number {
    if (!Number.isFinite(amount)) return this.bet;
    const cap =
      typeof maxAvailable === 'number' && maxAvailable >= DICE_MIN_BET
        ? Math.min(DICE_MAX_BET, Math.floor(maxAvailable))
        : DICE_MAX_BET;
    this.bet = Math.max(DICE_MIN_BET, Math.min(cap, Math.floor(amount)));
    return this.bet;
  }

  public increaseBet(maxAvailable?: number): number {
    const next = BET_STEPS.find((s) => s > this.bet) ?? DICE_MAX_BET;
    return this.setBet(next, maxAvailable);
  }

  public decreaseBet(): number {
    const prev = [...BET_STEPS].reverse().find((s) => s < this.bet) ?? DICE_MIN_BET;
    return this.setBet(prev);
  }

  public halfBet(): number {
    return this.setBet(Math.floor(this.bet / 2));
  }

  public doubleBet(maxAvailable?: number): number {
    return this.setBet(this.bet * 2, maxAvailable);
  }

  public setMinBet(): number {
    return this.setBet(DICE_MIN_BET);
  }

  public setMaxBet(availableChips: number): number {
    if (availableChips < DICE_MIN_BET) {
      return this.setBet(DICE_MIN_BET);
    }
    return this.setBet(Math.min(DICE_MAX_BET, Math.floor(availableChips)));
  }

  public getMetrics(): DiceMetrics {
    const winChance = calculateWinChance(this.condition, this.target);
    const payoutMultiplier = calculateMultiplier(winChance, this.houseEdge);
    const potentialPayout = calculatePotentialPayout(this.bet, payoutMultiplier);
    return {
      condition: this.condition,
      target: this.target,
      winChance,
      houseEdge: this.houseEdge,
      payoutMultiplier,
      bet: this.bet,
      potentialPayout,
      potentialProfit: Math.max(0, potentialPayout - this.bet),
    };
  }

  public getHistory(): DiceRollResult[] {
    return this.history.slice();
  }

  public getLastResult(): DiceRollResult | null {
    return this.history[0] ?? null;
  }

  public getStats(): DiceStats {
    return { ...this.stats };
  }

  /**
   * Executes a single digital die roll in [0.00, 99.99].
   * Returns null if availableChips cannot cover the current bet.
   */
  public roll(availableChips: number, rng: () => number = Math.random): DiceRollResult | null {
    if (!Number.isFinite(availableChips) || availableChips < this.bet || this.bet < DICE_MIN_BET) {
      return null;
    }

    const raw = Math.max(0, Math.min(0.9999999, rng()));
    const rollValue = Math.floor(raw * 10000) / 100; // 0.00 .. 99.99
    const metrics = this.getMetrics();
    const won = evaluateDiceRoll(rollValue, metrics.condition, metrics.target);
    const payout = won ? metrics.potentialPayout : 0;

    const result: DiceRollResult = {
      id: this.nextRollId++,
      roll: rollValue,
      target: metrics.target,
      condition: metrics.condition,
      winChance: metrics.winChance,
      payoutMultiplier: metrics.payoutMultiplier,
      bet: metrics.bet,
      won,
      payout,
      netProfit: payout - metrics.bet,
    };

    this.history.unshift(result);
    if (this.history.length > DICE_HISTORY_LIMIT) {
      this.history.length = DICE_HISTORY_LIMIT;
    }

    this.stats.totalRolls += 1;
    if (won) this.stats.totalWins += 1;
    this.stats.totalWagered += metrics.bet;
    this.stats.totalReturned += payout;

    return result;
  }
}
