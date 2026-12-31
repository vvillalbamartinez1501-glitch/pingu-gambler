export const MINES_GRID_SIZE = 5;
export const MINES_TOTAL_TILES = MINES_GRID_SIZE * MINES_GRID_SIZE; // 25
export const MINES_MIN_COUNT = 1;
export const MINES_MAX_COUNT = MINES_TOTAL_TILES - 1; // 24
export const MINES_MIN_BET = 10;
export const MINES_MAX_BET = 10_000;
export const MINES_DEFAULT_HOUSE_EDGE = 0.015; // 1.5% house edge

export type MinesPhase = 'idle' | 'playing' | 'cashed_out' | 'lost';

export type MinesTileState =
  | 'hidden'
  | 'safe_revealed'
  | 'safe_unopened'
  | 'mine_exploded'
  | 'mine_revealed';

export interface MinesTile {
  index: number;
  row: number;
  col: number;
  isMine: boolean;
  state: MinesTileState;
}

export interface MinesRevealResult {
  outcome: 'safe' | 'mine';
  index: number;
  revealedCount: number;
  multiplier: number;
  nextMultiplier: number | null;
  potentialPayout: number;
  payout: number;
  autoCashOut: boolean;
}

export interface MinesCashOutResult {
  payout: number;
  bet: number;
  profit: number;
  multiplier: number;
  revealedCount: number;
}

export interface MinesHistoryEntry {
  bet: number;
  minesCount: number;
  revealedCount: number;
  multiplier: number;
  payout: number;
  won: boolean;
}

export interface MinesEngineState {
  gridSize: number;
  totalTiles: number;
  phase: MinesPhase;
  bet: number;
  minesCount: number;
  houseEdge: number;
  revealedCount: number;
  safeTotal: number;
  currentMultiplier: number;
  nextMultiplier: number | null;
  potentialPayout: number;
  lastPayout: number;
  detonatedIndex: number | null;
  tiles: MinesTile[];
}

/**
 * Combinatorial multiplier for Mines:
 *   P(k safe picks) = C(S, k) / C(N, k) = prod_{i=0..k-1} (S - i) / (N - i)
 *   Fair multiplier = 1 / P(k) = prod_{i=0..k-1} (N - i) / (S - i)
 *   Payout multiplier = (1 - houseEdge) * Fair multiplier
 */
export function calculateMinesMultiplier(
  totalTiles: number,
  minesCount: number,
  revealedSafe: number,
  houseEdge = MINES_DEFAULT_HOUSE_EDGE
): number {
  if (revealedSafe <= 0) return 1;
  const safeTotal = totalTiles - minesCount;
  if (minesCount < 1 || minesCount >= totalTiles || revealedSafe > safeTotal) {
    return 0;
  }

  let fairMult = 1;
  for (let i = 0; i < revealedSafe; i++) {
    fairMult *= (totalTiles - i) / (safeTotal - i);
  }

  const edged = fairMult * (1 - Math.max(0, Math.min(0.2, houseEdge)));
  const rounded = Math.floor(edged * 100) / 100;
  return Math.max(1.01, Number(rounded.toFixed(2)));
}

/**
 * Generates an unbiased random set of mine indices using Fisher-Yates shuffle.
 */
