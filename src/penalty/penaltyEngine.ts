export type PenaltyZoneId =
  | 'top-left'
  | 'top-right'
  | 'center'
  | 'bottom-left'
  | 'bottom-right';

export interface PenaltyZoneConfig {
  id: PenaltyZoneId;
  label: string;
  shortLabel: string;
  keyHint: string;
  /** Normalized horizontal target inside goal (-1 = left post, +1 = right post) */
  normX: number;
  /** Normalized vertical target inside goal (0 = ground, 1 = crossbar) */
  normY: number;
}

export const PENALTY_ZONES: ReadonlyArray<PenaltyZoneConfig> = [
  {
    id: 'top-left',
    label: 'Escuadra Izquierda',
    shortLabel: 'Arr. Izq.',
    keyHint: '1',
    normX: -0.68,
    normY: 0.78,
  },
  {
    id: 'top-right',
    label: 'Escuadra Derecha',
    shortLabel: 'Arr. Der.',
    keyHint: '2',
    normX: 0.68,
    normY: 0.78,
  },
  {
    id: 'center',
    label: 'Centro (Panenka)',
    shortLabel: 'Centro',
    keyHint: '3',
    normX: 0,
    normY: 0.56,
  },
  {
    id: 'bottom-left',
    label: 'Raso Izquierda',
    shortLabel: 'Ab. Izq.',
    keyHint: '4',
    normX: -0.68,
    normY: 0.22,
  },
  {
    id: 'bottom-right',
    label: 'Raso Derecha',
    shortLabel: 'Ab. Der.',
    keyHint: '5',
    normX: 0.68,
    normY: 0.22,
  },
];

export const PENALTY_MIN_BET = 10;
export const PENALTY_MAX_BET = 2000;
export const PENALTY_BET_STEPS: ReadonlyArray<number> = [
  10, 25, 50, 100, 250, 500, 1000, 2000,
];

/**
 * Progressive multiplier table (1..10 consecutive goals).
 * Tuned around ~66% goal probability per kick (~96% RTP per step).
 */
export const PENALTY_MULTIPLIERS: ReadonlyArray<number> = [
  1.45,
  2.15,
  3.25,
  5.0,
  7.6,
  11.5,
  17.5,
  26.5,
  40.0,
  60.0,
];

export const PENALTY_MAX_GOALS = PENALTY_MULTIPLIERS.length;

/** Base probability of scoring on a kick (remaining splits between save and woodwork). */
export const PENALTY_GOAL_PROBABILITY = 0.66;
/** Probability of hitting the post/crossbar when the kick misses (rest is keeper save). */
export const PENALTY_WOODWORK_SHARE = 0.2;

export type PenaltyPhase = 'idle' | 'aiming' | 'kicking' | 'scored' | 'lost' | 'cashed_out';

export type PenaltyShotOutcomeKind = 'goal' | 'saved' | 'post';

export interface PenaltyShotResult {
  round: number;
  targetZone: PenaltyZoneId;
  keeperZone: PenaltyZoneId;
  outcome: PenaltyShotOutcomeKind;
  goalsAfter: number;
  multiplierAfter: number;
  potentialPayout: number;
  autoCashedOut: boolean;
  payoutAwarded: number;
}

export interface PenaltyCashOutResult {
  goals: number;
  bet: number;
  multiplier: number;
  payout: number;
}

export interface PenaltyState {
  phase: PenaltyPhase;
  bet: number;
  activeBet: number;
  goals: number;
  currentMultiplier: number;
  nextMultiplier: number | null;
  potentialPayout: number;
  canCashOut: boolean;
  lastShot: PenaltyShotResult | null;
  lastCashOut: PenaltyCashOutResult | null;
  history: PenaltyShotResult[];
}

export type RngFn = () => number;

export function getPenaltyZoneConfig(id: PenaltyZoneId): PenaltyZoneConfig {
  const found = PENALTY_ZONES.find((z) => z.id === id);
  return found ?? PENALTY_ZONES[2];
}

export function getMultiplierForGoals(goals: number): number {
  if (goals <= 0) return 0;
  const idx = Math.min(goals, PENALTY_MULTIPLIERS.length) - 1;
  return PENALTY_MULTIPLIERS[idx];
}

export function computePenaltyPayout(bet: number, multiplier: number): number {
  if (bet <= 0 || multiplier <= 0) return 0;
  return Math.floor(bet * multiplier);
}

