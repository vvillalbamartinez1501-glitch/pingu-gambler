export type SlotSymbolId =
  | 'king_penguin'
  | 'diamond'
  | 'seven'
  | 'crown'
  | 'bell'
  | 'goldfish'
  | 'snowflake';

export interface SlotSymbolDef {
  id: SlotSymbolId;
  name: string;
  glyph: string;
  bgColor: string;
  accentColor: string;
  weight: number;
  payout3: number; // multiplier for 3 of a kind on the middle row
}

export const SLOT_SYMBOLS: SlotSymbolDef[] = [
  {
    id: 'king_penguin',
    name: 'Pingüino Rey',
    glyph: '🐧',
    bgColor: '#1e1b4b',
    accentColor: '#fbbf24',
    weight: 4,
    payout3: 100,
  },
  {
    id: 'diamond',
    name: 'Diamante de Hielo',
    glyph: '💎',
    bgColor: '#0c4a6e',
    accentColor: '#7dd3fc',
    weight: 6,
    payout3: 50,
  },
  {
    id: 'seven',
    name: '7 Glacial',
    glyph: '7',
    bgColor: '#164e63',
    accentColor: '#f43f5e',
    weight: 8,
    payout3: 30,
  },
  {
    id: 'crown',
    name: 'Corona Polar',
    glyph: '👑',
    bgColor: '#1e293b',
    accentColor: '#f5b841',
    weight: 10,
    payout3: 20,
  },
  {
    id: 'bell',
    name: 'Campana Ártica',
    glyph: '🔔',
    bgColor: '#172554',
    accentColor: '#fde047',
    weight: 13,
    payout3: 12,
  },
  {
    id: 'goldfish',
    name: 'Pez Dorado',
    glyph: '🐟',
    bgColor: '#0f3a47',
    accentColor: '#fb923c',
    weight: 17,
    payout3: 8,
  },
  {
    id: 'snowflake',
    name: 'Copo de Nieve',
    glyph: '❄',
    bgColor: '#0b253a',
    accentColor: '#bae6fd',
    weight: 22,
    payout3: 5,
  },
];

/**
 * Distinct 14-slot reel strips (each symbol appears twice per reel) so that the
 * 3x3 window shows varied top/bottom neighbors while matching the 3D drums.
 */
const BASE_REEL_ORDERS: readonly [readonly number[], readonly number[], readonly number[]] = [
  [0, 1, 2, 3, 4, 5, 6],
  [0, 4, 1, 5, 2, 6, 3],
  [0, 6, 3, 1, 4, 2, 5],
];

export const REEL_STRIPS: readonly [readonly number[], readonly number[], readonly number[]] = [
  [...BASE_REEL_ORDERS[0], ...BASE_REEL_ORDERS[0]],
  [...BASE_REEL_ORDERS[1], ...BASE_REEL_ORDERS[1]],
  [...BASE_REEL_ORDERS[2], ...BASE_REEL_ORDERS[2]],
];

export const REEL_STRIP_LENGTH = REEL_STRIPS[0].length;

export const BET_STEPS = [10, 20, 50, 100, 250];

export type WinTier = 'none' | 'small' | 'big' | 'jackpot';

export type SlotIndexRow = [number, number, number];
export type SlotSymbolRow = [SlotSymbolDef, SlotSymbolDef, SlotSymbolDef];
export type SlotIndexGrid = [SlotIndexRow, SlotIndexRow, SlotIndexRow];
export type SlotSymbolGrid = [SlotSymbolRow, SlotSymbolRow, SlotSymbolRow];

export interface SlotPaytableEntry {
  symbol: SlotSymbolDef;
  multiplier: number;
  payout: number;
}

export interface SpinOutcome {
  /** Middle row (active payline) symbol indices */
  indices: SlotIndexRow;
  /** Middle row (active payline) symbol definitions */
  symbols: SlotSymbolRow;
  /** Full 3x3 grid of symbol indices: [topRow, middleRow, bottomRow] */
  gridIndices: SlotIndexGrid;
  /** Full 3x3 grid of symbols: [topRow, middleRow, bottomRow] */
  grid: SlotSymbolGrid;
  bet: number;
  payout: number;
  multiplier: number;
  tier: WinTier;
  label: string;
  isNearMiss: boolean;
}

/**
 * Returns the 3x3 symbol index grid [topRow, middleRow, bottomRow] corresponding
 * to a set of middle-row symbol indices on the 3 physical reel strips.
 */
export function buildGridIndicesFromMiddle(middleIndices: SlotIndexRow): SlotIndexGrid {
  const topRow: SlotIndexRow = [0, 0, 0];
  const bottomRow: SlotIndexRow = [0, 0, 0];

  for (let col = 0; col < 3; col++) {
    const strip = REEL_STRIPS[col];
    const len = strip.length;
    const pos = strip.indexOf(middleIndices[col]);
    const safePos = pos >= 0 ? pos : 0;
    // On the 3D cylinder (rotateZ(PI/2) + rotation.x = (pos + 0.5) * SLICE_ANGLE):
    // +1 slice is the top row, -1 slice is the bottom row.
    topRow[col] = strip[(safePos + 1) % len];
    bottomRow[col] = strip[(safePos - 1 + len) % len];
  }

  return [topRow, [...middleIndices] as SlotIndexRow, bottomRow];
}

