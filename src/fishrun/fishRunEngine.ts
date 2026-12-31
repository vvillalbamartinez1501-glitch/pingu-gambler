/**
 * Decoupled step-multiplier ("cash-out") game engine for Glacial Fish Run.
 * Pure TypeScript with zero DOM or Three.js dependencies so it is 100% unit-testable.
 */

export type FishRunRisk = 'calm' | 'normal' | 'voracious';

export type FishRunPhase = 'idle' | 'active' | 'cashed_out' | 'eaten';

export type PredatorSpecies = 'puffer' | 'shark' | 'orca';

export interface FishRunDifficultyConfig {
  id: FishRunRisk;
  label: string;
  description: string;
  trapProbability: number;
  multipliers: readonly number[];
}

export const FISH_RUN_TOTAL_STEPS = 10;

export const FISH_RUN_BET_STEPS = [5, 10, 25, 50, 100, 250, 500] as const;

export const FISH_RUN_DIFFICULTIES: Record<FishRunRisk, FishRunDifficultyConfig> = {
  calm: {
    id: 'calm',
    label: 'Tranquilo',
    description: 'Aguas calmas con menor riesgo de depredador y subida estable',
    trapProbability: 0.14,
    multipliers: [1.12, 1.28, 1.48, 1.72, 2.0, 2.35, 2.78, 3.3, 3.95, 4.75],
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    description: 'Tensión clásica: multiplicadores jugosos con acecho constante',
    trapProbability: 0.22,
    multipliers: [1.22, 1.54, 1.96, 2.5, 3.2, 4.1, 5.3, 6.9, 9.0, 12.0],
  },
  voracious: {
    id: 'voracious',
    label: 'Voraz',
    description: 'Aguas infestadas: saltos explosivos de hasta ×75 si sobrevives',
    trapProbability: 0.34,
    multipliers: [1.45, 2.15, 3.25, 4.95, 7.6, 11.8, 18.5, 29.0, 46.0, 75.0],
  },
};

export interface FishRunRecentResult {
  id: number;
  outcome: 'cashed_out' | 'eaten';
  step: number;
  multiplier: number;
  payout: number;
  bet: number;
  risk: FishRunRisk;
}

export interface FishRunStepOutcome {
  outcome: 'safe' | 'max_win' | 'eaten';
  step: number;
  multiplier: number;
  payout: number;
  predator?: PredatorSpecies;
}

export interface FishRunCashOutResult {
  step: number;
  multiplier: number;
  payout: number;
}

export interface FishRunState {
  phase: FishRunPhase;
  risk: FishRunRisk;
  bet: number;
  currentStep: number;
  totalSteps: number;
  currentMultiplier: number;
  nextMultiplier: number | null;
  potentialPayout: number;
  trapChancePct: number;
  canCashOut: boolean;
  lastPayout: number;
  lastPredator: PredatorSpecies | null;
  recentResults: FishRunRecentResult[];
}

export class FishRunEngine {
  private phase: FishRunPhase = 'idle';
  private risk: FishRunRisk = 'normal';
  private betIndex = 2; // 25 default
  private currentStep = 0;
  private currentMultiplier = 1;
  private lastPayout = 0;
  private lastPredator: PredatorSpecies | null = null;
  private nextResultId = 1;
  private recentResults: FishRunRecentResult[] = [];

  public getBet(): number {
    return FISH_RUN_BET_STEPS[this.betIndex];
  }

  public setBet(amount: number): boolean {
    if (this.phase === 'active') return false;
    const idx = FISH_RUN_BET_STEPS.indexOf(amount as (typeof FISH_RUN_BET_STEPS)[number]);
    if (idx === -1) return false;
    this.betIndex = idx;
    return true;
  }

  public increaseBet(): number {
    if (this.phase === 'active') return this.getBet();
    this.betIndex = Math.min(FISH_RUN_BET_STEPS.length - 1, this.betIndex + 1);
    return this.getBet();
  }

  public decreaseBet(): number {
    if (this.phase === 'active') return this.getBet();
    this.betIndex = Math.max(0, this.betIndex - 1);
    return this.getBet();
  }

  public getRisk(): FishRunRisk {
    return this.risk;
  }

  public setRisk(risk: FishRunRisk): boolean {
    if (this.phase === 'active') return false;
    if (!FISH_RUN_DIFFICULTIES[risk]) return false;
    this.risk = risk;
    return true;
  }

  public getMultipliers(risk: FishRunRisk = this.risk): readonly number[] {
    return FISH_RUN_DIFFICULTIES[risk].multipliers;
  }

  public getTrapProbability(risk: FishRunRisk = this.risk): number {
    return FISH_RUN_DIFFICULTIES[risk].trapProbability;
  }

