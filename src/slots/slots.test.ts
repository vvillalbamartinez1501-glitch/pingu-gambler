import { describe, expect, it } from 'vitest';
import { BET_STEPS, SLOT_SYMBOLS, SlotsEngine } from './slotsEngine';

describe('SlotsEngine', () => {
  it('evaluates Jackpot, Big Win, Small Win, and Loss accurately', () => {
    const engine = new SlotsEngine();

    // 3x King Penguin -> Jackpot (x50)
    const jackpot = engine.evaluateIndices([0, 0, 0], 20);
    expect(jackpot.tier).toBe('jackpot');
    expect(jackpot.payout).toBe(1000);
    expect(jackpot.isNearMiss).toBe(true);

    // 3x Crown -> Big Win (x10)
    const big = engine.evaluateIndices([3, 3, 3], 50);
    expect(big.tier).toBe('big');
    expect(big.payout).toBe(500);

    // 2x Goldfish -> Small Win (x1)
    const pair = engine.evaluateIndices([5, 5, 6], 20);
    expect(pair.tier).toBe('small');
    expect(pair.payout).toBe(20);
    expect(pair.isNearMiss).toBe(true);

    // 3 different symbols -> No win
    const miss = engine.evaluateIndices([1, 4, 6], 20);
    expect(miss.tier).toBe('none');
    expect(miss.payout).toBe(0);
    expect(miss.isNearMiss).toBe(false);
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
