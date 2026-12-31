import { describe, expect, it } from 'vitest';
import {
  classifyCrashTier,
  DOLPHIN_MAX_BET,
  DOLPHIN_MIN_BET,
  DolphinCrashEngine,
} from './dolphinCrashEngine';

describe('DolphinCrashEngine', () => {
  it('clamps bet and auto cash-out values safely', () => {
    const engine = new DolphinCrashEngine();
    expect(engine.setBet(1)).toBe(DOLPHIN_MIN_BET);
    expect(engine.setBet(999999)).toBe(DOLPHIN_MAX_BET);
    expect(engine.setBet(200, 120)).toBe(120);

    expect(engine.setAutoCashOutTarget(0.5)).toBe(1.05);
    expect(engine.setAutoCashOutTarget(500)).toBe(100);
    expect(engine.setAutoCashOutTarget(2.345)).toBe(2.35);
  });

  it('grows multiplier continuously and exponentially with clamped deltaTime', () => {
    const engine = new DolphinCrashEngine({
      growthRate: 0.1,
      maxDeltaTime: 0.1,
    });
    engine.setForcedNextCrashPoint(10.0);
    const start = engine.placeBetAndStart(500);
    expect(start).toEqual({ cost: 50, startedImmediately: true });

    // Even if tab was backgrounded for 30s, deltaTime is clamped to 0.1s
    const tickHuge = engine.tick(30);
    expect(tickHuge.state.phase).toBe('running');
    expect(tickHuge.state.elapsedRunTime).toBeCloseTo(0.1, 6);
    expect(tickHuge.state.rawMultiplier).toBeCloseTo(Math.exp(0.01), 6);

    // Advance 5 seconds in 0.1s steps
    for (let i = 0; i < 50; i++) {
      engine.tick(0.1);
    }
    const st = engine.getState();
    expect(st.phase).toBe('running');
    expect(st.multiplier).toBeGreaterThan(1.6);
    expect(st.revealedCrashPoint).toBeNull();
  });

  it('allows manual Cash-Out while letting the dolphin continue until crash', () => {
    const engine = new DolphinCrashEngine({ growthRate: 0.2, maxDeltaTime: 0.1 });
    engine.setBet(100);
    engine.setForcedNextCrashPoint(3.5);
    engine.placeBetAndStart(500);

    // Advance to ~1.82x (t = 3.0s -> e^0.6 = 1.822)
    for (let i = 0; i < 30; i++) {
      engine.tick(0.1);
    }
    const cash = engine.cashOut();
    expect(cash).not.toBeNull();
    expect(cash!.multiplier).toBeGreaterThanOrEqual(1.8);
    expect(cash!.payout).toBe(Math.floor(100 * cash!.multiplier));
    expect(cash!.isAuto).toBe(false);

    // Cannot cash out twice
    expect(engine.cashOut()).toBeNull();
    expect(engine.getState().phase).toBe('running');
    expect(engine.hasUnresolvedBet()).toBe(false);

    // Keep ticking until it hits 3.50x crash
    let crashedEvent = null;
    for (let i = 0; i < 100 && !crashedEvent; i++) {
      const out = engine.tick(0.1);
      if (out.crashed) crashedEvent = out.crashed;
    }
    expect(crashedEvent).not.toBeNull();
    expect(crashedEvent!.crashPoint).toBe(3.5);
    expect(crashedEvent!.lostBet).toBe(0);
    expect(crashedEvent!.hadCashedOut).toBe(true);
    expect(engine.getState().history[0].crashPoint).toBe(3.5);
    expect(engine.getState().history[0].cashedOutAt).toBe(cash!.multiplier);
  });

  it('triggers Auto Cash-Out at the exact configured target if below crash point', () => {
    const engine = new DolphinCrashEngine({ growthRate: 0.25, maxDeltaTime: 0.1 });
    engine.setBet(200);
    engine.setAutoCashOutEnabled(true);
    engine.setAutoCashOutTarget(2.0);
    engine.setForcedNextCrashPoint(4.0);
    engine.placeBetAndStart(1000);

    let autoRes = null;
    for (let i = 0; i < 60 && !autoRes; i++) {
      const out = engine.tick(0.1);
      if (out.autoCashOut) autoRes = out.autoCashOut;
    }
    expect(autoRes).not.toBeNull();
    expect(autoRes!.isAuto).toBe(true);
    expect(autoRes!.multiplier).toBe(2.0);
    expect(autoRes!.payout).toBe(400);
    expect(engine.getState().phase).toBe('running');
  });

  it('loses the bet when crash occurs before Auto Cash-Out target', () => {
    const engine = new DolphinCrashEngine({ growthRate: 0.25, maxDeltaTime: 0.1 });
    engine.setBet(150);
    engine.setAutoCashOutEnabled(true);
    engine.setAutoCashOutTarget(3.0);
    engine.setForcedNextCrashPoint(1.4);
    engine.placeBetAndStart(1000);

    let crashed = null;
    let autoRes = null;
    for (let i = 0; i < 40 && !crashed; i++) {
      const out = engine.tick(0.1);
      if (out.autoCashOut) autoRes = out.autoCashOut;
      if (out.crashed) crashed = out.crashed;
    }
    expect(autoRes).toBeNull();
    expect(crashed).not.toBeNull();
    expect(crashed!.crashPoint).toBe(1.4);
    expect(crashed!.lostBet).toBe(150);
    expect(crashed!.hadCashedOut).toBe(false);
  });

  it('handles instant 1.00x crash and returns to betting after freeze', () => {
    const engine = new DolphinCrashEngine({
      crashFreezeDuration: 0.5,
      bettingDuration: 3.0,
      maxDeltaTime: 0.1,
    });
    engine.setBet(50);
    engine.setForcedNextCrashPoint(1.0);
    engine.placeBetAndStart(500);

    const out = engine.tick(0.05);
    expect(out.crashed).not.toBeNull();
    expect(out.crashed!.crashPoint).toBe(1.0);
    expect(out.crashed!.lostBet).toBe(50);
    expect(out.state.phase).toBe('crashed');

    let returned = false;
    for (let i = 0; i < 10 && !returned; i++) {
      const t = engine.tick(0.1);
      if (t.returnedToBetting) returned = true;
    }
    expect(returned).toBe(true);
    expect(engine.getState().phase).toBe('betting');
    expect(engine.getState().countdownRemaining).toBe(3.0);
  });

  it('classifies crash history tiers accurately', () => {
    expect(classifyCrashTier(1.0)).toBe('low');
    expect(classifyCrashTier(1.49)).toBe('low');
    expect(classifyCrashTier(1.5)).toBe('mid');
    expect(classifyCrashTier(2.99)).toBe('mid');
    expect(classifyCrashTier(3.0)).toBe('high');
    expect(classifyCrashTier(9.99)).toBe('high');
    expect(classifyCrashTier(10.0)).toBe('mega');
  });

  it('produces fair crash points across RNG spectrum', () => {
    let idx = 0;
    const samples = [0.01, 0.25, 0.5, 0.8, 0.99];
    const engine = new DolphinCrashEngine({
      houseEdge: 0.04,
      rng: () => samples[idx++ % samples.length],
    });

    expect(engine.generateCrashPoint()).toBe(1.0); // u < 0.04
    expect(engine.generateCrashPoint()).toBe(1.28); // 0.96 / 0.75
    expect(engine.generateCrashPoint()).toBe(1.92); // 0.96 / 0.50
    expect(engine.generateCrashPoint()).toBe(4.8); // 0.96 / 0.20
    expect(engine.generateCrashPoint()).toBe(96.0); // 0.96 / 0.01
  });
});
