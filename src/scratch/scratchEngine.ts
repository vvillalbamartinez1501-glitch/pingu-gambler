export type ScratchTierId = 'copo' | 'iceberg' | 'rey';

export type ScratchSymbolId =
  | 'snowflake'
  | 'bell'
  | 'goldfish'
  | 'diamond'
  | 'crown'
  | 'king_penguin';

export type ScratchWinTier = 'none' | 'small' | 'big' | 'jackpot';

export interface ScratchSymbolDef {
  id: ScratchSymbolId;
  name: string;
  emoji: string;
  color: string;
  accent: string;
}

export interface ScratchOutcomeWeight {
  symbol: ScratchSymbolId | null;
  weight: number;
}

export interface ScratchTierConfig {
  id: ScratchTierId;
  name: string;
  shortName: string;
  subtitle: string;
  price: number;
  themeColor: string;
  themeHex: number;
  accentColor: string;
  accentHex: number;
  foilPrimary: string;
  foilSecondary: string;
  payouts: Record<ScratchSymbolId, number>;
  outcomeTable: ScratchOutcomeWeight[];
}

export interface ScratchTicket {
  id: number;
  tierId: ScratchTierId;
  price: number;
  /** 3x3 grid of 9 symbols (row-major) */
  grid: ScratchSymbolId[];
  winningSymbol: ScratchSymbolId | null;
  winningIndices: number[];
  payout: number;
  winTier: ScratchWinTier;
  claimed: boolean;
}

export const SCRATCH_SYMBOLS: ScratchSymbolDef[] = [
  {
    id: 'snowflake',
    name: 'Copo',
    emoji: '❄️',
    color: '#7dd3fc',
    accent: '#bae6fd',
  },
  {
    id: 'bell',
    name: 'Campana',
    emoji: '🔔',
    color: '#fcd34d',
    accent: '#fef08a',
  },
  {
    id: 'goldfish',
    name: 'Pez Dorado',
    emoji: '🐟',
    color: '#fb923c',
    accent: '#fdba74',
  },
  {
    id: 'diamond',
    name: 'Diamante de Hielo',
    emoji: '💎',
    color: '#38bdf8',
    accent: '#a5f3fc',
  },
  {
    id: 'crown',
    name: 'Corona',
    emoji: '👑',
    color: '#f5b841',
    accent: '#fde68a',
  },
  {
    id: 'king_penguin',
    name: 'Pingüino Rey',
    emoji: '🐧',
    color: '#f59e0b',
    accent: '#fef3c7',
  },
];

export const SCRATCH_SYMBOL_MAP: Record<ScratchSymbolId, ScratchSymbolDef> = {
  snowflake: SCRATCH_SYMBOLS[0],
  bell: SCRATCH_SYMBOLS[1],
  goldfish: SCRATCH_SYMBOLS[2],
  diamond: SCRATCH_SYMBOLS[3],
  crown: SCRATCH_SYMBOLS[4],
  king_penguin: SCRATCH_SYMBOLS[5],
};