/**
 * Decoupled Penalty Shootout ("Glacial Penalties") engine.
 * Handles shootout lifecycle, goalkeeper AI dive selection, progressive multipliers,
 * bet sizing helpers, and Cash Out settlement.
 */
export class PenaltyEngine {
  private readonly rng: RngFn;
  private bet = 50;
  private activeBet = 0;
  private phase: PenaltyPhase = 'idle';
  private goals = 0;
  private lastShot: PenaltyShotResult | null = null;
  private lastCashOut: PenaltyCashOutResult | null = null;
  private history: PenaltyShotResult[] = [];
  private pendingShot: PenaltyShotResult | null = null;

  constructor(rng: RngFn = Math.random) {
    this.rng = rng;
  }

  public getBet(): number {
    return this.bet;
  }

  public setBet(amount: number, maxAvailable?: number): number {
    const cap =
      maxAvailable !== undefined
        ? Math.max(PENALTY_MIN_BET, Math.min(PENALTY_MAX_BET, Math.floor(maxAvailable)))
        : PENALTY_MAX_BET;
    const clamped = Math.max(PENALTY_MIN_BET, Math.min(cap, Math.floor(amount)));
    this.bet = clamped;
    return this.bet;
  }

  public increaseBet(maxAvailable?: number): number {
    const nextStep = PENALTY_BET_STEPS.find((s) => s > this.bet);
    return this.setBet(nextStep ?? PENALTY_MAX_BET, maxAvailable);
  }

  public decreaseBet(): number {
    for (let i = PENALTY_BET_STEPS.length - 1; i >= 0; i--) {
      if (PENALTY_BET_STEPS[i] < this.bet) {
        return this.setBet(PENALTY_BET_STEPS[i]);
      }
    }
    return this.setBet(PENALTY_MIN_BET);
  }

  public halfBet(): number {
    return this.setBet(Math.floor(this.bet / 2));
  }

  public doubleBet(maxAvailable?: number): number {
    return this.setBet(this.bet * 2, maxAvailable);
  }

  public setMinBet(): number {
    return this.setBet(PENALTY_MIN_BET);
  }

  public setMaxBet(availableChips: number): number {
    if (availableChips < PENALTY_MIN_BET) {
      return this.setBet(PENALTY_MIN_BET);
    }
    return this.setBet(Math.min(PENALTY_MAX_BET, availableChips));
  }

  public isRoundActive(): boolean {
    return this.phase === 'aiming' || this.phase === 'kicking' || this.phase === 'scored';
  }

  public isKickInFlight(): boolean {
    return this.phase === 'kicking';
  }

  public hasMultiplierAtRisk(): boolean {
    return this.isRoundActive() && (this.goals > 0 || this.activeBet > 0);
  }

  public canStartRound(availableChips: number): boolean {
    if (this.isRoundActive()) return false;
    return availableChips >= this.bet && this.bet >= PENALTY_MIN_BET;
  }

  public canShoot(): boolean {
    return this.phase === 'aiming' || this.phase === 'scored';
  }

  public canCashOut(): boolean {
    return this.phase === 'scored' && this.goals >= 1 && this.activeBet > 0;
  }

  public getState(): PenaltyState {
    const currentMultiplier = getMultiplierForGoals(this.goals);
    const nextMultiplier =
      this.goals < PENALTY_MAX_GOALS ? getMultiplierForGoals(this.goals + 1) : null;
    const potentialPayout =
      this.activeBet > 0 && currentMultiplier > 0
        ? computePenaltyPayout(this.activeBet, currentMultiplier)
        : 0;

    return {
      phase: this.phase,
      bet: this.bet,
      activeBet: this.activeBet,
      goals: this.goals,
      currentMultiplier,
      nextMultiplier,
      potentialPayout,
      canCashOut: this.canCashOut(),
      lastShot: this.lastShot ? { ...this.lastShot } : null,
      lastCashOut: this.lastCashOut ? { ...this.lastCashOut } : null,
      history: this.history.map((h) => ({ ...h })),
    };
  }

  /**
   * Starts a new shootout round, returning the wager cost to deduct from shared chips,
   * or null if chips are insufficient or a round is already active.
   */
  public startRound(availableChips: number): { bet: number } | null {
    if (!this.canStartRound(availableChips)) return null;
    this.activeBet = this.bet;
    this.goals = 0;
    this.phase = 'aiming';
    this.lastShot = null;
    this.lastCashOut = null;
    this.pendingShot = null;
    return { bet: this.activeBet };
  }

