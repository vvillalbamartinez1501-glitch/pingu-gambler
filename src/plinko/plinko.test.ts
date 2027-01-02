import { describe, expect, it } from 'vitest';
import {
  PLINKO_MULTIPLIERS,
  PLINKO_ROW_OPTIONS,
  PlinkoEngine,
  PlinkoRisk,
} from './plinkoEngine';

describe('PlinkoEngine', () => {
  it('has symmetric multiplier tables with rows + 1 slots for every risk and row count', () => {
    const risks: PlinkoRisk[] = ['low', 'medium', 'high'];
    for (const rows of PLINKO_ROW_OPTIONS) {
      for (const risk of risks) {
        const table = PLINKO_MULTIPLIERS[rows][risk];
        expect(table).toHaveLength(rows + 1);
        for (let i = 0; i < table.length; i++) {
          expect(table[i]).toBe(table[table.length - 1 - i]);
        }
      }
    }
  });

  it('supports simultaneous balls, locks risk/rows mid-flight, and lands cleanly without tunneling', () => {
    const engine = new PlinkoEngine();
    expect(engine.getBet()).toBe(20);
    expect(engine.getRows()).toBe(12);

    // Insufficient balance blocked
    expect(engine.dropBall(10)).toBeNull();

    // Launch 3 simultaneous balls
    expect(engine.dropBall(100, -0.1)).not.toBeNull();
    expect(engine.dropBall(80, 0)).not.toBeNull();
    expect(engine.dropBall(60, 0.1)).not.toBeNull();
    expect(engine.getActiveBalls()).toHaveLength(3);

    // Risk & rows locked while balls are falling
    expect(engine.setRisk('high')).toBe(false);
    expect(engine.setRows(16)).toBe(false);

    let totalPegHits = 0;
    const allLandings = [];
    for (let frame = 0; frame < 600 && engine.hasActiveBalls(); frame++) {
      const out = engine.step(1 / 60);
      totalPegHits += out.pegHits.length;
      allLandings.push(...out.landings);
    }

    expect(engine.hasActiveBalls()).toBe(false);
    expect(allLandings).toHaveLength(3);
    expect(totalPegHits).toBeGreaterThan(10);

    for (const landing of allLandings) {
      expect(landing.slotIndex).toBeGreaterThanOrEqual(0);
      expect(landing.slotIndex).toBeLessThanOrEqual(12);
      expect(landing.payout).toBe(Math.round(landing.bet * landing.multiplier));
    }

    // Unlocked again after balls land
    expect(engine.setRisk('high')).toBe(true);
    expect(engine.setRows(16)).toBe(true);
    expect(engine.getMultipliers()).toHaveLength(17);
  });

  it('resolves ball-to-ball collisions and keeps dense drops stable across all row counts', () => {
    for (const rows of PLINKO_ROW_OPTIONS) {
      const engine = new PlinkoEngine();
      engine.setRows(rows);

      // Drop 20 balls in tight succession near the center so they collide mid-flight
      const totalBalls = 20;
      let launched = 0;
      let totalBallHits = 0;
      const landings = [];

      let allFinite = true;
      for (let frame = 0; frame < 900 && (launched < totalBalls || engine.hasActiveBalls()); frame++) {
        if (launched < totalBalls && frame % 2 === 0) {
          const res = engine.dropBall(1000, ((launched % 3) - 1) * 0.02);
          if (!res) throw new Error('Expected ball drop to succeed');
          launched++;
        }

        const out = engine.step(1 / 60);
        totalBallHits += out.ballHits;
        landings.push(...out.landings);

        for (const ball of engine.getActiveBalls()) {
          if (
            !Number.isFinite(ball.x) ||
            !Number.isFinite(ball.y) ||
            !Number.isFinite(ball.vx) ||
            !Number.isFinite(ball.vy)
          ) {
            allFinite = false;
          }
        }
      }

      expect(allFinite).toBe(true);

      expect(engine.hasActiveBalls()).toBe(false);
      expect(landings).toHaveLength(totalBalls);
      expect(totalBallHits).toBeGreaterThan(0);

      for (const landing of landings) {
        expect(landing.slotIndex).toBeGreaterThanOrEqual(0);
        expect(landing.slotIndex).toBeLessThanOrEqual(rows);
      }
    }
  });
});
