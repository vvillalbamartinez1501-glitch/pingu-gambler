export const EUROPEAN_WHEEL_ORDER: number[] = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
];

export const RED_NUMBERS = new Set<number>([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export type PocketColor = 'green' | 'red' | 'black';

export function getPocketColor(num: number): PocketColor {
  if (num === 0) return 'green';
  return RED_NUMBERS.has(num) ? 'red' : 'black';
}

export type RouletteBetKind =
  | 'straight'
  | 'split'
  | 'street'
  | 'corner'
  | 'sixline'
  | 'dozen'
  | 'column'
  | 'red'
  | 'black'
  | 'even'
  | 'odd'
  | 'low'
  | 'high';

export interface RouletteBetSpot {
  id: string;
  kind: RouletteBetKind;
  label: string;
  numbers: number[];
  /** Profit multiplier (e.g. 35 for straight -> total return 36x stake) */
  payoutToOne: number;
}

export interface PlacedBet {
  spot: RouletteBetSpot;
  amount: number;
}

export interface RouletteNpcSeat {
  seatIndex: number;
  seatLabel: string;
  name: string;
  occupied: boolean;
  accentColor: string;
  bets: PlacedBet[];
  lastStaked: number;
  lastPayout: number;
}

export interface RouletteSpinResult {
  winningNumber: number;
  winningColor: PocketColor;
  pocketIndex: number;
  totalStaked: number;
  totalPayout: number;
  netProfit: number;
  winningBetIds: string[];
  hitStraight: boolean;
}

export const ROULETTE_CHIP_VALUES = [1, 5, 25, 50, 100];

export function createStandardBetSpot(
  kind: RouletteBetKind,
  numbers: number[],
  customLabel?: string
): RouletteBetSpot {
  const sorted = [...numbers].sort((a, b) => a - b);
  const key = `${kind}:${sorted.join('-')}`;

  switch (kind) {
    case 'straight':
      return {
        id: key,
        kind,
        label: customLabel ?? `Pleno ${sorted[0]} (35:1)`,
        numbers: sorted,
        payoutToOne: 35,
      };
    case 'split':
      return {
        id: key,
        kind,
        label: customLabel ?? `Caballo ${sorted.join('/')} (17:1)`,
        numbers: sorted,
        payoutToOne: 17,
      };
    case 'street':
      return {
        id: key,
        kind,
        label: customLabel ?? `Calle ${sorted[0]}-${sorted[sorted.length - 1]} (11:1)`,
        numbers: sorted,
        payoutToOne: 11,
      };
    case 'corner':
      return {
        id: key,
        kind,
        label: customLabel ?? `Cuadro ${sorted.join('/')} (8:1)`,
        numbers: sorted,
        payoutToOne: 8,
      };
    case 'sixline':
      return {
        id: key,
        kind,
        label: customLabel ?? `Línea ${sorted[0]}-${sorted[sorted.length - 1]} (5:1)`,
        numbers: sorted,
        payoutToOne: 5,
      };
    case 'dozen':
      return {
        id: key,
        kind,
        label: customLabel ?? `Docena (2:1)`,
        numbers: sorted,
        payoutToOne: 2,
      };
    case 'column':
      return {
        id: key,
        kind,
        label: customLabel ?? `Columna (2:1)`,
        numbers: sorted,
        payoutToOne: 2,
      };
    case 'red':
      return {
        id: 'red',
        kind,
        label: 'Rojo (1:1)',
        numbers: Array.from(RED_NUMBERS),
        payoutToOne: 1,
      };
    case 'black':
      return {
        id: 'black',
        kind,
        label: 'Negro (1:1)',
        numbers: Array.from({ length: 36 }, (_, i) => i + 1).filter((n) => !RED_NUMBERS.has(n)),
        payoutToOne: 1,
      };
    case 'even':
      return {
        id: 'even',
        kind,
        label: 'Par (1:1)',
        numbers: Array.from({ length: 18 }, (_, i) => (i + 1) * 2),
        payoutToOne: 1,
      };
    case 'odd':
      return {
        id: 'odd',
        kind,
        label: 'Impar (1:1)',
        numbers: Array.from({ length: 18 }, (_, i) => i * 2 + 1),
        payoutToOne: 1,
      };
    case 'low':
      return {
        id: 'low',
        kind,
        label: '1-18 (1:1)',
        numbers: Array.from({ length: 18 }, (_, i) => i + 1),
        payoutToOne: 1,
      };
    case 'high':
      return {
        id: 'high',
        kind,
        label: '19-36 (1:1)',
        numbers: Array.from({ length: 18 }, (_, i) => i + 19),
        payoutToOne: 1,
      };
  }
}

interface ChipHistoryEntry {
  spot: RouletteBetSpot;
  amount: number;
}

export class RouletteEngine {
  private selectedChip = 25;
  private spinning = false;
  private bets = new Map<string, PlacedBet>();
  private history: ChipHistoryEntry[] = [];
  private previousRoundBets: PlacedBet[] = [];
  private recentNumbers: number[] = [];
  private lastResult: RouletteSpinResult | null = null;
  private npcSeats: RouletteNpcSeat[] = [
    {
      seatIndex: 0,
      seatLabel: 'Silla Rueda (Izq.)',
      name: 'Lady Frost',
      occupied: true,
      accentColor: '#7dd3fc',
      bets: [],
      lastStaked: 0,
      lastPayout: 0,
    },
    {
      seatIndex: 1,
      seatLabel: 'Silla Tapete (Der.)',
      name: 'Chill Bill',
      occupied: true,
      accentColor: '#fb7185',
      bets: [],
      lastStaked: 0,
      lastPayout: 0,
    },
  ];

  public getNpcSeats(): RouletteNpcSeat[] {
    return this.npcSeats;
  }

  public setNpcOccupied(seatIndex: number, occupied: boolean): boolean {
    const npc = this.npcSeats[seatIndex];
    if (!npc || npc.occupied === occupied) return false;
    npc.occupied = occupied;
    if (!occupied) {
      npc.bets = [];
      npc.lastStaked = 0;
      npc.lastPayout = 0;
    }
    return true;
  }

  public getSelectedChip(): number {
    return this.selectedChip;
  }

  public setSelectedChip(value: number): void {
    if (ROULETTE_CHIP_VALUES.includes(value)) {
      this.selectedChip = value;
    }
  }

  public isSpinning(): boolean {
    return this.spinning;
  }

  public getBets(): PlacedBet[] {
    return Array.from(this.bets.values());
  }

  public getTotalBet(): number {
    let total = 0;
    for (const b of this.bets.values()) total += b.amount;
    return total;
  }

  public canUndo(): boolean {
    return !this.spinning && this.history.length > 0;
  }

  public canRebet(): boolean {
    return !this.spinning && this.previousRoundBets.length > 0;
  }

  public getRecentNumbers(): number[] {
    return [...this.recentNumbers];
  }

  public getLastResult(): RouletteSpinResult | null {
    return this.lastResult;
  }

  /**
   * Places one chip of the active denomination on the given spot.
   * Returns amount to deduct from shared bankroll (0 if invalid/insufficient chips).
   */
  public placeChip(spot: RouletteBetSpot, availableChips: number): number {
    if (this.spinning) return 0;
    const stake = this.selectedChip;
    if (availableChips < stake) return 0;

    const existing = this.bets.get(spot.id);
    if (existing) {
      existing.amount += stake;
    } else {
      this.bets.set(spot.id, { spot, amount: stake });
    }
    this.history.push({ spot, amount: stake });
    return stake;
  }

  /**
   * Undoes the last placed chip and returns the amount to refund to shared bankroll.
   */
  public undoLastChip(): number {
    if (this.spinning || this.history.length === 0) return 0;
    while (this.history.length > 0) {
      const entry = this.history.pop()!;
      const existing = this.bets.get(entry.spot.id);
      if (!existing) continue;

      const refund = Math.min(existing.amount, entry.amount);
      existing.amount -= refund;
      if (existing.amount <= 0) {
        this.bets.delete(entry.spot.id);
      }
      return refund;
    }
    return 0;
  }

  /**
   * Removes one chip (up to active denomination) from a specific spot (e.g., right-click).
   * Reconciles history entries for that spot so subsequent Undo calls stay exact.
   * Returns refunded amount.
   */
  public removeChipFromSpot(spotId: string): number {
    if (this.spinning) return 0;
    const existing = this.bets.get(spotId);
    if (!existing) return 0;

    const removeAmt = Math.min(existing.amount, this.selectedChip);
    existing.amount -= removeAmt;
    if (existing.amount <= 0) {
      this.bets.delete(spotId);
    }

    let remainingToDeduct = removeAmt;
    for (let i = this.history.length - 1; i >= 0 && remainingToDeduct > 0; i--) {
      if (this.history[i].spot.id !== spotId) continue;
      if (this.history[i].amount <= remainingToDeduct) {
        remainingToDeduct -= this.history[i].amount;
        this.history.splice(i, 1);
      } else {
        this.history[i].amount -= remainingToDeduct;
        remainingToDeduct = 0;
      }
    }
    return removeAmt;
  }

  /**
   * Clears all active bets on the felt and returns total refunded amount.
   */
  public clearAll(): number {
    if (this.spinning) return 0;
    const refund = this.getTotalBet();
    this.bets.clear();
    this.history.length = 0;
    return refund;
  }

  /**
   * Repeats the previous round's bets if enough chips are available.
   * Returns total deducted amount (or 0 if insufficient chips).
   */
  public rebet(availableChips: number): number {
    if (this.spinning || this.previousRoundBets.length === 0) return 0;
    const needed = this.previousRoundBets.reduce((s, b) => s + b.amount, 0);
    if (availableChips < needed) return 0;

    for (const prev of this.previousRoundBets) {
      const existing = this.bets.get(prev.spot.id);
      if (existing) {
        existing.amount += prev.amount;
      } else {
        this.bets.set(prev.spot.id, { spot: prev.spot, amount: prev.amount });
      }
      this.history.push({ spot: prev.spot, amount: prev.amount });
    }
    return needed;
  }

  /**
   * Doubles every bet currently on the felt if enough chips are available.
   * Returns extra deducted amount (or 0 if insufficient chips).
   */
  public doubleBets(availableChips: number): number {
    if (this.spinning || this.bets.size === 0) return 0;
    const needed = this.getTotalBet();
    if (availableChips < needed) return 0;

    for (const b of this.bets.values()) {
      const added = b.amount;
      b.amount += added;
      this.history.push({ spot: b.spot, amount: added });
    }
    return needed;
  }

  /**
   * Evaluates a given winning number against all active bets.
   */
  public evaluateNumber(winningNumber: number): RouletteSpinResult {
    const pocketIndex = EUROPEAN_WHEEL_ORDER.indexOf(winningNumber);
    const totalStaked = this.getTotalBet();
    let totalPayout = 0;
    const winningBetIds: string[] = [];
    let hitStraight = false;

    for (const b of this.bets.values()) {
      if (b.spot.numbers.includes(winningNumber)) {
        // Total return = stake * (payoutToOne + 1)
        totalPayout += b.amount * (b.spot.payoutToOne + 1);
        winningBetIds.push(b.spot.id);
        if (b.spot.kind === 'straight') {
          hitStraight = true;
        }
      }
    }

    return {
      winningNumber,
      winningColor: getPocketColor(winningNumber),
      pocketIndex: pocketIndex >= 0 ? pocketIndex : 0,
      totalStaked,
      totalPayout,
      netProfit: totalPayout - totalStaked,
      winningBetIds,
      hitStraight,
    };
  }

  /**
   * Locks bets and rolls a European roulette pocket (0..36).
   */
  public startSpin(forcedNumber?: number): RouletteSpinResult | null {
    if (this.spinning || this.bets.size === 0) return null;
    this.spinning = true;

    const winningNumber =
      forcedNumber !== undefined
        ? forcedNumber
        : EUROPEAN_WHEEL_ORDER[Math.floor(Math.random() * EUROPEAN_WHEEL_ORDER.length)];

    const result = this.evaluateNumber(winningNumber);
    this.lastResult = result;

    // Generate & evaluate bets for each occupied NPC chair
    const outsideChoices: Array<'red' | 'black' | 'even' | 'odd' | 'low' | 'high'> = [
      'red',
      'black',
      'even',
      'odd',
      'low',
      'high',
    ];
    for (const npc of this.npcSeats) {
      if (!npc.occupied) {
        npc.bets = [];
        npc.lastStaked = 0;
        npc.lastPayout = 0;
        continue;
      }
      const kind = outsideChoices[Math.floor(Math.random() * outsideChoices.length)];
      const favNum = Math.floor(Math.random() * 37);
      const b1: PlacedBet = { spot: createStandardBetSpot(kind, []), amount: 25 };
      const b2: PlacedBet = { spot: createStandardBetSpot('straight', [favNum]), amount: 5 };
      npc.bets = [b1, b2];
      npc.lastStaked = 30;
      npc.lastPayout = npc.bets.reduce(
        (sum, b) => (b.spot.numbers.includes(winningNumber) ? sum + b.amount * (b.spot.payoutToOne + 1) : sum),
        0
      );
    }

    return result;
  }

  /**
   * Finalizes the round after the 3D ball settles in the winning pocket.
   */
  public completeSpin(): void {
    if (!this.spinning) return;
    this.spinning = false;

    if (this.lastResult) {
      this.recentNumbers.unshift(this.lastResult.winningNumber);
      if (this.recentNumbers.length > 10) {
        this.recentNumbers.pop();
      }
    }

    this.previousRoundBets = this.getBets().map((b) => ({
      spot: b.spot,
      amount: b.amount,
    }));
    this.bets.clear();
    this.history.length = 0;
  }
}
