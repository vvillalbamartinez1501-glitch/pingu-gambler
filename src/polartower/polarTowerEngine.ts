export const POLAR_TOWER_COLUMNS = 4;
export const POLAR_TOWER_DEFAULT_FLOORS = 9;
export const POLAR_TOWER_MIN_BET = 10;
export const POLAR_TOWER_MAX_BET = 10_000;
export const POLAR_TOWER_DEFAULT_HOUSE_EDGE = 0.015; // 1.5% house edge

export type PolarTowerDifficulty = 'calm' | 'normal' | 'extreme';

export interface PolarTowerDifficultyConfig {
  id: PolarTowerDifficulty;
  label: string;
  shortLabel: string;
  safePerFloor: number;
  trapsPerFloor: number;
  description: string;
}

export const POLAR_TOWER_DIFFICULTIES: Record<
  PolarTowerDifficulty,
  PolarTowerDifficultyConfig
> = {
  calm: {
    id: 'calm',
    label: 'Tranquilo',
    shortLabel: '3 seguras · 1 trampa',
    safePerFloor: 3,
    trapsPerFloor: 1,
    description: '3 losas seguras y 1 trampa por piso · Multiplicadores suaves',
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    shortLabel: '2 seguras · 2 trampas',
    safePerFloor: 2,
    trapsPerFloor: 2,
    description: '2 losas seguras y 2 trampas por piso · Riesgo y premio equilibrados',
  },
  extreme: {
    id: 'extreme',
    label: 'Extremo',
    shortLabel: '1 segura · 3 trampas',
    safePerFloor: 1,
    trapsPerFloor: 3,
    description: '1 losa segura y 3 trampas por piso · Multiplicadores extremos',
  },
};

export type PolarTowerPhase = 'idle' | 'playing' | 'cashed_out' | 'summit' | 'lost';

export type PolarTowerTileState =
  | 'locked'
  | 'active'
  | 'safe_picked'
  | 'safe_unopened'
  | 'trap_triggered'
  | 'trap_revealed';

export interface PolarTowerTile {
  floor: number;
  col: number;
  isTrap: boolean;
  state: PolarTowerTileState;
}

export interface PolarTowerSelectResult {
  outcome: 'safe' | 'trap';
  floor: number;
  col: number;
  climbedFloors: number;
  multiplier: number;
  nextMultiplier: number | null;
  potentialPayout: number;
  payout: number;
  reachedSummit: boolean;
}

export interface PolarTowerCashOutResult {
  payout: number;
  bet: number;
  profit: number;
  multiplier: number;
  climbedFloors: number;
}

export interface PolarTowerHistoryEntry {
  bet: number;
  difficulty: PolarTowerDifficulty;
  climbedFloors: number;
  multiplier: number;
  payout: number;
  outcome: 'cashed_out' | 'summit' | 'lost';
}

export interface PolarTowerEngineState {
  floors: number;
  columns: number;
  phase: PolarTowerPhase;
  difficulty: PolarTowerDifficulty;
  bet: number;
  houseEdge: number;
  /** Number of floors already cleared (0..floors). Also equals the active floor index while playing. */
  currentFloor: number;
  /** Column chosen on the most recently cleared floor (null if at ground level). */
  climberCol: number | null;
  currentMultiplier: number;
  nextMultiplier: number | null;
  potentialPayout: number;
  lastPayout: number;
  triggeredTile: { floor: number; col: number } | null;
  multiplierTable: number[];
  /** Grid indexed by [floor][col], floor 0 is bottom (Piso 1), floor N-1 is summit. */
  grid: PolarTowerTile[][];
}

/**
 * Calculates the cumulative multiplier for reaching `floorNumber` (1-indexed)
 * on a 4-column tower with `safePerFloor` safe tiles per row and `houseEdge`.
 */