export function generateMineIndices(
  totalTiles: number,
  minesCount: number,
  rng: () => number = Math.random
): Set<number> {
  const clampedMines = Math.max(1, Math.min(totalTiles - 1, Math.floor(minesCount)));
  const pool: number[] = [];
  for (let i = 0; i < totalTiles; i++) {
    pool.push(i);
  }

  for (let i = 0; i < clampedMines; i++) {
    const j = i + Math.floor(rng() * (totalTiles - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const mines = new Set<number>();
  for (let i = 0; i < clampedMines; i++) {
    mines.add(pool[i]);
  }
  return mines;
}

export class MinesEngine {
  private readonly gridSize: number;
  private readonly totalTiles: number;
  private readonly houseEdge: number;
  private readonly rng: () => number;

  private phase: MinesPhase = 'idle';
  private bet = 50;
  private minesCount = 5;
  private revealedCount = 0;
  private currentMultiplier = 1;
  private lastPayout = 0;
  private detonatedIndex: number | null = null;
  private tiles: MinesTile[] = [];
  private history: MinesHistoryEntry[] = [];

  constructor(options?: {
    gridSize?: number;
    houseEdge?: number;
    rng?: () => number;
  }) {
    this.gridSize = Math.max(2, Math.min(7, Math.floor(options?.gridSize ?? MINES_GRID_SIZE)));
    this.totalTiles = this.gridSize * this.gridSize;
    this.houseEdge = options?.houseEdge ?? MINES_DEFAULT_HOUSE_EDGE;
    this.rng = options?.rng ?? Math.random;
    this.tiles = this.createBlankTiles();
  }

  private createBlankTiles(): MinesTile[] {
    const list: MinesTile[] = [];
    for (let i = 0; i < this.totalTiles; i++) {
      list.push({
        index: i,
        row: Math.floor(i / this.gridSize),
        col: i % this.gridSize,
        isMine: false,
        state: 'hidden',
      });
    }
    return list;
  }

  public getGridSize(): number {
    return this.gridSize;
  }

  public getTotalTiles(): number {
    return this.totalTiles;
  }

  public getMaxMines(): number {
    return this.totalTiles - 1;
  }

  public getPhase(): MinesPhase {
    return this.phase;
  }

  public isRoundActive(): boolean {
    return this.phase === 'playing';
  }

  public hasActiveReveals(): boolean {
    return this.phase === 'playing' && this.revealedCount > 0;
  }

  public canCashOut(): boolean {
    return this.phase === 'playing' && this.revealedCount >= 1;
  }

  public getBet(): number {
    return this.bet;
  }

  public setBet(amount: number, maxAvailable?: number): number {
    if (this.phase === 'playing') return this.bet;
    const cap =
      maxAvailable !== undefined
        ? Math.max(MINES_MIN_BET, Math.min(MINES_MAX_BET, Math.floor(maxAvailable)))
        : MINES_MAX_BET;
    const clamped = Math.max(MINES_MIN_BET, Math.min(cap, Math.floor(amount)));
    this.bet = clamped;
    return this.bet;
  }

  public halveBet(availableChips: number): number {
    return this.setBet(Math.floor(this.bet / 2), availableChips);
  }

  public doubleBet(availableChips: number): number {
    return this.setBet(this.bet * 2, availableChips);
  }

  public setMinBet(): number {
    return this.setBet(MINES_MIN_BET);
  }

  public setMaxBet(availableChips: number): number {
    if (this.phase === 'playing') return this.bet;
    const target = Math.min(MINES_MAX_BET, Math.floor(availableChips));
    if (target < MINES_MIN_BET) {
      this.bet = MINES_MIN_BET;
    } else {
      this.bet = target;
    }
    return this.bet;
  }

  public getMinesCount(): number {
    return this.minesCount;
  }

  public setMinesCount(count: number): number {
    if (this.phase === 'playing') return this.minesCount;
    this.minesCount = Math.max(MINES_MIN_COUNT, Math.min(this.getMaxMines(), Math.floor(count)));
    return this.minesCount;
  }

  public getNextMultiplier(): number | null {
    const safeTotal = this.totalTiles - this.minesCount;
    const nextCount = this.phase === 'playing' ? this.revealedCount + 1 : 1;
    if (nextCount > safeTotal) return null;
    return calculateMinesMultiplier(this.totalTiles, this.minesCount, nextCount, this.houseEdge);
  }

  public getPotentialPayout(): number {
    if (this.phase !== 'playing' || this.revealedCount <= 0) return 0;
    return Math.floor(this.bet * this.currentMultiplier);
  }

  public getHistory(): MinesHistoryEntry[] {
    return this.history.slice();
  }

  public getState(): MinesEngineState {
    const safeTotal = this.totalTiles - this.minesCount;
    return {
      gridSize: this.gridSize,
      totalTiles: this.totalTiles,
      phase: this.phase,
      bet: this.bet,
      minesCount: this.minesCount,
      houseEdge: this.houseEdge,
      revealedCount: this.revealedCount,
      safeTotal,
      currentMultiplier: this.currentMultiplier,
      nextMultiplier: this.getNextMultiplier(),
      potentialPayout: this.getPotentialPayout(),
      lastPayout: this.lastPayout,
      detonatedIndex: this.detonatedIndex,
      tiles: this.tiles.map((t) => ({ ...t })),
    };
  }

  /**
   * Starts a new round, pre-generating the unbiased mine layout at round start.
   * Returns { cost } to deduct from the global balance, or null if invalid.
   */
  public startRound(availableChips: number): { cost: number } | null {
    if (this.phase === 'playing') return null;
    if (availableChips < this.bet || this.bet < MINES_MIN_BET) return null;

    const mineSet = generateMineIndices(this.totalTiles, this.minesCount, this.rng);
    this.tiles = this.createBlankTiles().map((t) => ({
      ...t,
      isMine: mineSet.has(t.index),
      state: 'hidden',
    }));

    this.phase = 'playing';
    this.revealedCount = 0;
    this.currentMultiplier = 1;
    this.lastPayout = 0;
    this.detonatedIndex = null;

    return { cost: this.bet };
  }

  /**
   * Reveals a tile by index (0..totalTiles-1).
   */
  public revealTile(index: number): MinesRevealResult | null {
    if (this.phase !== 'playing') return null;
    if (index < 0 || index >= this.totalTiles) return null;
    const tile = this.tiles[index];
    if (!tile || tile.state !== 'hidden') return null;

    if (tile.isMine) {
      tile.state = 'mine_exploded';
      this.phase = 'lost';
      this.detonatedIndex = index;
      this.lastPayout = 0;
      this.revealRemainingTiles();
      this.pushHistory(false, 0, 0);

      return {
        outcome: 'mine',
        index,
        revealedCount: this.revealedCount,
        multiplier: 0,
        nextMultiplier: null,
        potentialPayout: 0,
        payout: 0,
        autoCashOut: false,
      };
    }

    tile.state = 'safe_revealed';
    this.revealedCount += 1;
    this.currentMultiplier = calculateMinesMultiplier(
      this.totalTiles,
      this.minesCount,
      this.revealedCount,
      this.houseEdge
    );

    const safeTotal = this.totalTiles - this.minesCount;
    const potentialPayout = Math.floor(this.bet * this.currentMultiplier);

    // Cleared every single safe tile -> automatic cash out!
    if (this.revealedCount >= safeTotal) {
      this.phase = 'cashed_out';
      this.lastPayout = potentialPayout;
      this.revealRemainingTiles();
      this.pushHistory(true, this.currentMultiplier, potentialPayout);

      return {
        outcome: 'safe',
        index,
        revealedCount: this.revealedCount,
        multiplier: this.currentMultiplier,
        nextMultiplier: null,
        potentialPayout,
        payout: potentialPayout,
        autoCashOut: true,
      };
    }

    return {
      outcome: 'safe',
      index,
      revealedCount: this.revealedCount,
      multiplier: this.currentMultiplier,
      nextMultiplier: this.getNextMultiplier(),
      potentialPayout,
      payout: 0,
      autoCashOut: false,
    };
  }

  /**
   * Picks a random unrevealed tile uniformly and reveals it.
   */
  public pickRandomTile(): MinesRevealResult | null {
    if (this.phase !== 'playing') return null;
    const hiddenIndices: number[] = [];
    for (const t of this.tiles) {
      if (t.state === 'hidden') {
        hiddenIndices.push(t.index);
      }
    }
    if (hiddenIndices.length === 0) return null;
    const chosen = hiddenIndices[Math.floor(this.rng() * hiddenIndices.length)];
    return this.revealTile(chosen);
  }

  /**
   * Cashes out the current round after at least 1 safe tile has been revealed.
   */
  public cashOut(): MinesCashOutResult | null {
    if (!this.canCashOut()) return null;

    const payout = Math.floor(this.bet * this.currentMultiplier);
    this.phase = 'cashed_out';
    this.lastPayout = payout;
    this.revealRemainingTiles();
    this.pushHistory(true, this.currentMultiplier, payout);

    return {
      payout,
      bet: this.bet,
      profit: payout - this.bet,
      multiplier: this.currentMultiplier,
      revealedCount: this.revealedCount,
    };
  }

  public resetBoard(): void {
    if (this.phase === 'playing') return;
    this.phase = 'idle';
    this.revealedCount = 0;
    this.currentMultiplier = 1;
    this.lastPayout = 0;
    this.detonatedIndex = null;
    this.tiles = this.createBlankTiles();
  }

  private revealRemainingTiles(): void {
    for (const tile of this.tiles) {
      if (tile.state === 'hidden') {
        tile.state = tile.isMine ? 'mine_revealed' : 'safe_unopened';
      }
    }
  }

  private pushHistory(won: boolean, multiplier: number, payout: number): void {
    this.history.unshift({
      bet: this.bet,
      minesCount: this.minesCount,
      revealedCount: this.revealedCount,
      multiplier,
      payout,
      won,
    });
    if (this.history.length > 10) {
      this.history.length = 10;
    }
  }
}
