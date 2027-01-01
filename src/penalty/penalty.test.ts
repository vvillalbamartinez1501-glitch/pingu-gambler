import { describe, expect, it } from 'vitest';
import {
  PENALTY_MAX_BET,
  PENALTY_MAX_GOALS,
  PENALTY_MIN_BET,
  PENALTY_MULTIPLIERS,
  PenaltyEngine,
  computePenaltyPayout,
  getMultiplierForGoals,
} from './penaltyEngine';

function sequenceRng(values: number[]): () => number {
  let idx = 0;
  return () => {
    const v = values[idx % values.length];
    idx++;
    return v;
  };
}

describe('PenaltyEngine (Glacial Penalties)', () => {
  it('supports bet sizing helpers (1/2, 2x, Min, Max, +/-) within bounds', () => {
    const engine = new PenaltyEngine();
    expect(engine.getBet()).toBe(50);

    expect(engine.doubleBet(1000)).toBe(100);
    expect(engine.halfBet()).toBe(50);
    expect(engine.setMinBet()).toBe(PENALTY_MIN_BET);
    expect(engine.setMaxBet(750)).toBe(750);
    expect(engine.setMaxBet(99999)).toBe(PENALTY_MAX_BET);
    expect(engine.decreaseBet()).toBe(1000);
    expect(engine.increaseBet(5000)).toBe(2000);
  });

  it('starts a round, progresses multipliers on consecutive goals, and settles Cash Out accurately', () => {
    // Roll 0.1 -> goal (< 0.66), next roll 0.5 -> keeper dives elsewhere
    const engine = new PenaltyEngine(sequenceRng([0.1, 0.5]));
    engine.setBet(100);

    const start = engine.startRound(500);
    expect(start).toEqual({ bet: 100 });
    expect(engine.canCashOut()).toBe(false);

    const shot1 = engine.shootImmediate('top-left');
    expect(shot1?.outcome).toBe('goal');
    expect(shot1?.keeperZone).not.toBe('top-left');
    expect(shot1?.goalsAfter).toBe(1);
    expect(shot1?.multiplierAfter).toBe(PENALTY_MULTIPLIERS[0]);
    expect(engine.canCashOut()).toBe(true);

    const shot2 = engine.shootImmediate('bottom-right');
    expect(shot2?.outcome).toBe('goal');
    expect(shot2?.goalsAfter).toBe(2);
    expect(shot2?.multiplierAfter).toBe(PENALTY_MULTIPLIERS[1]);

    const cash = engine.cashOut();
    expect(cash).not.toBeNull();
    expect(cash!.goals).toBe(2);
    expect(cash!.multiplier).toBe(PENALTY_MULTIPLIERS[1]);
    expect(cash!.payout).toBe(Math.floor(100 * PENALTY_MULTIPLIERS[1]));
    expect(engine.getState().phase).toBe('cashed_out');
    expect(engine.canCashOut()).toBe(false);
    expect(engine.isRoundActive()).toBe(false);
  });

  it('handles goalkeeper save (keeper dives to chosen zone) and resets pot', () => {
    // Roll 0.85 -> miss (>= 0.66), second roll 0.5 -> saved (>= woodwork share 0.2)
    const engine = new PenaltyEngine(sequenceRng([0.85, 0.5]));
    engine.setBet(100);
    engine.startRound(1000);

    const shot = engine.shootImmediate('center');
    expect(shot?.outcome).toBe('saved');
    expect(shot?.keeperZone).toBe('center');
    expect(shot?.goalsAfter).toBe(0);
    expect(shot?.potentialPayout).toBe(0);

    const state = engine.getState();
    expect(state.phase).toBe('lost');
    expect(state.goals).toBe(0);
    expect(state.activeBet).toBe(0);
    expect(state.canCashOut).toBe(false);
  });

  it('handles woodwork/post miss when miss roll falls in woodwork share', () => {
    // Roll 0.9 -> miss, second roll 0.05 -> post (< 0.2), third roll 0.2 -> keeper zone
    const engine = new PenaltyEngine(sequenceRng([0.9, 0.05, 0.2]));
    engine.setBet(50);
    engine.startRound(200);

    const shot = engine.shootImmediate('top-right');
    expect(shot?.outcome).toBe('post');
    expect(shot?.keeperZone).not.toBe('top-right');
    expect(engine.getState().phase).toBe('lost');
  });

  it('auto-cashes out at max consecutive goals', () => {
    const engine = new PenaltyEngine(sequenceRng([0.1, 0.4]));
    engine.setBet(100);
    engine.startRound(1000);

    let last = null;
    for (let i = 0; i < PENALTY_MAX_GOALS; i++) {
      last = engine.shootImmediate('top-left');
    }

    expect(last?.outcome).toBe('goal');
    expect(last?.goalsAfter).toBe(PENALTY_MAX_GOALS);
    expect(last?.autoCashedOut).toBe(true);
    expect(last?.payoutAwarded).toBe(
      computePenaltyPayout(100, getMultiplierForGoals(PENALTY_MAX_GOALS))
    );
    expect(engine.getState().phase).toBe('cashed_out');
    expect(engine.isRoundActive()).toBe(false);
  });

  it('refuses starting a round with insufficient chips or double-starting', () => {
    const engine = new PenaltyEngine();
    engine.setBet(200);
    expect(engine.startRound(150)).toBeNull();
    expect(engine.startRound(200)).toEqual({ bet: 200 });
    expect(engine.startRound(500)).toBeNull();
  });
});