export function calculatePolarTowerMultiplier(
  floorNumber: number,
  safePerFloor: number,
  houseEdge = POLAR_TOWER_DEFAULT_HOUSE_EDGE,
  columns = POLAR_TOWER_COLUMNS
): number {
  if (floorNumber <= 0) return 1;
  if (safePerFloor <= 0 || safePerFloor >= columns) return 0;

  const fairMult = Math.pow(columns / safePerFloor, floorNumber);
  const clampedEdge = Math.max(0, Math.min(0.2, houseEdge));
  const edged = fairMult * (1 - clampedEdge);
  const rounded = Math.floor(edged * 100) / 100;
  return Math.max(1.01, Number(rounded.toFixed(2)));
}

/**
 * Generates the full multiplier ladder (length = floors) for a difficulty.
 */
export function buildPolarTowerMultiplierTable(
  floors: number,
  difficulty: PolarTowerDifficulty,
  houseEdge = POLAR_TOWER_DEFAULT_HOUSE_EDGE
): number[] {
  const cfg = POLAR_TOWER_DIFFICULTIES[difficulty];
  const table: number[] = [];
  for (let f = 1; f <= floors; f++) {
    table.push(calculatePolarTowerMultiplier(f, cfg.safePerFloor, houseEdge));
  }
  return table;
}

/**
 * Generates an unbiased set of trap column indices for a single floor using Fisher-Yates shuffle.
 */
