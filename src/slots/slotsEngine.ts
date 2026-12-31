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
  payout3: number; // multiplier for 3 of a kind
  payout2: number; // multiplier for 2 of a kind (0 = none)
}

export const SLOT_SYMBOLS: SlotSymbolDef[] = [
  {
    id: 'king_penguin',
    name: 'Pingüino Rey',
    glyph: '🐧',
    bgColor: '#1e1b4b',
    accentColor: '#fbbf24',
    weight: 4,
    payout3: 50,
    payout2: 4,
  },
  {
    id: 'diamond',
    name: 'Diamante de Hielo',
    glyph: '💎',
    bgColor: '#0c4a6e',
    accentColor: '#7dd3fc',
    weight: 6,
    payout3: 25,
    payout2: 3,
  },
  {
    id: 'seven',
    name: '7 Glacial',
    glyph: '7',
    bgColor: '#164e63',
    accentColor: '#f43f5e',
    weight: 8,
    payout3: 15,
    payout2: 2,
  },
  {
    id: 'crown',
    name: 'Corona Polar',
    glyph: '👑',
    bgColor: '#1e293b',
    accentColor: '#f5b841',
    weight: 10,
    payout3: 10,
    payout2: 2,
  },
  {
    id: 'bell',
    name: 'Campana Ártica',
    glyph: '🔔',
    bgColor: '#172554',
    accentColor: '#fde047',
    weight: 13,
    payout3: 8,
    payout2: 1.5,
  },
  {
    id: 'goldfish',
    name: 'Pez Dorado',
    glyph: '🐟',
    bgColor: '#0f3a47',
    accentColor: '#fb923c',
    weight: 17,
    payout3: 5,
    payout2: 1,
  },
  {
    id: 'snowflake',
    name: 'Copo de Nieve',
    glyph: '❄',
    bgColor: '#0b253a',
    accentColor: '#bae6fd',
    weight: 22,
    payout3: 3,
    payout2: 1,
  },
];

export const BET_STEPS = [10, 20, 50, 100, 250];

export type WinTier = 'none' | 'small' | 'big' | 'jackpot';

export interface SpinOutcome {
  indices: [number, number, number];
  symbols: [SlotSymbolDef, SlotSymbolDef, SlotSymbolDef];
  bet: number;
  payout: number;
  multiplier: number;
  tier: WinTier;
  label: string;
  isNearMiss: boolean;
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

  public evaluateIndices(indices: [number, number, number], bet: number): SpinOutcome {
    const [i0, i1, i2] = indices;
    const s0 = SLOT_SYMBOLS[i0];
    const s1 = SLOT_SYMBOLS[i1];
    const s2 = SLOT_SYMBOLS[i2];

    let multiplier = 0;
    let label = 'Sin premio — ¡Vuelve a tirar!';
    let tier: WinTier = 'none';

    if (i0 === i1 && i1 === i2) {
      multiplier = s0.payout3;
      if (s0.id === 'king_penguin' || s0.id === 'diamond') {
        tier = 'jackpot';
        label = `¡JACKPOT! 3× ${s0.name} (×${multiplier})`;
      } else if (multiplier >= 10) {
        tier = 'big';
        label = `¡GRAN PREMIO! 3× ${s0.name} (×${multiplier})`;
      } else {
        tier = 'small';
        label = `¡3× ${s0.name}! (×${multiplier})`;
      }
    } else if (i0 === i1 || i1 === i2 || i0 === i2) {
      const matched = i0 === i1 ? s0 : i1 === i2 ? s1 : s0;
      multiplier = matched.payout2;
      if (multiplier >= 3) {
        tier = 'big';
        label = `¡Doble ${matched.name}! (×${multiplier})`;
      } else if (multiplier > 0) {
        tier = 'small';
        label = `Par de ${matched.name} (×${multiplier})`;
      }
    }

    const payout = Math.round(bet * multiplier);
    const isNearMiss = i0 === i1;

    return {
      indices,
      symbols: [s0, s1, s2],
      bet,
      payout,
      multiplier,
      tier,
      label,
      isNearMiss,
    };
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
    const indices: [number, number, number] = [
      this.rollSymbolIndex(),
      this.rollSymbolIndex(),
      this.rollSymbolIndex(),
    ];
    this.lastOutcome = this.evaluateIndices(indices, bet);
    return this.lastOutcome;
  }

  public completeSpin(): void {
    this.spinning = false;
  }
}
