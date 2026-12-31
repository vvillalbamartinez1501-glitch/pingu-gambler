import { describe, expect, it } from 'vitest';
import {
  createStandardBetSpot,
  EUROPEAN_WHEEL_ORDER,
  getPocketColor,
  RouletteEngine,
} from './rouletteEngine';

describe('RouletteEngine (European 0-36)', () => {
  it('has 37 unique European pockets with accurate colors', () => {
    expect(EUROPEAN_WHEEL_ORDER).toHaveLength(37);
    expect(new Set(EUROPEAN_WHEEL_ORDER).size).toBe(37);
    expect(getPocketColor(0)).toBe('green');
    expect(getPocketColor(32)).toBe('red');
    expect(getPocketColor(15)).toBe('black');
  });

  it('supports placing chips one-by-one, undo, clear, double, and rebet', () => {
    const engine = new RouletteEngine();
    engine.setSelectedChip(25);
    const red = createStandardBetSpot('red', []);
    const straight17 = createStandardBetSpot('straight', [17]);

    expect(engine.placeChip(red, 100)).toBe(25);
    expect(engine.placeChip(straight17, 75)).toBe(25);
    expect(engine.getTotalBet()).toBe(50);

    // Undo removes straight17
    expect(engine.undoLastChip()).toBe(25);
    expect(engine.getTotalBet()).toBe(25);

    // Double brings red to 50
    expect(engine.doubleBets(75)).toBe(25);
    expect(engine.getTotalBet()).toBe(50);

    // Clear refunds all 50
    expect(engine.clearAll()).toBe(50);
    expect(engine.getTotalBet()).toBe(0);
  });

  it('computes exact European payouts (35:1 straight, 17:1 split, 2:1 dozen, 1:1 red) and zero house edge', () => {
    const engine = new RouletteEngine();
    engine.setSelectedChip(5);

    const straight17 = createStandardBetSpot('straight', [17]);
    const split17_20 = createStandardBetSpot('split', [17, 20]);
    const black = createStandardBetSpot('black', []);
    const red = createStandardBetSpot('red', []);

    engine.placeChip(straight17, 1000); // 5 -> wins 180 on 17
    engine.placeChip(split17_20, 995);  // 5 -> wins 90 on 17
    engine.placeChip(black, 990);       // 5 -> wins 10 on 17 (17 is black)
    engine.placeChip(red, 985);         // 5 -> loses on 17

    const res = engine.startSpin(17);
    expect(res).not.toBeNull();
    expect(res!.totalStaked).toBe(20);
    expect(res!.totalPayout).toBe(180 + 90 + 10);
    expect(res!.hitStraight).toBe(true);
    expect(engine.isSpinning()).toBe(true);
    expect(engine.placeChip(red, 500)).toBe(0); // locked while spinning

    engine.completeSpin();
    expect(engine.isSpinning()).toBe(false);
    expect(engine.getRecentNumbers()[0]).toBe(17);

    // Rebet restores previous round's 20 stake, and 0 loses outside bets
    expect(engine.rebet(500)).toBe(20);
    const zeroRes = engine.startSpin(0);
    expect(zeroRes!.totalPayout).toBe(0);
  });

  it('tracks occupied NPC chairs and only generates bets for seated NPCs', () => {
    const engine = new RouletteEngine();
    expect(engine.getNpcSeats()).toHaveLength(2);
    expect(engine.setNpcOccupied(0, false)).toBe(true);

    engine.placeChip(createStandardBetSpot('red', []), 500);
    engine.startSpin(17);

    const seats = engine.getNpcSeats();
    expect(seats[0].occupied).toBe(false);
    expect(seats[0].bets).toHaveLength(0);
    expect(seats[1].occupied).toBe(true);
    expect(seats[1].bets.length).toBeGreaterThan(0);
  });
});
