export type PrecisionMode = 'golf' | 'darts';
export type ShotsPerRound = 1 | 3;

export type RingTierId = 'bullseye' | 'gold' | 'diamond' | 'frost' | 'outer' | 'miss';

export interface PrecisionRingSpec {
  id: RingTierId;
  label: string;
  golfLabel: string;
  dartsLabel: string;
  maxDistance: number;
  multiplier: number;
  colorHex: number;
  accentCss: string;
}

export interface ArcticWind {
  /** Horizontal wind force in normalized target units (-0.14 .. +0.14) */
  x: number;
  /** Vertical / depth wind force in normalized target units (-0.10 .. +0.10) */
  y: number;
  /** Display speed in m/s (0.0 .. 3.2) */
  speedMs: number;
  /** Human-readable directional arrow & speed */
  label: string;
}

export interface ShotInput {
  /** Horizontal aim offset in [-1, 1] where 0 is dead center */
  aimX: number;
  /** Optional vertical aim offset in [-1, 1] (used in darts; defaults to 0) */
  aimY?: number;
  /** Charge power / timing in [0, 1] where idealPower (default 0.5) hits exact center depth */
  power: number;
  /** Target sweet-spot power in [0, 1], default 0.5 */
  idealPower?: number;
}

export interface ShotResult {
  id: number;
  shotNumber: number;
  shotsInRound: ShotsPerRound;
  mode: PrecisionMode;
  /** Normalized landing offset X relative to center (0 = exact center, 1 = outer ring radius) */
  landingX: number;
  /** Normalized landing offset Y relative to center (Golf: depth past/short of hole; Darts: vertical) */
  landingY: number;
  /** Euclidean normalized distance d from center/hole */
  normalizedDistance: number;
  /** Physical distance in centimeters (for UI display, e.g. "2.4 cm") */
  distanceCm: number;
  ring: PrecisionRingSpec;
  multiplier: number;
  bet: number;
  payout: number;
  netProfit: number;
  windApplied: { x: number; y: number };
}

export interface PrecisionState {
  mode: PrecisionMode;
  bet: number;
  shotsPerRound: ShotsPerRound;
  windEnabled: boolean;
  currentWind: ArcticWind;
  roundActive: boolean;
  shotsTaken: number;
  shotsRemaining: number;
  roundTotalBet: number;
  roundTotalPayout: number;
  roundShots: ShotResult[];
  lastShot: ShotResult | null;
  history: ShotResult[];
}

export const PRECISION_MIN_BET = 10;
export const PRECISION_MAX_BET = 5000;
export const PRECISION_DEFAULT_BET = 25;

/** Physical radius of the outermost scoring ring in centimeters */
export const TARGET_RADIUS_CM = 45;

/**
 * Concentric multiplier rings ordered from exact center (Bull's-eye / Hole-in-One)
 * outward to miss (0x).
 */
export const PRECISION_RINGS: readonly PrecisionRingSpec[] = [
  {
    id: 'bullseye',
    label: 'Centro Exacto',
    golfLabel: '¡Hoyo en Uno!',
    dartsLabel: "¡Bull's-eye!",
    maxDistance: 0.11,
    multiplier: 15,
    colorHex: 0xf5b841,
    accentCss: '#f5b841',
  },
  {
    id: 'gold',
    label: 'Anillo Oro',
    golfLabel: 'Borde de Copa',
    dartsLabel: 'Doble Bull',
    maxDistance: 0.25,
    multiplier: 5,
    colorHex: 0xf97316,
    accentCss: '#fb923c',
  },
  {
    id: 'diamond',
    label: 'Anillo Diamante',
    golfLabel: 'Zona Birdie',
    dartsLabel: 'Anillo Triple',
    maxDistance: 0.45,
    multiplier: 2.5,
    colorHex: 0x38bdf8,
    accentCss: '#38bdf8',
  },
  {
    id: 'frost',
    label: 'Anillo Escarcha',
    golfLabel: 'Zona Par',
    dartsLabel: 'Anillo Interior',
    maxDistance: 0.69,
    multiplier: 1.2,
    colorHex: 0x2dd4bf,
    accentCss: '#2dd4bf',
  },
  {
    id: 'outer',
    label: 'Anillo Exterior',
    golfLabel: 'Tapete Exterior',
    dartsLabel: 'Anillo Exterior',
    maxDistance: 0.94,
    multiplier: 0.5,
    colorHex: 0x64748b,
    accentCss: '#94a3b8',
  },
  {
    id: 'miss',
    label: 'Fuera de rango',
    golfLabel: 'Fuera de rango',
    dartsLabel: 'Fuera de diana',
    maxDistance: Infinity,
    multiplier: 0,
    colorHex: 0xef4444,
    accentCss: '#f87171',
  },
];

export const ZERO_WIND: ArcticWind = {
  x: 0,
  y: 0,
  speedMs: 0,
  label: 'Calma (0.0 m/s)',
};

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeNormalizedDistance(x: number, y: number): number {
  return Math.hypot(x, y);
}

