import { describe, expect, it } from 'vitest';
import {
  buildPolarTowerMultiplierTable,
  calculatePolarTowerMultiplier,
  generateFloorTraps,
  POLAR_TOWER_COLUMNS,
  POLAR_TOWER_DIFFICULTIES,
  PolarTowerEngine,
} from './polarTowerEngine';

describe('PolarTowerEngine', () => {
  it('computes strictly increasing multipliers with house edge across all 3 difficulties', () => {
    for (const diff of ['calm', 'normal', 'extreme'] as const) {
      const table = buildPolarTowerMultiplierTable(9, diff, 0.015);
      expect(table).toHaveLength(9);
      expect(table[0]).toBeGreaterThan(1.0);
      for (let i = 1; i < table.length; i++) {
        expect(table[i]).toBeGreaterThan(table[i - 1]);
      }
    }

    // Normal: (4/2)^1 * 0.985 = 1.97, (4/2)^2 * 0.985 = 3.94
    expect(calculatePolarTowerMultiplier(1, 2, 0.015)).toBe(1.97);
    expect(calculatePolarTowerMultiplier(2, 2, 0.015)).toBe(3.94);

    // Calm < Normal < Extreme at every floor
    const calm = buildPolarTowerMultiplierTable(9, 'calm');
    const normal = buildPolarTowerMultiplierTable(9, 'normal');
    const extreme = buildPolarTowerMultiplierTable(9, 'extreme');
    for (let i = 0; i < 9; i++) {
      expect(calm[i]).toBeLessThan(normal[i]);
      expect(normal[i]).toBeLessThan(extreme[i]);
    }
  });

  it('generates exact trap counts per floor on a 4-column tower', () => {
    for (const diff of ['calm', 'normal', 'extreme'] as const) {
      const cfg = POLAR_TOWER_DIFFICULTIES[diff];
      const traps = generateFloorTraps(cfg.trapsPerFloor, POLAR_TOWER_COLUMNS);
      expect(traps.size).toBe(cfg.trapsPerFloor);
      for (const col of traps) {
        expect(col).toBeGreaterThanOrEqual(0);
        expect(col).toBeLessThan(POLAR_TOWER_COLUMNS);
      }
    }
  });

  it('supports climbing safe tiles and cashing out after at least 1 floor', () => {
    // Deterministic rng returning 0 always puts traps at lowest indices [0..traps-1]
    const engine = new PolarTowerEngine({
      floors: 6,
      difficulty: 'normal', // 2 traps (cols 0,1), 2 safe (cols 2,3)
      rng: () => 0,
    });

    engine.setBet(100, 1000);
    const start = engine.startRound(1000);
    expect(start).toEqual({ cost: 100 });
    expect(engine.canCashOut()).toBe(false);
    expect(engine.cashOut()).toBeNull();

    // Rejects picking floor 1 before floor 0
    expect(engine.selectTile(1, 2)).toBeNull();

    // Floor 0 safe pick (col 2)
    const r0 = engine.selectTile(0, 2);
    expect(r0?.outcome).toBe('safe');
    expect(r0?.climbedFloors).toBe(1);
    expect(r0?.multiplier).toBe(1.97);
    expect(engine.canCashOut()).toBe(true);

    // Floor 1 safe pick (col 3)
    const r1 = engine.selectTile(1, 3);
    expect(r1?.outcome).toBe('safe');
    expect(r1?.climbedFloors).toBe(2);
    expect(r1?.multiplier).toBe(3.94);

    // Cash out -> floor(100 * 3.94) = 394
    const cash = engine.cashOut();
    expect(cash).toEqual({
      payout: 394,
      bet: 100,
      profit: 294,
      multiplier: 3.94,
      climbedFloors: 2,
    });
    expect(engine.getPhase()).toBe('cashed_out');
    expect(engine.isRoundActive()).toBe(false);

    // Remaining tiles should be revealed
    const st = engine.getState();
    for (const row of st.grid) {
      for (const tile of row) {
        expect(tile.state).not.toBe('locked');
        expect(tile.state).not.toBe('active');
      }
    }
  });

  it('triggers polar bear trap loss, forfeits winnings, and reveals the whole tower', () => {
    const engine = new PolarTowerEngine({
      floors: 5,
      difficulty: 'calm', // 1 trap (col 0), 3 safe (cols 1,2,3)
      rng: () => 0,
    });

    engine.setBet(50, 500);
    engine.startRound(500);

    // Climb floor 0 safely
    const safe = engine.selectTile(0, 1);
    expect(safe?.outcome).toBe('safe');
    expect(engine.hasAccumulatedWinnings()).toBe(true);

    // Step on trap at floor 1, col 0
    const trap = engine.selectTile(1, 0);
    expect(trap?.outcome).toBe('trap');
    expect(trap?.payout).toBe(0);
    expect(engine.getPhase()).toBe('lost');
    expect(engine.canCashOut()).toBe(false);

    const state = engine.getState();
    expect(state.triggeredTile).toEqual({ floor: 1, col: 0 });
    expect(state.grid[1][0].state).toBe('trap_triggered');
    expect(state.grid[2][0].state).toBe('trap_revealed');
    expect(state.grid[2][1].state).toBe('safe_unopened');
  });

  it('auto-cashes out with full summit prize when clearing the top floor', () => {
    const engine = new PolarTowerEngine({
      floors: 4,
      difficulty: 'extreme', // 3 traps (cols 0,1,2), 1 safe (col 3)
      rng: () => 0,
    });

    engine.setBet(20, 500);
    engine.startRound(500);

    for (let f = 0; f < 3; f++) {
      const res = engine.selectTile(f, 3);
      expect(res?.outcome).toBe('safe');
      expect(res?.reachedSummit).toBe(false);
    }

    const summit = engine.selectTile(3, 3);
    expect(summit?.outcome).toBe('safe');
    expect(summit?.reachedSummit).toBe(true);
    expect(engine.getPhase()).toBe('summit');

    const expectedMult = calculatePolarTowerMultiplier(4, 1, 0.015);
    expect(summit?.multiplier).toBe(expectedMult);
    expect(summit?.payout).toBe(Math.floor(20 * expectedMult));
  });

  it('clamps bets with Min, 1/2, 2x, Max and rejects starting with insufficient funds', () => {
    const engine = new PolarTowerEngine();
    engine.setBet(100, 500);
    expect(engine.halveBet(500)).toBe(50);
    expect(engine.doubleBet(500)).toBe(100);
    expect(engine.setMaxBet(320)).toBe(320);
    expect(engine.setMinBet()).toBe(10);

    engine.setBet(200, 500);
    expect(engine.startRound(150)).toBeNull();
  });
});