export function generateFloorTraps(
  trapsPerFloor: number,
  columns = POLAR_TOWER_COLUMNS,
  rng: () => number = Math.random
): Set<number> {
  const clampedTraps = Math.max(1, Math.min(columns - 1, Math.floor(trapsPerFloor)));
  const pool: number[] = [];
  for (let c = 0; c < columns; c++) {
    pool.push(c);
  }
  for (let i = 0; i < clampedTraps; i++) {
    const j = i + Math.floor(rng() * (columns - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  const traps = new Set<number>();
  for (let i = 0; i < clampedTraps; i++) {
    traps.add(pool[i]);
  }
  return traps;
}

export class PolarTowerEngine {
  private readonly floors: number;
  private readonly columns = POLAR_TOWER_COLUMNS;
  private readonly houseEdge: number;
  private readonly rng: () => number;

  private phase: PolarTowerPhase = 'idle';
  private difficulty: PolarTowerDifficulty = 'normal';
  private bet = 50;
  private currentFloor = 0;
  private climberCol: number | null = null;
  private currentMultiplier = 1;
  private lastPayout = 0;
  private triggeredTile: { floor: number; col: number } | null = null;
  private grid: PolarTowerTile[][] = [];
  private history: PolarTowerHistoryEntry[] = [];

  constructor(options?: {
    floors?: number;
    houseEdge?: number;
    difficulty?: PolarTowerDifficulty;
    rng?: () => number;
  }) {
    this.floors = Math.max(
      4,
      Math.min(12, Math.floor(options?.floors ?? POLAR_TOWER_DEFAULT_FLOORS))
    );
    this.houseEdge = options?.houseEdge ?? POLAR_TOWER_DEFAULT_HOUSE_EDGE;
    this.difficulty = options?.difficulty ?? 'normal';
    this.rng = options?.rng ?? Math.random;
    this.grid = this.createBlankGrid();
  }

  private createBlankGrid(): PolarTowerTile[][] {
    const rows: PolarTowerTile[][] = [];
    for (let f = 0; f < this.floors; f++) {
      const row: PolarTowerTile[] = [];
      for (let c = 0; c < this.columns; c++) {
        row.push({
          floor: f,
          col: c,
          isTrap: false,
          state: 'locked',
        });
      }
      rows.push(row);
    }
    return rows;
  }

  public getFloors(): number {
    return this.floors;
  }

  public getColumns(): number {
    return this.columns;
  }

  public getPhase(): PolarTowerPhase {
    return this.phase;
  }

  public isRoundActive(): boolean {
    return this.phase === 'playing';
  }

  public hasAccumulatedWinnings(): boolean {
    return this.phase === 'playing' && this.currentFloor >= 1;
  }

  public canCashOut(): boolean {
    return this.phase === 'playing' && this.currentFloor >= 1;
  }

  public getDifficulty(): PolarTowerDifficulty {
    return this.difficulty;
  }

  public setDifficulty(difficulty: PolarTowerDifficulty): PolarTowerDifficulty {
    if (this.phase === 'playing') return this.difficulty;
    if (difficulty in POLAR_TOWER_DIFFICULTIES) {
      this.difficulty = difficulty;
    }
    return this.difficulty;
  }

  public getBet(): number {
    return this.bet;
  }

  public setBet(amount: number, maxAvailable?: number): number {
    if (this.phase === 'playing') return this.bet;
    const cap =
      maxAvailable !== undefined
        ? Math.max(POLAR_TOWER_MIN_BET, Math.min(POLAR_TOWER_MAX_BET, Math.floor(maxAvailable)))
        : POLAR_TOWER_MAX_BET;
    this.bet = Math.max(POLAR_TOWER_MIN_BET, Math.min(cap, Math.floor(amount)));
    return this.bet;
  }

  public halveBet(availableChips: number): number {
    return this.setBet(Math.floor(this.bet / 2), availableChips);
  }

  public doubleBet(availableChips: number): number {
    return this.setBet(this.bet * 2, availableChips);
  }

  public setMinBet(): number {
    return this.setBet(POLAR_TOWER_MIN_BET);
  }

  public setMaxBet(availableChips: number): number {
    if (this.phase === 'playing') return this.bet;
    const target = Math.min(POLAR_TOWER_MAX_BET, Math.floor(availableChips));
    this.bet = target < POLAR_TOWER_MIN_BET ? POLAR_TOWER_MIN_BET : target;
    return this.bet;
  }

  public getMultiplierTable(): number[] {
    return buildPolarTowerMultiplierTable(this.floors, this.difficulty, this.houseEdge);
  }

  public getNextMultiplier(): number | null {
    const table = this.getMultiplierTable();
    if (this.phase === 'playing') {
      return this.currentFloor < this.floors ? table[this.currentFloor] : null;
    }
    return table[0] ?? null;
  }

  public getPotentialPayout(): number {
    if (this.phase !== 'playing' || this.currentFloor <= 0) return 0;
    return Math.floor(this.bet * this.currentMultiplier);
  }

  public getHistory(): PolarTowerHistoryEntry[] {
    return this.history.slice();
  }

  public getState(): PolarTowerEngineState {
    return {
      floors: this.floors,
      columns: this.columns,
      phase: this.phase,
      difficulty: this.difficulty,
      bet: this.bet,
      houseEdge: this.houseEdge,
      currentFloor: this.currentFloor,
      climberCol: this.climberCol,
      currentMultiplier: this.currentMultiplier,
      nextMultiplier: this.getNextMultiplier(),
      potentialPayout: this.getPotentialPayout(),
      lastPayout: this.lastPayout,
      triggeredTile: this.triggeredTile ? { ...this.triggeredTile } : null,
      multiplierTable: this.getMultiplierTable(),
      grid: this.grid.map((row) => row.map((tile) => ({ ...tile }))),
    };
  }

  /**
   * Starts a new climb, pre-generating traps for every floor cleanly at round start.
   * Returns `{ cost }` to deduct from the economy manager, or `null` if invalid.
   */
  public startRound(availableChips: number): { cost: number } | null {
    if (this.phase === 'playing') return null;
    if (availableChips < this.bet || this.bet < POLAR_TOWER_MIN_BET) return null;

    const cfg = POLAR_TOWER_DIFFICULTIES[this.difficulty];
    const nextGrid: PolarTowerTile[][] = [];
    for (let f = 0; f < this.floors; f++) {
      const traps = generateFloorTraps(cfg.trapsPerFloor, this.columns, this.rng);
      const row: PolarTowerTile[] = [];
      for (let c = 0; c < this.columns; c++) {
        row.push({
          floor: f,
          col: c,
          isTrap: traps.has(c),
          state: f === 0 ? 'active' : 'locked',
        });
      }
      nextGrid.push(row);
    }

    this.grid = nextGrid;
    this.phase = 'playing';
    this.currentFloor = 0;
    this.climberCol = null;
    this.currentMultiplier = 1;
    this.lastPayout = 0;
    this.triggeredTile = null;

    return { cost: this.bet };
  }

  /**
   * Selects one of the 4 tiles on the currently active floor.
   */
  public selectTile(floor: number, col: number): PolarTowerSelectResult | null {
    if (this.phase !== 'playing') return null;
    if (floor !== this.currentFloor) return null;
    if (col < 0 || col >= this.columns) return null;

    const tile = this.grid[floor]?.[col];
    if (!tile || tile.state !== 'active') return null;

    if (tile.isTrap) {
      tile.state = 'trap_triggered';
      this.phase = 'lost';
      this.triggeredTile = { floor, col };
      this.lastPayout = 0;
      this.revealRemainingTiles();
      this.pushHistory('lost', 0, 0);

      return {
        outcome: 'trap',
        floor,
        col,
        climbedFloors: this.currentFloor,
        multiplier: 0,
        nextMultiplier: null,
        potentialPayout: 0,
        payout: 0,
        reachedSummit: false,
      };
    }

    // Safe tile!
    tile.state = 'safe_picked';
    // Lock the other 3 tiles on this cleared floor (will be revealed on round end)
    for (let c = 0; c < this.columns; c++) {
      if (c !== col && this.grid[floor][c].state === 'active') {
        this.grid[floor][c].state = 'locked';
      }
    }

    this.climberCol = col;
    this.currentFloor += 1;
    const table = this.getMultiplierTable();
    this.currentMultiplier = table[this.currentFloor - 1];
    const potentialPayout = Math.floor(this.bet * this.currentMultiplier);

    if (this.currentFloor >= this.floors) {
      // Summit reached -> automatic maximum payout!
      this.phase = 'summit';
      this.lastPayout = potentialPayout;
      this.revealRemainingTiles();
      this.pushHistory('summit', this.currentMultiplier, potentialPayout);

      return {
        outcome: 'safe',
        floor,
        col,
        climbedFloors: this.currentFloor,
        multiplier: this.currentMultiplier,
        nextMultiplier: null,
        potentialPayout,
        payout: potentialPayout,
        reachedSummit: true,
      };
    }

    // Unlock the next floor above
    for (let c = 0; c < this.columns; c++) {
      this.grid[this.currentFloor][c].state = 'active';
    }

    return {
      outcome: 'safe',
      floor,
      col,
      climbedFloors: this.currentFloor,
      multiplier: this.currentMultiplier,
      nextMultiplier: this.getNextMultiplier(),
      potentialPayout,
      payout: 0,
      reachedSummit: false,
    };
  }

  /**
   * Cashes out accumulated winnings after climbing at least 1 floor.
   */
  public cashOut(): PolarTowerCashOutResult | null {
    if (!this.canCashOut()) return null;

    const payout = Math.floor(this.bet * this.currentMultiplier);
    this.phase = 'cashed_out';
    this.lastPayout = payout;
    this.revealRemainingTiles();
    this.pushHistory('cashed_out', this.currentMultiplier, payout);

    return {
      payout,
      bet: this.bet,
      profit: payout - this.bet,
      multiplier: this.currentMultiplier,
      climbedFloors: this.currentFloor,
    };
  }

  public resetTower(): void {
    if (this.phase === 'playing') return;
    this.phase = 'idle';
    this.currentFloor = 0;
    this.climberCol = null;
    this.currentMultiplier = 1;
    this.lastPayout = 0;
    this.triggeredTile = null;
    this.grid = this.createBlankGrid();
  }

  private revealRemainingTiles(): void {
    for (let f = 0; f < this.floors; f++) {
      for (let c = 0; c < this.columns; c++) {
        const t = this.grid[f][c];
        if (t.state === 'locked' || t.state === 'active') {
          t.state = t.isTrap ? 'trap_revealed' : 'safe_unopened';
        }
      }
    }
  }

  private pushHistory(
    outcome: 'cashed_out' | 'summit' | 'lost',
    multiplier: number,
    payout: number
  ): void {
    this.history.unshift({
      bet: this.bet,
      difficulty: this.difficulty,
      climbedFloors: this.currentFloor,
      multiplier,
      payout,
      outcome,
    });
    if (this.history.length > 10) {
      this.history.length = 10;
    }
  }
}
