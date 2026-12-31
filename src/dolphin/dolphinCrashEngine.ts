/**
 * Decoupled real-time Crash engine for "Dolphin Dive / Glacial Crash".
 *
 * Pure TypeScript (no DOM or Three.js dependencies):
 * - Continuous exponential multiplier curve driven by clamped deltaTime
 * - Fair crash-point distribution with configurable house edge (default 4%)
 * - Optional Auto Cash-Out and manual instant Cash-Out while the dolphin swims
 * - Round continues visually after Cash-Out until the actual crash point so the
 *   player can see how far the dolphin would have gone
 * - Color-tiered recent crash history strip
 */

export type DolphinCrashPhase = 'betting' | 'running' | 'crashed';

export type CrashHistoryTier = 'low' | 'mid' | 'high' | 'mega';

export interface DolphinCrashHistoryEntry {
  crashPoint: number;
  tier: CrashHistoryTier;
  cashedOutAt?: number;
}

export interface DolphinCrashState {
  phase: DolphinCrashPhase;
  bet: number;
  activeBet: number;
  hasActiveBet: boolean;
  cashedOut: boolean;
  cashOutMultiplier: number | null;
  cashOutPayout: number;
  multiplier: number;
  rawMultiplier: number;
  elapsedRunTime: number;
  countdownRemaining: number;
  crashFreezeRemaining: number;
  /** Revealed only after crash (null while running to avoid leaks to UI) */
  revealedCrashPoint: number | null;
  autoCashOutEnabled: boolean;
  autoCashOutTarget: number;
  history: DolphinCrashHistoryEntry[];
  roundNumber: number;
}

export interface DolphinCashOutResult {
  multiplier: number;
  payout: number;
  bet: number;
  profit: number;
  isAuto: boolean;
}

export interface DolphinTickResult {
  state: DolphinCrashState;
  roundStarted: boolean;
  autoCashOut: DolphinCashOutResult | null;
  crashed: {
    crashPoint: number;
    lostBet: number;
    hadCashedOut: boolean;
    wasSpectating: boolean;
  } | null;
  returnedToBetting: boolean;
}

export interface DolphinCrashOptions {
  houseEdge?: number;
  growthRate?: number;
  bettingDuration?: number;
  crashFreezeDuration?: number;
  maxMultiplier?: number;
  maxDeltaTime?: number;
  rng?: () => number;
}

export const DOLPHIN_MIN_BET = 10;
export const DOLPHIN_MAX_BET = 5000;
export const DOLPHIN_QUICK_BETS = [10, 25, 50, 100, 250] as const;
export const DOLPHIN_MIN_AUTO_CASHOUT = 1.05;
export const DOLPHIN_MAX_AUTO_CASHOUT = 100;
export const DOLPHIN_DEFAULT_GROWTH_RATE = 0.09;
export const DOLPHIN_DEFAULT_BETTING_DURATION = 5.0;
export const DOLPHIN_DEFAULT_CRASH_FREEZE = 2.6;
export const DOLPHIN_DEFAULT_MAX_DELTA = 0.1;

const INITIAL_HISTORY_POINTS = [1.42, 3.18, 1.08, 6.75, 2.04, 1.65];

export function classifyCrashTier(multiplier: number): CrashHistoryTier {
  if (multiplier >= 10) return 'mega';
  if (multiplier >= 3) return 'high';
  if (multiplier >= 1.5) return 'mid';
  return 'low';
}

export function floorToCents(value: number): number {
  return Math.floor(value * 100 + 1e-9) / 100;
}

export class DolphinCrashEngine {
  private readonly houseEdge: number;
  private readonly growthRate: number;
  private readonly bettingDuration: number;
  private readonly crashFreezeDuration: number;
  private readonly maxMultiplier: number;
  private readonly maxDeltaTime: number;
  private readonly rng: () => number;

  private phase: DolphinCrashPhase = 'betting';
  private bet = 50;
  private activeBet = 0;
  private cashedOut = false;
  private cashOutMultiplier: number | null = null;
  private cashOutPayout = 0;

  private rawMultiplier = 1.0;
  private multiplier = 1.0;
  private elapsedRunTime = 0;
  private countdownRemaining: number;
  private crashFreezeRemaining = 0;
  private currentCrashPoint = 1.0;
  private forcedNextCrashPoint: number | null = null;

  private autoCashOutEnabled = false;
  private autoCashOutTarget = 2.0;
  private roundNumber = 0;
  private history: DolphinCrashHistoryEntry[];

  constructor(options: DolphinCrashOptions = {}) {
    this.houseEdge = options.houseEdge ?? 0.04;
    this.growthRate = options.growthRate ?? DOLPHIN_DEFAULT_GROWTH_RATE;
    this.bettingDuration = options.bettingDuration ?? DOLPHIN_DEFAULT_BETTING_DURATION;
    this.crashFreezeDuration = options.crashFreezeDuration ?? DOLPHIN_DEFAULT_CRASH_FREEZE;
    this.maxMultiplier = options.maxMultiplier ?? 100;
    this.maxDeltaTime = options.maxDeltaTime ?? DOLPHIN_DEFAULT_MAX_DELTA;
    this.rng = options.rng ?? Math.random;

    this.countdownRemaining = this.bettingDuration;
    this.history = INITIAL_HISTORY_POINTS.map((p) => ({
      crashPoint: p,
      tier: classifyCrashTier(p),
    }));
  }

