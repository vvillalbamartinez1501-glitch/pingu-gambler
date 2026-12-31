import { describe, expect, it } from 'vitest';
import {
  calculateMultiplier,
  calculateWinChance,
  clampTarget,
  DICE_MAX_TARGET,
  DICE_MIN_BET,
  DICE_MIN_TARGET,
  DiceEngine,
  evaluateDiceRoll,
} from './diceEngine';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('DiceEngine ("Glacial Dice")', () => {
  it('clamps target safely within [2.00, 98.00] and avoids invalid extremes', () => {
    expect(clampTarget(-10)).toBe(DICE_MIN_TARGET);
    expect(clampTarget(0)).toBe(DICE_MIN_TARGET);
    expect(clampTarget(1.5)).toBe(DICE_MIN_TARGET);
    expect(clampTarget(99.5)).toBe(DICE_MAX_TARGET);
    expect(clampTarget(120)).toBe(DICE_MAX_TARGET);
    expect(clampTarget(Number.NaN)).toBe(50);
    expect(clampTarget(50.256)).toBe(50.26);
  });

  it('computes accurate winChance and multiplier with configurable house edge', () => {
    expect(calculateWinChance('over', 50)).toBe(50);
    expect(calculateWinChance('under', 50)).toBe(50);
    expect(calculateWinChance('over', 75)).toBe(25);
    expect(calculateWinChance('under', 25)).toBe(25);

    // 1% house edge -> 99 / winChance
    expect(calculateMultiplier(50, 0.01)).toBe(1.98);
    expect(calculateMultiplier(25, 0.01)).toBe(3.96);
    expect(calculateMultiplier(2, 0.01)).toBe(49.5);

    // 2% house edge -> 98 / winChance
    expect(calculateMultiplier(50, 0.02)).toBe(1.96);
    expect(calculateMultiplier(98, 0.02)).toBe(1);
  });

  it('evaluates Roll Over and Roll Under strictly at the boundary', () => {
    expect(evaluateDiceRoll(50.01, 'over', 50)).toBe(true);
    expect(evaluateDiceRoll(50.0, 'over', 50)).toBe(false);
    expect(evaluateDiceRoll(49.99, 'over', 50)).toBe(false);

    expect(evaluateDiceRoll(49.99, 'under', 50)).toBe(true);
    expect(evaluateDiceRoll(50.0, 'under', 50)).toBe(false);
    expect(evaluateDiceRoll(50.01, 'under', 50)).toBe(false);
  });

  it('rejects rolls when balance is insufficient and handles quick bet adjustments', () => {
    const engine = new DiceEngine(0.01);
    engine.setBet(100);
    expect(engine.roll(50)).toBeNull();

    engine.halfBet();
    expect(engine.getBet()).toBe(50);
    engine.doubleBet(80);
    expect(engine.getBet()).toBe(80);
    engine.setMinBet();
    expect(engine.getBet()).toBe(DICE_MIN_BET);
    engine.setMaxBet(420);
    expect(engine.getBet()).toBe(420);
  });

  it('resolves winning and losing rolls with exact payouts and records history', () => {
    const engine = new DiceEngine(0.01);
    engine.setCondition('over');
    engine.setTarget(50);
    engine.setBet(100);

    const winRes = engine.roll(1000, () => 0.7534);
    expect(winRes).not.toBeNull();
    expect(winRes!.roll).toBe(75.34);
    expect(winRes!.won).toBe(true);
    expect(winRes!.payoutMultiplier).toBe(1.98);
    expect(winRes!.payout).toBe(198);
    expect(winRes!.netProfit).toBe(98);

    const loseRes = engine.roll(1000, () => 0.2512);
    expect(loseRes).not.toBeNull();
    expect(loseRes!.roll).toBe(25.12);
    expect(loseRes!.won).toBe(false);
    expect(loseRes!.payout).toBe(0);
    expect(loseRes!.netProfit).toBe(-100);

    expect(engine.getHistory()).toHaveLength(2);
    expect(engine.getLastResult()?.roll).toBe(25.12);
  });

  it('maintains expected RTP (~99% with 1% house edge) over a large sample', () => {
    const engine = new DiceEngine(0.01);
    engine.setCondition('under');
    engine.setTarget(40);
    engine.setBet(100);

    const rng = makeSeededRng(20261231);
    const samples = 10000;
    for (let i = 0; i < samples; i++) {
      engine.roll(100000, rng);
    }

    const stats = engine.getStats();
    const rtp = stats.totalReturned / stats.totalWagered;
    expect(stats.totalRolls).toBe(samples);
    expect(rtp).toBeGreaterThan(0.94);
    expect(rtp).toBeLessThan(1.04);
  });
});
