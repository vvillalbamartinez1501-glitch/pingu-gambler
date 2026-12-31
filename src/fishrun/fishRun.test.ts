import { describe, expect, it } from 'vitest';
import {
  FISH_RUN_DIFFICULTIES,
  FISH_RUN_TOTAL_STEPS,
  FishRunEngine,
} from './fishRunEngine';

describe('FishRunEngine', () => {
  it('starts a round, advances safe steps, and cashes out accurate payout', () => {
    const engine = new FishRunEngine();
    engine.setBet(50);
    engine.setRisk('normal');

    expect(engine.canCashOut()).toBe(false);
    const start = engine.startRound(500);
    expect(start).toEqual({ cost: 50, bet: 50 });
    expect(engine.isRoundActive()).toBe(true);
    expect(engine.canCashOut()).toBe(false);

    // Force safe rolls (>= 0.22)
    const s1 = engine.advanceStep(0.8);
    expect(s1?.outcome).toBe('safe');
    expect(s1?.step).toBe(1);
    expect(s1?.multiplier).toBe(FISH_RUN_DIFFICULTIES.normal.multipliers[0]);
    expect(engine.canCashOut()).toBe(true);

    const s2 = engine.advanceStep(0.9);
    expect(s2?.outcome).toBe('safe');
    expect(s2?.step).toBe(2);
    expect(s2?.multiplier).toBe(FISH_RUN_DIFFICULTIES.normal.multipliers[1]);

    const cash = engine.cashOut();
    expect(cash).not.toBeNull();
    expect(cash?.step).toBe(2);
    expect(cash?.payout).toBe(Math.round(50 * FISH_RUN_DIFFICULTIES.normal.multipliers[1]));
    expect(engine.isRoundActive()).toBe(false);
    expect(engine.getState().phase).toBe('cashed_out');
    expect(engine.getState().recentResults[0].outcome).toBe('cashed_out');
  });

  it('triggers predator defeat when roll falls under trap probability', () => {
    const engine = new FishRunEngine();
    engine.setBet(100);
    engine.setRisk('voracious');

    expect(engine.startRound(1000)).not.toBeNull();
    const safe = engine.advanceStep(0.95);
    expect(safe?.outcome).toBe('safe');

    // Force trap roll (< 0.34)
    const eaten = engine.advanceStep(0.05);
    expect(eaten?.outcome).toBe('eaten');
    expect(eaten?.payout).toBe(0);
    expect(eaten?.multiplier).toBe(0);
    expect(eaten?.predator).toBe('orca');
    expect(engine.isRoundActive()).toBe(false);
    expect(engine.canCashOut()).toBe(false);
    expect(engine.getState().phase).toBe('eaten');
    expect(engine.getState().lastPayout).toBe(0);
  });

  it('auto-cashes out on reaching the final lane (max win)', () => {
    const engine = new FishRunEngine();
    engine.setBet(10);
    engine.setRisk('calm');
    engine.startRound(100);

    let last = null;
    for (let i = 0; i < FISH_RUN_TOTAL_STEPS; i++) {
      last = engine.advanceStep(0.99);
    }

    expect(last?.outcome).toBe('max_win');
    expect(last?.step).toBe(FISH_RUN_TOTAL_STEPS);
    expect(last?.multiplier).toBe(FISH_RUN_DIFFICULTIES.calm.multipliers[FISH_RUN_TOTAL_STEPS - 1]);
    expect(last?.payout).toBe(Math.round(10 * FISH_RUN_DIFFICULTIES.calm.multipliers[FISH_RUN_TOTAL_STEPS - 1]));
    expect(engine.isRoundActive()).toBe(false);
    expect(engine.getState().phase).toBe('cashed_out');
  });

  it('prevents changing bet or risk mid-round and rejects insufficient chips', () => {
    const engine = new FishRunEngine();
    engine.setBet(250);
    expect(engine.startRound(100)).toBeNull();

    engine.setBet(25);
    expect(engine.startRound(100)).not.toBeNull();
    expect(engine.setRisk('voracious')).toBe(false);
    expect(engine.setBet(100)).toBe(false);
    expect(engine.increaseBet()).toBe(25);
    expect(engine.decreaseBet()).toBe(25);
  });
});