  public getState(): DolphinCrashState {
    return {
      phase: this.phase,
      bet: this.bet,
      activeBet: this.activeBet,
      hasActiveBet: this.activeBet > 0,
      cashedOut: this.cashedOut,
      cashOutMultiplier: this.cashOutMultiplier,
      cashOutPayout: this.cashOutPayout,
      multiplier: this.multiplier,
      rawMultiplier: this.rawMultiplier,
      elapsedRunTime: this.elapsedRunTime,
      countdownRemaining: this.countdownRemaining,
      crashFreezeRemaining: this.crashFreezeRemaining,
      revealedCrashPoint: this.phase === 'crashed' ? this.currentCrashPoint : null,
      autoCashOutEnabled: this.autoCashOutEnabled,
      autoCashOutTarget: this.autoCashOutTarget,
      history: this.history.map((h) => ({ ...h })),
      roundNumber: this.roundNumber,
    };
  }

  public getPhase(): DolphinCrashPhase {
    return this.phase;
  }

  public hasUnresolvedBet(): boolean {
    return this.phase === 'running' && this.activeBet > 0 && !this.cashedOut;
  }

  public canCashOut(): boolean {
    return this.phase === 'running' && this.activeBet > 0 && !this.cashedOut;
  }

  public canPlaceBet(): boolean {
    return this.phase === 'betting' && this.activeBet === 0;
  }

  /** Exposed for deterministic tests */
  public setForcedNextCrashPoint(point: number | null): void {
    this.forcedNextCrashPoint = point;
  }

  public setBet(amount: number, maxAvailable?: number): number {
    const clean = Math.floor(Number.isFinite(amount) ? amount : DOLPHIN_MIN_BET);
    const upper =
      typeof maxAvailable === 'number' && maxAvailable >= DOLPHIN_MIN_BET
        ? Math.min(DOLPHIN_MAX_BET, Math.floor(maxAvailable))
        : DOLPHIN_MAX_BET;
    this.bet = Math.max(DOLPHIN_MIN_BET, Math.min(upper, clean));
    return this.bet;
  }

  public adjustBet(delta: number, maxAvailable?: number): number {
    return this.setBet(this.bet + delta, maxAvailable);
  }

  public setAutoCashOutEnabled(enabled: boolean): boolean {
    this.autoCashOutEnabled = enabled;
    return this.autoCashOutEnabled;
  }

  public setAutoCashOutTarget(target: number): number {
    const safe = Number.isFinite(target) ? target : 2.0;
    const clamped = Math.max(
      DOLPHIN_MIN_AUTO_CASHOUT,
      Math.min(DOLPHIN_MAX_AUTO_CASHOUT, safe)
    );
    this.autoCashOutTarget = Math.round(clamped * 100) / 100;
    return this.autoCashOutTarget;
  }

  /**
   * Computes a fair crash point with the configured house edge.
   * For any cash-out target M > 1, P(crashPoint >= M) = (1 - houseEdge) / M.
   */
  public generateCrashPoint(): number {
    if (this.forcedNextCrashPoint !== null) {
      const forced = this.forcedNextCrashPoint;
      this.forcedNextCrashPoint = null;
      return Math.max(1.0, Math.min(this.maxMultiplier, floorToCents(forced)));
    }

    const u = Math.max(0, Math.min(0.999999, this.rng()));
    // Small probability of an instant 1.00x crash matching the house edge
    if (u < this.houseEdge) {
      return 1.0;
    }

    const raw = (1 - this.houseEdge) / (1 - u);
    const clamped = Math.max(1.01, Math.min(this.maxMultiplier, raw));
    return floorToCents(clamped);
  }

  /** Continuous exponential multiplier for elapsed swimming seconds */
  public multiplierAtTime(elapsedSeconds: number): number {
    if (elapsedSeconds <= 0) return 1.0;
    return Math.exp(this.growthRate * elapsedSeconds);
  }

  /**
   * Places the current bet during the betting window (or immediately from a finished crash)
   * and starts the dolphin swim right away. Returns the deducted bet cost, or null if invalid.
   */
  public placeBetAndStart(
    availableChips: number,
    options: { immediate?: boolean } = { immediate: true }
  ): { cost: number; startedImmediately: boolean } | null {
    if (this.phase === 'running') return null;
    if (this.phase === 'crashed' && this.crashFreezeRemaining > 0.35) return null;
    if (this.activeBet > 0) return null;
    if (availableChips < this.bet || this.bet < DOLPHIN_MIN_BET) return null;

    this.activeBet = this.bet;
    this.cashedOut = false;
    this.cashOutMultiplier = null;
    this.cashOutPayout = 0;

    if (options.immediate !== false) {
      this.beginRun();
      return { cost: this.activeBet, startedImmediately: true };
    }

    this.phase = 'betting';
    return { cost: this.activeBet, startedImmediately: false };
  }

