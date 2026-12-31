import { describe, expect, it } from 'vitest';
import {
  PRECISION_MIN_BET,
  PRECISION_RINGS,
  PrecisionTargetEngine,
  TARGET_RADIUS_CM,
  computeNormalizedDistance,
  evaluatePrecisionRing,
  formatDistanceCm,
} from './precisionTargetEngine';

describe('PrecisionTargetEngine (Glacial Golf & Darts)', () => {
  it('evaluates concentric multiplier rings accurately from center to miss', () => {
    expect(evaluatePrecisionRing(0).multiplier).toBe(15);
    expect(evaluatePrecisionRing(0.08).id).toBe('bullseye');
    expect(evaluatePrecisionRing(0.18).multiplier).toBe(5);
    expect(evaluatePrecisionRing(0.35).multiplier).toBe(2.5);
    expect(evaluatePrecisionRing(0.55).multiplier).toBe(1.2);
    expect(evaluatePrecisionRing(0.85).multiplier).toBe(0.5);
    expect(evaluatePrecisionRing(1.05).multiplier).toBe(0);
    expect(evaluatePrecisionRing(1.05).id).toBe('miss');
  });

  it('computes Euclidean normalized distance and physical cm formatting', () => {
    expect(computeNormalizedDistance(0.3, 0.4)).toBeCloseTo(0.5, 6);
    expect(formatDistanceCm(0.05, 'golf')).toContain('¡En el hoyo!');
    expect(formatDistanceCm(0.05, 'darts')).toContain("¡Bull's-eye!");
    expect(formatDistanceCm(0.5, 'golf')).toBe(`${(0.5 * TARGET_RADIUS_CM).toFixed(1)} cm del hoyo`);
    expect(formatDistanceCm(0.5, 'darts')).toBe(`${(0.5 * TARGET_RADIUS_CM).toFixed(1)} cm del centro`);
  });

  it('pays 15x on exact center shot with wind disabled', () => {
    // Deterministic rng returning 0 -> zero dispersion
    const engine = new PrecisionTargetEngine(() => 0);
    engine.setWindEnabled(false);
    engine.setMode('golf');
    engine.setBet(100);

    const started = engine.startRound(1000);
    expect(started).not.toBeNull();
    expect(started?.totalCost).toBe(100);

    const res = engine.resolveShot({ aimX: 0, power: 0.5, idealPower: 0.5 });
    expect(res).not.toBeNull();
    expect(res!.normalizedDistance).toBe(0);
    expect(res!.multiplier).toBe(15);
    expect(res!.payout).toBe(1500);
    expect(engine.isRoundActive()).toBe(false);
  });

  it('pays 0x on far off-target shot', () => {
    const engine = new PrecisionTargetEngine(() => 0);
    engine.setWindEnabled(false);
    engine.setMode('darts');
    engine.setBet(50);

    expect(engine.startRound(500)).not.toBeNull();
    const res = engine.resolveShot({ aimX: 1, aimY: 1, power: 1.0, idealPower: 0.5 });
    expect(res).not.toBeNull();
    expect(res!.multiplier).toBe(0);
    expect(res!.payout).toBe(0);
    expect(res!.ring.id).toBe('miss');
  });

  it('supports 3-shot rounds, upfront cost validation, and locks mode/bet during round', () => {
    const engine = new PrecisionTargetEngine(() => 0);
    engine.setWindEnabled(false);
    engine.setShotsPerRound(3);
    engine.setBet(40);

    // Insufficient chips for 3 * 40 = 120
    expect(engine.startRound(100)).toBeNull();

    const started = engine.startRound(500);
    expect(started?.totalCost).toBe(120);
    expect(engine.isRoundActive()).toBe(true);

    // Mode and shot count cannot change mid-round
    expect(engine.setMode('darts')).toBe(false);
    expect(engine.setShotsPerRound(1)).toBe(false);

    const s1 = engine.resolveShot({ aimX: 0, power: 0.5 });
    expect(s1?.shotNumber).toBe(1);
    expect(engine.getState().shotsRemaining).toBe(2);

    const s2 = engine.resolveShot({ aimX: 0.2, power: 0.5 });
    expect(s2?.shotNumber).toBe(2);
    expect(engine.getState().shotsRemaining).toBe(1);

    const s3 = engine.resolveShot({ aimX: 0.5, power: 0.5 });
    expect(s3?.shotNumber).toBe(3);
    expect(engine.isRoundActive()).toBe(false);
    expect(engine.getState().roundTotalPayout).toBe(
      (s1?.payout ?? 0) + (s2?.payout ?? 0) + (s3?.payout ?? 0)
    );
  });

  it('enforces bet quick helpers (Min, 1/2, 2x, Max)', () => {
    const engine = new PrecisionTargetEngine(() => 0.5);
    engine.setBet(100);
    engine.halveBet();
    expect(engine.getBet()).toBe(50);
    engine.doubleBet();
    expect(engine.getBet()).toBe(100);
    engine.setMinBet();
    expect(engine.getBet()).toBe(PRECISION_MIN_BET);
    engine.setShotsPerRound(3);
    engine.setMaxBet(300);
    expect(engine.getBet()).toBe(100);
    expect(PRECISION_RINGS[0].multiplier).toBe(15);
  });
});