/**
 * Returns the complete paytable for 3-of-a-kind combinations on the middle row
 * for a given bet amount.
 */
export function getSlotPaytable(bet: number): SlotPaytableEntry[] {
  return SLOT_SYMBOLS.map((symbol) => ({
    symbol,
    multiplier: symbol.payout3,
    payout: Math.round(bet * symbol.payout3),
  }));
}

export class SlotsEngine {
  private betIndex = 1; // Default bet: 20
  private spinning = false;
  private lastOutcome: SpinOutcome | null = null;
  private readonly totalWeight: number;

  constructor() {
    this.totalWeight = SLOT_SYMBOLS.reduce((sum, s) => sum + s.weight, 0);
  }

  public getBet(): number {
    return BET_STEPS[this.betIndex];
  }

  public isSpinning(): boolean {
    return this.spinning;
  }

  public getLastOutcome(): SpinOutcome | null {
    return this.lastOutcome;
  }

  public getPaytable(bet = this.getBet()): SlotPaytableEntry[] {
    return getSlotPaytable(bet);
  }

  public increaseBet(): number {
    if (this.spinning) return this.getBet();
    this.betIndex = Math.min(BET_STEPS.length - 1, this.betIndex + 1);
    return this.getBet();
  }

  public decreaseBet(): number {
    if (this.spinning) return this.getBet();
    this.betIndex = Math.max(0, this.betIndex - 1);
    return this.getBet();
  }

  private rollSymbolIndex(): number {
    let r = Math.random() * this.totalWeight;
    for (let i = 0; i < SLOT_SYMBOLS.length; i++) {
      r -= SLOT_SYMBOLS[i].weight;
      if (r <= 0) return i;
    }
    return SLOT_SYMBOLS.length - 1;
  }

  /**
   * Evaluates a full 3x3 grid of symbol indices.
   * ONLY the middle row (row index 1) counts, and only 3 matching symbols pay.
   */
  public evaluateGrid(gridIndices: SlotIndexGrid, bet: number): SpinOutcome {
    const middleRow = gridIndices[1];
    const [i0, i1, i2] = middleRow;
    const s0 = SLOT_SYMBOLS[i0];
    const s1 = SLOT_SYMBOLS[i1];
    const s2 = SLOT_SYMBOLS[i2];

    const grid: SlotSymbolGrid = [
      [
        SLOT_SYMBOLS[gridIndices[0][0]],
        SLOT_SYMBOLS[gridIndices[0][1]],
        SLOT_SYMBOLS[gridIndices[0][2]],
      ],
      [s0, s1, s2],
      [
        SLOT_SYMBOLS[gridIndices[2][0]],
        SLOT_SYMBOLS[gridIndices[2][1]],
        SLOT_SYMBOLS[gridIndices[2][2]],
      ],
    ];

    let multiplier = 0;
    let label = 'Sin premio en la fila central — ¡Vuelve a tirar!';
    let tier: WinTier = 'none';

    if (i0 === i1 && i1 === i2) {
      multiplier = s0.payout3;
      if (s0.id === 'king_penguin' || s0.id === 'diamond') {
        tier = 'jackpot';
        label = `¡JACKPOT! 3× ${s0.name} (×${multiplier})`;
      } else if (multiplier >= 12) {
        tier = 'big';
        label = `¡GRAN PREMIO! 3× ${s0.name} (×${multiplier})`;
      } else {
        tier = 'small';
        label = `¡3× ${s0.name}! (×${multiplier})`;
      }
    }

    const payout = Math.round(bet * multiplier);
    const isNearMiss = i0 === i1;

    return {
      indices: [i0, i1, i2],
      symbols: [s0, s1, s2],
      gridIndices,
      grid,
      bet,
      payout,
      multiplier,
      tier,
      label,
      isNearMiss,
    };
  }

  /**
   * Convenience helper: builds the 3x3 grid from the middle-row symbol indices
   * using the physical reel strips and evaluates the middle row.
   */
  public evaluateIndices(middleIndices: SlotIndexRow, bet: number): SpinOutcome {
    const gridIndices = buildGridIndicesFromMiddle(middleIndices);
    return this.evaluateGrid(gridIndices, bet);
  }

  /**
   * Locks input and generates a spin outcome if the player has enough chips.
   * Caller must call completeSpin() once the 3D reels finish braking.
   */
  public startSpin(availableChips: number): SpinOutcome | null {
    const bet = this.getBet();
    if (this.spinning || availableChips < bet) {
      return null;
    }

    this.spinning = true;
    const middleIndices: SlotIndexRow = [
      this.rollSymbolIndex(),
      this.rollSymbolIndex(),
      this.rollSymbolIndex(),
    ];
    this.lastOutcome = this.evaluateIndices(middleIndices, bet);
    return this.lastOutcome;
  }

  public completeSpin(): void {
    this.spinning = false;
  }
}