export function evaluatePrecisionRing(normalizedDistance: number): PrecisionRingSpec {
  const d = Math.max(0, normalizedDistance);
  for (const ring of PRECISION_RINGS) {
    if (d <= ring.maxDistance) {
      return ring;
    }
  }
  return PRECISION_RINGS[PRECISION_RINGS.length - 1];
}

export function formatDistanceCm(normalizedDistance: number, mode: PrecisionMode): string {
  const cm = Math.max(0, Math.round(normalizedDistance * TARGET_RADIUS_CM * 10) / 10);
  if (normalizedDistance <= PRECISION_RINGS[0].maxDistance) {
    return mode === 'golf'
      ? `${cm.toFixed(1)} cm · ¡En el hoyo!`
      : `${cm.toFixed(1)} cm · ¡Bull's-eye!`;
  }
  return mode === 'golf'
    ? `${cm.toFixed(1)} cm del hoyo`
    : `${cm.toFixed(1)} cm del centro`;
}

export function generateArcticWind(rng: () => number = Math.random): ArcticWind {
  const angle = rng() * Math.PI * 2;
  // Subtle breeze: keeps player skill primary while adding polar atmosphere
  const strength = 0.025 + rng() * 0.095;
  const x = Math.round(Math.cos(angle) * strength * 1000) / 1000;
  const y = Math.round(Math.sin(angle) * strength * 0.65 * 1000) / 1000;
  const speedMs = Math.round(Math.hypot(x, y) * 24 * 10) / 10;

  let arrow = '→';
  if (Math.abs(x) < 0.02 && Math.abs(y) < 0.02) {
    arrow = '·';
  } else if (Math.abs(x) >= Math.abs(y) * 1.4) {
    arrow = x >= 0 ? '→' : '←';
  } else if (Math.abs(y) >= Math.abs(x) * 1.4) {
    arrow = y >= 0 ? '↑' : '↓';
  } else if (x >= 0 && y >= 0) {
    arrow = '↗';
  } else if (x >= 0 && y < 0) {
    arrow = '↘';
  } else if (x < 0 && y >= 0) {
    arrow = '↖';
  } else {
    arrow = '↙';
  }

  return {
    x,
    y,
    speedMs,
    label: `${speedMs.toFixed(1)} m/s ${arrow}`,
  };
}

export class PrecisionTargetEngine {
  private readonly rng: () => number;
  private mode: PrecisionMode = 'golf';
  private bet = PRECISION_DEFAULT_BET;
  private shotsPerRound: ShotsPerRound = 1;
  private windEnabled = true;
  private currentWind: ArcticWind;

