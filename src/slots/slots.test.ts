import { describe, expect, it } from 'vitest';
import {
  BET_STEPS,
  REEL_STRIPS,
  SLOT_SYMBOLS,
  SlotsEngine,
  buildGridIndicesFromMiddle,
  getSlotPaytable,
} from './slotsEngine';

describe('SlotsEngine (3x3 middle-row)', () => {
  it('evaluates 3-of-a-kind on the middle row and ignores pairs or misses', () => {
    const engine = new SlotsEngine();

    // 3x King Penguin on middle row -> Jackpot (x100)
    const jackpot = engine.evaluateIndices([0, 0, 0], 20);
    expect(jackpot.tier).toBe('jackpot');
    expect(jackpot.payout).toBe(2000);
    expect(jackpot.isNearMiss).toBe(true);
    expect(jackpot.grid).toHaveLength(3);
    expect(jackpot.grid[1].map((s) => s.id)).toEqual([
      'king_penguin',
      'king_penguin',
      'king_penguin',
    ]);

    // 3x Crown on middle row -> Big Win (x20)
    const big = engine.evaluateIndices([3, 3, 3], 50);
    expect(big.tier).toBe('big');
    expect(big.payout).toBe(1000);

    // 3x Snowflake on middle row -> Small Win (x5)
    const small = engine.evaluateIndices([6, 6, 6], 20);
    expect(small.tier).toBe('small');
    expect(small.payout).toBe(100);

    // 2x Goldfish on middle row -> No win (only 3-of-a-kind pays)
    const pair = engine.evaluateIndices([5, 5, 6], 20);
    expect(pair.tier).toBe('none');
    expect(pair.payout).toBe(0);
    expect(pair.isNearMiss).toBe(true);

    // 3 different symbols -> No win
    const miss = engine.evaluateIndices([1, 4, 6], 20);
    expect(miss.tier).toBe('none');
    expect(miss.payout).toBe(0);
    expect(miss.isNearMiss).toBe(false);
  });

  it('counts ONLY the middle row even when top and bottom rows have 3 matching symbols', () => {
    const engine = new SlotsEngine();

    // Top row = 3x King Penguin, Bottom row = 3x Diamond, Middle row = no match
    const outcome = engine.evaluateGrid(
      [
        [0, 0, 0],
        [1, 4, 6],
        [1, 1, 1],
      ],
      50
    );
    expect(outcome.tier).toBe('none');
    expect(outcome.payout).toBe(0);
    expect(outcome.multiplier).toBe(0);

    // Distinct reel strips ensure a middle-row win produces non-identical top/bottom rows
    const gridIndices = buildGridIndicesFromMiddle([0, 0, 0]);
    expect(gridIndices[1]).toEqual([0, 0, 0]);
    expect(new Set(gridIndices[0]).size).toBe(3);
    expect(new Set(gridIndices[2]).size).toBe(3);
    expect(REEL_STRIPS).toHaveLength(3);
  });

  it('computes exact 3-of-a-kind money payouts for every symbol in the paytable guide', () => {
    const engine = new SlotsEngine();
    const bet = 50;
    const paytable = getSlotPaytable(bet);

    expect(paytable).toHaveLength(SLOT_SYMBOLS.length);
    for (const entry of paytable) {
      expect(entry.multiplier).toBe(entry.symbol.payout3);
      expect(entry.payout).toBe(bet * entry.symbol.payout3);
    }

    // Default engine bet is 20 -> King Penguin x100 = 2000
    const defaultPaytable = engine.getPaytable();
    expect(defaultPaytable[0].payout).toBe(20 * SLOT_SYMBOLS[0].payout3);
  });

  it('locks input while spinning and respects available chips and bet limits', () => {
    const engine = new SlotsEngine();
    expect(engine.getBet()).toBe(20);

    // Cannot spin with insufficient chips
    expect(engine.startSpin(10)).toBeNull();
    expect(engine.isSpinning()).toBe(false);

    // Valid spin locks engine until completeSpin()
    const outcome = engine.startSpin(100);
    expect(outcome).not.toBeNull();
    expect(outcome!.grid).toHaveLength(3);
    expect(engine.isSpinning()).toBe(true);
    expect(engine.startSpin(100)).toBeNull(); // blocked while spinning

    // Bet cannot change while spinning
    expect(engine.increaseBet()).toBe(20);

    engine.completeSpin();
    expect(engine.isSpinning()).toBe(false);

    // Bet steps clamp cleanly
    for (let i = 0; i < 10; i++) engine.increaseBet();
    expect(engine.getBet()).toBe(BET_STEPS[BET_STEPS.length - 1]);
    for (let i = 0; i < 10; i++) engine.decreaseBet();
    expect(engine.getBet()).toBe(BET_STEPS[0]);
    expect(SLOT_SYMBOLS).toHaveLength(7);
  });
});