  public getTotalSteps(): number {
    return FISH_RUN_TOTAL_STEPS;
  }

  public isRoundActive(): boolean {
    return this.phase === 'active';
  }

  public canCashOut(): boolean {
    return this.phase === 'active' && this.currentStep >= 1;
  }

  public getState(): FishRunState {
    const cfg = FISH_RUN_DIFFICULTIES[this.risk];
    const bet = this.getBet();
    const nextMult =
      this.currentStep < FISH_RUN_TOTAL_STEPS ? cfg.multipliers[this.currentStep] : null;
    const potentialPayout =
      this.phase === 'active' && this.currentStep >= 1
        ? Math.round(bet * this.currentMultiplier)
        : 0;

    return {
      phase: this.phase,
      risk: this.risk,
      bet,
      currentStep: this.currentStep,
      totalSteps: FISH_RUN_TOTAL_STEPS,
      currentMultiplier: this.currentMultiplier,
      nextMultiplier: nextMult,
      potentialPayout,
      trapChancePct: Math.round(cfg.trapProbability * 100),
      canCashOut: this.canCashOut(),
      lastPayout: this.lastPayout,
      lastPredator: this.lastPredator,
      recentResults: this.recentResults.slice(),
    };
  }

  /** Starts a new round if the player has enough chips and no round is currently active. */
  public startRound(availableChips: number): { cost: number; bet: number } | null {
    if (this.phase === 'active') return null;
    const bet = this.getBet();
    if (availableChips < bet) return null;

    this.phase = 'active';
    this.currentStep = 0;
    this.currentMultiplier = 1;
    this.lastPayout = 0;
    this.lastPredator = null;

    return { cost: bet, bet };
  }

  private pickPredator(failedStep: number): PredatorSpecies {
    if (this.risk === 'voracious' || failedStep >= 7) return 'orca';
    if (this.risk === 'normal' || failedStep >= 4) return 'shark';
    return 'puffer';
  }

  /**
   * Advances the player's fish one lane forward.
   * @param forcedRoll Optional deterministic value in [0, 1) for unit testing.
   */
  public advanceStep(forcedRoll?: number): FishRunStepOutcome | null {
    if (this.phase !== 'active') return null;

    const cfg = FISH_RUN_DIFFICULTIES[this.risk];
    const roll = forcedRoll !== undefined ? forcedRoll : Math.random();
    const targetStep = this.currentStep + 1;
    const bet = this.getBet();

    if (roll < cfg.trapProbability) {
      const predator = this.pickPredator(targetStep);
      this.currentStep = targetStep;
      this.currentMultiplier = 0;
      this.phase = 'eaten';
      this.lastPayout = 0;
      this.lastPredator = predator;
      this.recordResult('eaten', targetStep, 0, 0, bet);
      return {
        outcome: 'eaten',
        step: targetStep,
        multiplier: 0,
        payout: 0,
        predator,
      };
    }

    this.currentStep = targetStep;
    this.currentMultiplier = cfg.multipliers[targetStep - 1];
    const payout = Math.round(bet * this.currentMultiplier);

    if (this.currentStep >= FISH_RUN_TOTAL_STEPS) {
      this.phase = 'cashed_out';
      this.lastPayout = payout;
      this.recordResult('cashed_out', this.currentStep, this.currentMultiplier, payout, bet);
      return {
        outcome: 'max_win',
        step: this.currentStep,
        multiplier: this.currentMultiplier,
        payout,
      };
    }

    return {
      outcome: 'safe',
      step: this.currentStep,
      multiplier: this.currentMultiplier,
      payout,
    };
  }

  /** Cashes out the current accumulated multiplier after at least 1 safe step. */
  public cashOut(): FishRunCashOutResult | null {
    if (!this.canCashOut()) return null;

    const bet = this.getBet();
    const payout = Math.round(bet * this.currentMultiplier);
    const step = this.currentStep;
    const multiplier = this.currentMultiplier;

    this.phase = 'cashed_out';
    this.lastPayout = payout;
    this.recordResult('cashed_out', step, multiplier, payout, bet);

    return { step, multiplier, payout };
  }

  public resetToIdle(): void {
    if (this.phase === 'active') return;
    this.phase = 'idle';
    this.currentStep = 0;
    this.currentMultiplier = 1;
    this.lastPredator = null;
  }

  private recordResult(
    outcome: 'cashed_out' | 'eaten',
    step: number,
    multiplier: number,
    payout: number,
    bet: number
  ): void {
    this.recentResults.unshift({
      id: this.nextResultId++,
      outcome,
      step,
      multiplier,
      payout,
      bet,
      risk: this.risk,
    });
    if (this.recentResults.length > 10) {
      this.recentResults.length = 10;
    }
  }
}