  private roundActive = false;
  private shotsTaken = 0;
  private roundTotalBet = 0;
  private roundTotalPayout = 0;
  private roundShots: ShotResult[] = [];
  private lastShot: ShotResult | null = null;
  private history: ShotResult[] = [];
  private nextShotId = 1;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
    this.currentWind = generateArcticWind(this.rng);
  }

  public getState(): PrecisionState {
    return {
      mode: this.mode,
      bet: this.bet,
      shotsPerRound: this.shotsPerRound,
      windEnabled: this.windEnabled,
      currentWind: this.windEnabled ? { ...this.currentWind } : { ...ZERO_WIND },
      roundActive: this.roundActive,
      shotsTaken: this.shotsTaken,
      shotsRemaining: this.roundActive ? Math.max(0, this.shotsPerRound - this.shotsTaken) : 0,
      roundTotalBet: this.roundTotalBet,
      roundTotalPayout: this.roundTotalPayout,
      roundShots: [...this.roundShots],
      lastShot: this.lastShot,
      history: [...this.history],
    };
  }

  public isRoundActive(): boolean {
    return this.roundActive;
  }

  public getMode(): PrecisionMode {
    return this.mode;
  }

  public setMode(mode: PrecisionMode): boolean {
    if (this.roundActive) return false;
    this.mode = mode;
    return true;
  }

  public getShotsPerRound(): ShotsPerRound {
    return this.shotsPerRound;
  }

  public setShotsPerRound(shots: ShotsPerRound): boolean {
    if (this.roundActive) return false;
    this.shotsPerRound = shots;
    return true;
  }

  public isWindEnabled(): boolean {
    return this.windEnabled;
  }

  public setWindEnabled(enabled: boolean): boolean {
    if (this.roundActive) return false;
    this.windEnabled = enabled;
    if (enabled) {
      this.currentWind = generateArcticWind(this.rng);
    }
    return true;
  }

  public getBet(): number {
    return this.bet;
  }

  public getRoundCost(): number {
    return this.bet * this.shotsPerRound;
  }

  public setBet(amount: number, maxAvailableChips?: number): void {
    if (this.roundActive) return;
    let clamped = Math.floor(clamp(amount, PRECISION_MIN_BET, PRECISION_MAX_BET));
    if (typeof maxAvailableChips === 'number' && maxAvailableChips >= PRECISION_MIN_BET) {
      const maxPerShot = Math.max(
        PRECISION_MIN_BET,
        Math.floor(maxAvailableChips / this.shotsPerRound)
      );
      clamped = Math.min(clamped, maxPerShot);
    }
    this.bet = Math.max(PRECISION_MIN_BET, clamped);
  }

  public setMinBet(): void {
    this.setBet(PRECISION_MIN_BET);
  }

  public halveBet(availableChips?: number): void {
    this.setBet(Math.floor(this.bet / 2), availableChips);
  }

  public doubleBet(availableChips?: number): void {
    this.setBet(this.bet * 2, availableChips);
  }

  public setMaxBet(availableChips: number): void {
    if (this.roundActive) return;
    const maxPerShot = Math.floor(availableChips / this.shotsPerRound);
    this.setBet(Math.min(PRECISION_MAX_BET, Math.max(PRECISION_MIN_BET, maxPerShot)));
  }

  /**
   * Starts a 1-shot or 3-shot precision round if the player has enough chips.
   * Returns the upfront cost to deduct from the shared bankroll, or null if insufficient chips.
   */
  public startRound(availableChips: number): {
    totalCost: number;
    betPerShot: number;
    shotsPerRound: ShotsPerRound;
    wind: ArcticWind;
  } | null {
    if (this.roundActive) return null;
    const totalCost = this.bet * this.shotsPerRound;
    if (availableChips < totalCost) return null;

    this.roundActive = true;
    this.shotsTaken = 0;
    this.roundTotalBet = totalCost;
    this.roundTotalPayout = 0;
    this.roundShots = [];

    const activeWind = this.windEnabled ? { ...this.currentWind } : { ...ZERO_WIND };
    return {
      totalCost,
      betPerShot: this.bet,
      shotsPerRound: this.shotsPerRound,
      wind: activeWind,
    };
  }

  /**
   * Evaluates one shot within the active round, applying aim, power error,
   * optional arctic wind, and light natural dispersion.
   */
  public resolveShot(input: ShotInput): ShotResult | null {
    if (!this.roundActive) return null;

    const aimX = clamp(input.aimX, -1, 1);
    const aimY = clamp(input.aimY ?? 0, -1, 1);
    const power = clamp(input.power, 0, 1);
    const idealPower = clamp(input.idealPower ?? 0.5, 0.15, 0.85);

    // Power deviation maps [-0.5, +0.5] into [-1.08, +1.08] depth/vertical error
    const powerDelta = (power - idealPower) * 2.15;

    // Slight natural dispersion so identical inputs still feel organic
    const spreadRadius = this.mode === 'golf' ? 0.032 : 0.04;
    const dispAngle = this.rng() * Math.PI * 2;
    const dispMag = this.rng() * spreadRadius;
    const dispX = Math.cos(dispAngle) * dispMag;
    const dispY = Math.sin(dispAngle) * dispMag;

    const windX = this.windEnabled ? this.currentWind.x : 0;
    const windY = this.windEnabled ? this.currentWind.y : 0;

    let landingX: number;
    let landingY: number;

    if (this.mode === 'golf') {
      // Putting: aimX steers lateral line, power controls distance along the green
      landingX = clamp(aimX * 0.92 + windX + dispX, -1.25, 1.25);
      landingY = clamp(powerDelta + windY + dispY, -1.25, 1.25);
    } else {
      // Darts: aimX steers horizontal, power + aimY steer vertical elevation on the board
      landingX = clamp(aimX * 0.94 + windX + dispX, -1.25, 1.25);
      landingY = clamp(aimY * 0.45 + powerDelta + windY + dispY, -1.25, 1.25);
    }

    const d = computeNormalizedDistance(landingX, landingY);
    const ring = evaluatePrecisionRing(d);
    const payout = Math.floor(this.bet * ring.multiplier);
    const distanceCm = Math.round(d * TARGET_RADIUS_CM * 10) / 10;

    this.shotsTaken += 1;
    this.roundTotalPayout += payout;

    const result: ShotResult = {
      id: this.nextShotId++,
      shotNumber: this.shotsTaken,
      shotsInRound: this.shotsPerRound,
      mode: this.mode,
      landingX,
      landingY,
      normalizedDistance: d,
      distanceCm,
      ring,
      multiplier: ring.multiplier,
      bet: this.bet,
      payout,
      netProfit: payout - this.bet,
      windApplied: { x: windX, y: windY },
    };

    this.roundShots.push(result);
    this.lastShot = result;
    this.history = [result, ...this.history].slice(0, 12);

    if (this.shotsTaken >= this.shotsPerRound) {
      this.roundActive = false;
      if (this.windEnabled) {
        this.currentWind = generateArcticWind(this.rng);
      }
    }

    return result;
  }
}