  /** Starts a round manually without waiting for the betting countdown */
  public launchNow(): boolean {
    if (this.phase !== 'betting') return false;
    this.beginRun();
    return true;
  }

  private beginRun(): void {
    this.phase = 'running';
    this.roundNumber += 1;
    this.elapsedRunTime = 0;
    this.rawMultiplier = 1.0;
    this.multiplier = 1.0;
    this.countdownRemaining = 0;
    this.crashFreezeRemaining = 0;
    this.currentCrashPoint = this.generateCrashPoint();
  }

  /**
   * Manual Cash-Out at the current multiplier while the dolphin is swimming.
   * The round continues running until the crash point so the player sees how high it goes.
   */
  public cashOut(): DolphinCashOutResult | null {
    if (!this.canCashOut()) return null;

    const lockedMult = this.multiplier;
    const payout = Math.floor(this.activeBet * lockedMult);
    const result: DolphinCashOutResult = {
      multiplier: lockedMult,
      payout,
      bet: this.activeBet,
      profit: payout - this.activeBet,
      isAuto: false,
    };

    this.cashedOut = true;
    this.cashOutMultiplier = lockedMult;
    this.cashOutPayout = payout;
    return result;
  }

  /**
   * Advances the real-time simulation by deltaTime (clamped to prevent tab-switch jumps).
   */
  public tick(deltaTime: number): DolphinTickResult {
    const dt = Number.isFinite(deltaTime)
      ? Math.max(0, Math.min(this.maxDeltaTime, deltaTime))
      : 0;

    let roundStarted = false;
    let autoCashOut: DolphinCashOutResult | null = null;
    let crashed: DolphinTickResult['crashed'] = null;
    let returnedToBetting = false;

    if (this.phase === 'betting') {
      this.countdownRemaining = Math.max(0, this.countdownRemaining - dt);
      if (this.countdownRemaining <= 0) {
        this.beginRun();
        roundStarted = true;
      }
    } else if (this.phase === 'running') {
      // Handle instant 1.00x crash immediately on first tick
      if (this.currentCrashPoint <= 1.0) {
        crashed = this.finalizeCrash();
      } else {
        this.elapsedRunTime += dt;
        const nextRaw = this.multiplierAtTime(this.elapsedRunTime);

        // Check Auto Cash-Out before crash if target <= crashPoint
        if (
          this.autoCashOutEnabled &&
          this.activeBet > 0 &&
          !this.cashedOut &&
          this.autoCashOutTarget <= this.currentCrashPoint &&
          nextRaw >= this.autoCashOutTarget
        ) {
          const lockedMult = this.autoCashOutTarget;
          const payout = Math.floor(this.activeBet * lockedMult);
          this.cashedOut = true;
          this.cashOutMultiplier = lockedMult;
          this.cashOutPayout = payout;
          autoCashOut = {
            multiplier: lockedMult,
            payout,
            bet: this.activeBet,
            profit: payout - this.activeBet,
            isAuto: true,
          };
        }

        if (nextRaw >= this.currentCrashPoint) {
          crashed = this.finalizeCrash();
        } else {
          this.rawMultiplier = nextRaw;
          this.multiplier = Math.max(1.0, floorToCents(nextRaw));
        }
      }
    } else if (this.phase === 'crashed') {
      this.crashFreezeRemaining = Math.max(0, this.crashFreezeRemaining - dt);
      if (this.crashFreezeRemaining <= 0) {
        this.resetToBetting();
        returnedToBetting = true;
      }
    }

    return {
      state: this.getState(),
      roundStarted,
      autoCashOut,
      crashed,
      returnedToBetting,
    };
  }

  private finalizeCrash(): NonNullable<DolphinTickResult['crashed']> {
    this.phase = 'crashed';
    this.rawMultiplier = this.currentCrashPoint;
    this.multiplier = this.currentCrashPoint;
    this.crashFreezeRemaining = this.crashFreezeDuration;

    const hadBet = this.activeBet > 0;
    const hadCashedOut = this.cashedOut;
    const lostBet = hadBet && !hadCashedOut ? this.activeBet : 0;

    this.history.unshift({
      crashPoint: this.currentCrashPoint,
      tier: classifyCrashTier(this.currentCrashPoint),
      cashedOutAt: hadCashedOut && this.cashOutMultiplier ? this.cashOutMultiplier : undefined,
    });
    if (this.history.length > 14) {
      this.history.length = 14;
    }

    return {
      crashPoint: this.currentCrashPoint,
      lostBet,
      hadCashedOut,
      wasSpectating: !hadBet,
    };
  }

  private resetToBetting(): void {
    this.phase = 'betting';
    this.activeBet = 0;
    this.cashedOut = false;
    this.cashOutMultiplier = null;
    this.cashOutPayout = 0;
    this.rawMultiplier = 1.0;
    this.multiplier = 1.0;
    this.elapsedRunTime = 0;
    this.countdownRemaining = this.bettingDuration;
    this.crashFreezeRemaining = 0;
  }
}
