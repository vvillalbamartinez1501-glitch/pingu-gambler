import { describe, expect, it } from 'vitest';
import {
  calculateMinesMultiplier,
  generateMineIndices,
  MINES_DEFAULT_HOUSE_EDGE,
  MINES_TOTAL_TILES,
  MinesEngine,
} from './minesEngine';

describe('MinesEngine (Glacial Mines)', () => {
  it('calculates combinatorial multipliers accurately with house edge', () => {
    // 0 revealed -> 1x
    expect(calculateMinesMultiplier(25, 5, 0)).toBe(1);

    // 1 safe pick with 5 mines on 25 tiles: fair = 25/20 = 1.25; with 1.5% edge -> 1.23125 -> 1.23
    expect(calculateMinesMultiplier(25, 5, 1, 0.015)).toBe(1.23);

    // 1 safe pick with 24 mines on 25 tiles: fair = 25/1 = 25; with 1.5% edge -> 24.625 -> 24.62
    expect(calculateMinesMultiplier(25, 24, 1, 0.015)).toBe(24.62);

    // Strictly increasing as more safe tiles are revealed
    let prev = 1;
    for (let k = 1; k <= 20; k++) {
      const m = calculateMinesMultiplier(25, 5, k, MINES_DEFAULT_HOUSE_EDGE);
      expect(m).toBeGreaterThan(prev);
      prev = m;
    }
  });

  it('generates exact number of unique mines within valid bounds', () => {
    for (const count of [1, 3, 12, 24]) {
      const mines = generateMineIndices(MINES_TOTAL_TILES, count);
      expect(mines.size).toBe(count);
      for (const idx of mines) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(MINES_TOTAL_TILES);
      }
    }
  });

  it('runs a full round with safe reveals, cash out, and reveals remaining board', () => {
    // Deterministic RNG that always returns 0 -> Fisher-Yates places mines at indices 0, 1, 2
    const engine = new MinesEngine({ rng: () => 0 });
    engine.setBet(100, 1000);
    engine.setMinesCount(3);

    const start = engine.startRound(1000);
    expect(start).toEqual({ cost: 100 });
    expect(engine.isRoundActive()).toBe(true);
    expect(engine.canCashOut()).toBe(false);

    // Tile 3 and 4 are safe
    const r1 = engine.revealTile(3);
    expect(r1?.outcome).toBe('safe');
    expect(r1?.revealedCount).toBe(1);
    expect(engine.canCashOut()).toBe(true);

    const r2 = engine.revealTile(4);
    expect(r2?.outcome).toBe('safe');
    expect(r2?.revealedCount).toBe(2);
    expect(r2!.multiplier).toBeGreaterThan(r1!.multiplier);

    const cash = engine.cashOut();
    expect(cash).not.toBeNull();
    expect(cash!.payout).toBe(Math.floor(100 * r2!.multiplier));
    expect(engine.getPhase()).toBe('cashed_out');

    // Remaining tiles should be revealed as mine_revealed or safe_unopened
    const state = engine.getState();
    expect(state.tiles[0].state).toBe('mine_revealed');
    expect(state.tiles[1].state).toBe('mine_revealed');
    expect(state.tiles[2].state).toBe('mine_revealed');
    expect(state.tiles[3].state).toBe('safe_revealed');
    expect(state.tiles[5].state).toBe('safe_unopened');
  });

  it('detonates on mine click, loses bet, and reveals all remaining tiles', () => {
    // Mines at 0, 1, 2, 3, 4
    const engine = new MinesEngine({ rng: () => 0 });
    engine.setBet(200, 1000);
    engine.setMinesCount(5);
    engine.startRound(1000);

    const hit = engine.revealTile(2);
    expect(hit?.outcome).toBe('mine');
    expect(hit?.payout).toBe(0);
    expect(engine.getPhase()).toBe('lost');
    expect(engine.cashOut()).toBeNull();

    const state = engine.getState();
    expect(state.detonatedIndex).toBe(2);
    expect(state.tiles[2].state).toBe('mine_exploded');
    expect(state.tiles[0].state).toBe('mine_revealed');
    expect(state.tiles[10].state).toBe('safe_unopened');
  });

  it('auto cashes out when the last safe tile is revealed and supports Pick Random', () => {
    // 24 mines -> mines at 0..23, single safe tile at 24
    const engine = new MinesEngine({ rng: () => 0 });
    engine.setBet(50, 1000);
    engine.setMinesCount(24);
    engine.startRound(1000);

    const win = engine.revealTile(24);
    expect(win?.outcome).toBe('safe');
    expect(win?.autoCashOut).toBe(true);
    expect(win?.payout).toBe(Math.floor(50 * calculateMinesMultiplier(25, 24, 1)));
    expect(engine.getPhase()).toBe('cashed_out');

    // Test pickRandomTile on a new round
    engine.setMinesCount(1);
    engine.startRound(1000);
    const picked = engine.pickRandomTile();
    expect(picked).not.toBeNull();
    expect(picked!.index).toBe(0); // rng returns 0 -> picks first hidden index
  });

  it('supports quick bet helpers (1/2, 2x, Min, Max) and blocks changes mid-round', () => {
    const engine = new MinesEngine({ rng: () => 0.5 });
    engine.setBet(100, 1000);
    expect(engine.halveBet(1000)).toBe(50);
    expect(engine.doubleBet(1000)).toBe(100);
    expect(engine.setMaxBet(750)).toBe(750);
    expect(engine.setMinBet()).toBe(10);

    engine.startRound(750);
    expect(engine.setBet(200, 750)).toBe(10);
    expect(engine.setMinesCount(10)).toBe(5);
  });
});