export const SCRATCH_TIERS: ScratchTierConfig[] = [
  {
    id: 'copo',
    name: 'Boleto Copo',
    shortName: 'Copo',
    subtitle: 'Premios frecuentes · Hasta 400',
    price: 10,
    themeColor: '#0284c7',
    themeHex: 0x0284c7,
    accentColor: '#7dd3fc',
    accentHex: 0x7dd3fc,
    foilPrimary: '#cbd5e1',
    foilSecondary: '#94a3b8',
    payouts: {
      snowflake: 10,
      bell: 20,
      goldfish: 40,
      diamond: 80,
      crown: 150,
      king_penguin: 400,
    },
    // Total weight = 1000 | Win rate = 40.3% | RTP = 95.1%
    outcomeTable: [
      { symbol: 'snowflake', weight: 200 },
      { symbol: 'bell', weight: 120 },
      { symbol: 'goldfish', weight: 55 },
      { symbol: 'diamond', weight: 22 },
      { symbol: 'crown', weight: 5 },
      { symbol: 'king_penguin', weight: 1 },
      { symbol: null, weight: 597 },
    ],
  },
  {
    id: 'iceberg',
    name: 'Boleto Iceberg',
    shortName: 'Iceberg',
    subtitle: 'Equilibrado · Hasta 2.500',
    price: 50,
    themeColor: '#0d9488',
    themeHex: 0x0d9488,
    accentColor: '#5eead4',
    accentHex: 0x5eead4,
    foilPrimary: '#d8e4ec',
    foilSecondary: '#8fb4c9',
    payouts: {
      snowflake: 50,
      bell: 100,
      goldfish: 250,
      diamond: 500,
      crown: 1000,
      king_penguin: 2500,
    },
    // Total weight = 10000 | Win rate = 36.44% | RTP = 95.0%
    outcomeTable: [
      { symbol: 'snowflake', weight: 1750 },
      { symbol: 'bell', weight: 1150 },
      { symbol: 'goldfish', weight: 540 },
      { symbol: 'diamond', weight: 160 },
      { symbol: 'crown', weight: 35 },
      { symbol: 'king_penguin', weight: 9 },
      { symbol: null, weight: 6356 },
    ],
  },
  {
    id: 'rey',
    name: 'Boleto Pingüino Rey',
    shortName: 'Pingüino Rey',
    subtitle: 'VIP · Jackpot 20.000',
    price: 200,
    themeColor: '#b45309',
    themeHex: 0xb45309,
    accentColor: '#f5b841',
    accentHex: 0xf5b841,
    foilPrimary: '#e8dcc0',
    foilSecondary: '#c4a86b',
    payouts: {
      snowflake: 250,
      bell: 500,
      goldfish: 1200,
      diamond: 3000,
      crown: 7500,
      king_penguin: 20000,
    },
    // Total weight = 10000 | Win rate = 29.77% | RTP = 94.75%
    outcomeTable: [
      { symbol: 'snowflake', weight: 1500 },
      { symbol: 'bell', weight: 950 },
      { symbol: 'goldfish', weight: 400 },
      { symbol: 'diamond', weight: 100 },
      { symbol: 'crown', weight: 22 },
      { symbol: 'king_penguin', weight: 5 },
      { symbol: null, weight: 7023 },
    ],
  },
];

export const SCRATCH_TIER_MAP: Record<ScratchTierId, ScratchTierConfig> = {
  copo: SCRATCH_TIERS[0],
  iceberg: SCRATCH_TIERS[1],
  rey: SCRATCH_TIERS[2],
};

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function classifyWinTier(price: number, payout: number): ScratchWinTier {
  if (payout <= 0) return 'none';
  const mult = payout / Math.max(1, price);
  if (mult >= 35) return 'jackpot';
  if (mult >= 5) return 'big';
  return 'small';
}

/**
 * Generates a 3x3 grid of 9 symbols where:
 * - If winningSymbol is non-null: exactly 3 cells hold winningSymbol, and no other symbol appears > 2 times.
 * - If winningSymbol is null: no symbol appears > 2 times (with natural near-miss pairs).
 */