  /**
   * Initiates a kick toward `targetZone` and pre-computes the goalkeeper dive & outcome
   * so the 3D arena can animate the exact trajectory and dive.
   * Call `finishShot()` once the 3D ball impact resolves to update state & settle auto-cashout.
   */
  public prepareShot(targetZone: PenaltyZoneId): PenaltyShotResult | null {
    if (!this.canShoot()) return null;

    const roll = this.rng();
    const isGoal = roll < PENALTY_GOAL_PROBABILITY;
    const otherZones = PENALTY_ZONES.filter((z) => z.id !== targetZone);

    let outcome: PenaltyShotOutcomeKind;
    let keeperZone: PenaltyZoneId;

    if (isGoal) {
      outcome = 'goal';
      // Keeper dives to one of the other 4 zones (creates convincing visual near-misses)
      const pickIdx = Math.min(
        otherZones.length - 1,
        Math.floor(this.rng() * otherZones.length)
      );
      keeperZone = otherZones[pickIdx].id;
    } else {
      const missRoll = this.rng();
      if (missRoll < PENALTY_WOODWORK_SHARE) {
        outcome = 'post';
        // Keeper dives toward a plausible side while the ball clanks off the post/crossbar
        const pickIdx = Math.min(
          otherZones.length - 1,
          Math.floor(this.rng() * otherZones.length)
        );
        keeperZone = otherZones[pickIdx].id;
      } else {
        outcome = 'saved';
        keeperZone = targetZone;
      }
    }

    const round = this.goals + 1;
    const goalsAfter = outcome === 'goal' ? this.goals + 1 : 0;
    const multiplierAfter = outcome === 'goal' ? getMultiplierForGoals(goalsAfter) : 0;
    const potentialPayout =
      outcome === 'goal' ? computePenaltyPayout(this.activeBet, multiplierAfter) : 0;
    const autoCashedOut = outcome === 'goal' && goalsAfter >= PENALTY_MAX_GOALS;
    const payoutAwarded = autoCashedOut ? potentialPayout : 0;

    const result: PenaltyShotResult = {
      round,
      targetZone,
      keeperZone,
      outcome,
      goalsAfter,
      multiplierAfter,
      potentialPayout,
      autoCashedOut,
      payoutAwarded,
    };

    this.phase = 'kicking';
    this.pendingShot = result;
    return { ...result };
  }

  /**
   * Commits the pending shot once the 3D ball reaches the goal line.
   */
  public finishShot(): PenaltyShotResult | null {
    if (this.phase !== 'kicking' || !this.pendingShot) return null;
    const res = this.pendingShot;
    this.pendingShot = null;
    this.lastShot = res;
    this.history = [res, ...this.history].slice(0, 12);

    if (res.outcome === 'goal') {
      this.goals = res.goalsAfter;
      if (res.autoCashedOut) {
        this.lastCashOut = {
          goals: this.goals,
          bet: this.activeBet,
          multiplier: res.multiplierAfter,
          payout: res.payoutAwarded,
        };
        this.phase = 'cashed_out';
        this.activeBet = 0;
      } else {
        this.phase = 'scored';
      }
    } else {
      this.goals = 0;
      this.activeBet = 0;
      this.phase = 'lost';
    }

    return { ...res };
  }

  /**
   * Convenience helper for synchronous resolution (useful in tests).
   */
  public shootImmediate(targetZone: PenaltyZoneId): PenaltyShotResult | null {
    const prep = this.prepareShot(targetZone);
    if (!prep) return null;
    return this.finishShot();
  }

  /**
   * Cashes out the current shootout after at least 1 goal.
   * Returns payout = Math.floor(activeBet * currentMultiplier) to credit to shared chips.
   */
  public cashOut(): PenaltyCashOutResult | null {
    if (!this.canCashOut()) return null;
    const multiplier = getMultiplierForGoals(this.goals);
    const payout = computePenaltyPayout(this.activeBet, multiplier);
    const res: PenaltyCashOutResult = {
      goals: this.goals,
      bet: this.activeBet,
      multiplier,
      payout,
    };
    this.lastCashOut = res;
    this.phase = 'cashed_out';
    this.activeBet = 0;
    return { ...res };
  }

  /**
   * Resets a finished ('lost' or 'cashed_out') state back to 'idle'.
   */
  public resetToIdle(): void {
    if (this.isRoundActive()) return;
    this.phase = 'idle';
    this.goals = 0;
    this.activeBet = 0;
    this.pendingShot = null;
  }
}
