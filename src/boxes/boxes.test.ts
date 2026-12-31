import { describe, expect, it } from 'vitest';
import {
  BOXES_MIN_BET,
  BoxesEngine,
  computeBoxesMultiplier,
  getTrapLimits,
} from './boxesEngine';

describe('BoxesEngine (Glacial Boxes)', () => {
  it('computes strictly increasing multipliers with 3% house edge', () => {
    const m1 = computeBoxesMultiplier(9, 3, 1);
    const m2 = computeBoxesMultiplier(9, 3, 2);
    const m3 = computeBoxesMultiplier(9, 3, 3);
    const m6 = computeBoxesMultiplier(9, 3, 6);

    expect(m1).toBeGreaterThan(1.0);
    expect(m2).toBeGreaterThan(m1);
    expect(m3).toBeGreaterThan(m2);
    expect(m6).toBeGreaterThan(m3);

    // More traps on same box count yields higher first-step multiplier
    expect(computeBoxesMultiplier(9, 5, 1)).toBeGreaterThan(m1);
  });

  it('seals exact trap and prize counts upfront without reactive changes', () => {
    const engine = new BoxesEngine(() => 0.42);
    engine.setBoxCount(12);
    engine.setTrapCount(4);
    engine.setBet(100, 1000);

    const started = engine.startRound(1000);
    expect(started).toEqual({ cost: 100 });

    const st = engine.getState();
    expect(st.phase).toBe('playing');
    expect(st.boxes).toHaveLength(12);
    expect(st.boxes.filter((b) => b.kind === 'trap')).toHaveLength(4);
    expect(st.boxes.filter((b) => b.kind === 'prize')).toHaveLength(8);
    expect(st.canCashOut).toBe(false);

    // Cannot change box count, trap count, or bet mid-round
    expect(engine.setBoxCount(6)).toBe(false);
    expect(engine.setTrapCount(2)).toBe(false);
    expect(engine.setBet(200, 1000)).toBe(100);
  });

  it('allows Cash Out only after opening at least 1 prize box', () => {
    const engine = new BoxesEngine(() => 0.15);
    engine.setBoxCount(6);
    engine.setTrapCount(2);
    engine.setBet(100, 1000);
    engine.startRound(1000);

    // Cash out blocked before opening any box
    expect(engine.cashOut()).toBeNull();

    const prizeIdx = engine.getState().boxes.find((b) => b.kind === 'prize')!.index;
    const res = engine.openBox(prizeIdx);
    expect(res?.outcome).toBe('prize');
    expect(engine.getState().canCashOut).toBe(true);
    expect(engine.getState().currentPot).toBeGreaterThan(100);

    // Cannot reopen same box
    expect(engine.openBox(prizeIdx)).toBeNull();

    const cash = engine.cashOut();
    expect(cash).not.toBeNull();
    expect(cash!.payout).toBeGreaterThan(100);
    expect(engine.getState().phase).toBe('cashed_out');
    expect(engine.getState().history[0]?.outcome).toBe('cashout');
  });

  it('ends round immediately and zeroes pot when opening a trap box', () => {
    const engine = new BoxesEngine(() => 0.3);
    engine.setBoxCount(9);
    engine.setTrapCount(3);
    engine.setBet(80, 500);
    engine.startRound(500);

    const prizeIdx = engine.getState().boxes.find((b) => b.kind === 'prize')!.index;
    const trapIdx = engine.getState().boxes.find((b) => b.kind === 'trap')!.index;

    expect(engine.openBox(prizeIdx)?.outcome).toBe('prize');
    const bust = engine.openBox(trapIdx);
    expect(bust?.outcome).toBe('trap');
    expect(bust?.currentPot).toBe(0);
    expect(engine.getState().phase).toBe('busted');
    expect(engine.cashOut()).toBeNull();
    expect(engine.getState().history[0]?.outcome).toBe('bust');
  });

  it('auto-clears and pays full pot when all prize boxes are opened', () => {
    const engine = new BoxesEngine(() => 0.5);
    engine.setBoxCount(6);
    engine.setTrapCount(4); // Only 2 safe boxes
    engine.setBet(50, 500);
    engine.startRound(500);

    const safeBoxes = engine.getState().boxes.filter((b) => b.kind === 'prize');
    expect(safeBoxes).toHaveLength(2);

    const r1 = engine.openBox(safeBoxes[0].index);
    expect(r1?.outcome).toBe('prize');
    expect(r1?.payout).toBe(0);

    const r2 = engine.openBox(safeBoxes[1].index);
    expect(r2?.outcome).toBe('cleared');
    expect(r2?.payout).toBeGreaterThan(50);
    expect(engine.getState().phase).toBe('cleared');
    expect(engine.getState().biggestWin).toBe(r2!.payout);
  });

  it('supports quick bet helpers, trap limits, and openRandomBox', () => {
    const engine = new BoxesEngine(() => 0.25);
    expect(getTrapLimits(6)).toEqual({ min: 1, max: 4, defaultTraps: 2 });
    expect(getTrapLimits(9)).toEqual({ min: 1, max: 6, defaultTraps: 3 });
    expect(getTrapLimits(12)).toEqual({ min: 1, max: 9, defaultTraps: 4 });

    engine.setBet(100, 1000);
    expect(engine.adjustBetHalf(1000)).toBe(50);
    expect(engine.adjustBetDouble(1000)).toBe(100);
    expect(engine.setBetMin()).toBe(BOXES_MIN_BET);
    expect(engine.setBetMax(400)).toBe(400);

    // Insufficient chips blocks start
    expect(engine.startRound(100)).toBeNull();

    engine.setBet(50, 500);
    engine.startRound(500);
    const randRes = engine.openRandomBox();
    expect(randRes).not.toBeNull();
    expect(engine.getState().boxes.filter((b) => b.opened)).toHaveLength(1);
  });
});