export function generateScratchGrid(
  winningSymbol: ScratchSymbolId | null,
  rng: () => number = Math.random
): { grid: ScratchSymbolId[]; winningIndices: number[] } {
  const allIds = SCRATCH_SYMBOLS.map((s) => s.id);

  if (winningSymbol) {
    const otherPool = allIds.filter((id) => id !== winningSymbol);
    // Build 6 filler symbols where each non-winning symbol appears at most twice
    const counts = new Map<ScratchSymbolId, number>();
    const fillers: ScratchSymbolId[] = [];
    for (let i = 0; i < 6; i++) {
      const available = otherPool.filter((id) => (counts.get(id) ?? 0) < 2);
      const candidate = available[Math.floor(rng() * available.length) % available.length];
      counts.set(candidate, (counts.get(candidate) ?? 0) + 1);
      fillers.push(candidate);
    }

    const cells: ScratchSymbolId[] = [
      winningSymbol,
      winningSymbol,
      winningSymbol,
      ...fillers,
    ];
    shuffleInPlace(cells, rng);

    const winningIndices: number[] = [];
    cells.forEach((sym, idx) => {
      if (sym === winningSymbol) winningIndices.push(idx);
    });
    return { grid: cells, winningIndices };
  }

  // Losing ticket: 9 cells from 6 symbols, each appearing at most 2 times (guarantees 3+ pairs = fun suspense!)
  const counts = new Map<ScratchSymbolId, number>();
  const cells: ScratchSymbolId[] = [];
  for (let i = 0; i < 9; i++) {
    const available = allIds.filter((id) => (counts.get(id) ?? 0) < 2);
    const candidate = available[Math.floor(rng() * available.length) % available.length];
    counts.set(candidate, (counts.get(candidate) ?? 0) + 1);
    cells.push(candidate);
  }
  shuffleInPlace(cells, rng);
  return { grid: cells, winningIndices: [] };
}

/**
 * Decoupled Glacial Scratch ticket engine.
 * Outcomes are determined securely at purchase time and prizes can only be claimed once.
 */
export class ScratchEngine {
  private selectedTier: ScratchTierId = 'copo';
  private activeTicket: ScratchTicket | null = null;
  private nextTicketId = 1;
  private totalBought = 0;
  private totalWon = 0;

  public getSelectedTier(): ScratchTierId {
    return this.selectedTier;
  }

  public getSelectedTierConfig(): ScratchTierConfig {
    return SCRATCH_TIER_MAP[this.selectedTier];
  }

  public setSelectedTier(tierId: ScratchTierId): void {
    this.selectedTier = tierId;
  }

  public getActiveTicket(): ScratchTicket | null {
    return this.activeTicket;
  }

  public getStats(): { totalBought: number; totalWon: number } {
    return { totalBought: this.totalBought, totalWon: this.totalWon };
  }

  public clearActiveTicket(): void {
    this.activeTicket = null;
  }

  /**
   * Purchases a new ticket for the given tier, validating available balance and
   * securely determining the winning/losing outcome up front.
   */
  public buyTicket(
    tierId: ScratchTierId,
    availableChips: number,
    rng: () => number = Math.random
  ): ScratchTicket | null {
    const tier = SCRATCH_TIER_MAP[tierId];
    if (!tier || availableChips < tier.price) {
      return null;
    }

    this.selectedTier = tierId;

    const totalWeight = tier.outcomeTable.reduce((acc, row) => acc + row.weight, 0);
    let roll = rng() * totalWeight;
    let winningSymbol: ScratchSymbolId | null = null;
    for (const entry of tier.outcomeTable) {
      roll -= entry.weight;
      if (roll <= 0) {
        winningSymbol = entry.symbol;
        break;
      }
    }

    const { grid, winningIndices } = generateScratchGrid(winningSymbol, rng);
    const payout = winningSymbol ? tier.payouts[winningSymbol] : 0;
    const winTier = classifyWinTier(tier.price, payout);

    const ticket: ScratchTicket = {
      id: this.nextTicketId++,
      tierId,
      price: tier.price,
      grid,
      winningSymbol,
      winningIndices,
      payout,
      winTier,
      claimed: false,
    };

    this.activeTicket = ticket;
    this.totalBought++;
    return ticket;
  }

  /**
   * Claims the active ticket's payout once (idempotent — subsequent calls return 0).
   */
  public claimActiveTicket(): { payout: number; winTier: ScratchWinTier; alreadyClaimed: boolean } {
    const ticket = this.activeTicket;
    if (!ticket) {
      return { payout: 0, winTier: 'none', alreadyClaimed: true };
    }
    if (ticket.claimed) {
      return { payout: 0, winTier: ticket.winTier, alreadyClaimed: true };
    }
    ticket.claimed = true;
    this.totalWon += ticket.payout;
    return {
      payout: ticket.payout,
      winTier: ticket.winTier,
      alreadyClaimed: false,
    };
  }
}
