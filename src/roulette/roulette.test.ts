import { describe, expect, it } from 'vitest';
import { EconomyManager } from '../economy/economyManager';
import {
  createStandardBetSpot,
  EUROPEAN_WHEEL_ORDER,
  getPocketColor,
  ROULETTE_CHIP_VALUES,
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

  it('includes 50-value chip denomination and keeps exact undo/remove/double/rebet math on mixed bets', () => {
    expect(ROULETTE_CHIP_VALUES).toEqual([1, 5, 25, 50, 100]);

    const engine = new RouletteEngine();
    const red = createStandardBetSpot('red', []);
    const straight7 = createStandardBetSpot('straight', [7]);

    engine.setSelectedChip(50);
    expect(engine.getSelectedChip()).toBe(50);
    expect(engine.placeChip(red, 500)).toBe(50);

    engine.setSelectedChip(25);
    expect(engine.placeChip(red, 450)).toBe(25);

    engine.setSelectedChip(1);
    expect(engine.placeChip(straight7, 425)).toBe(1);
    expect(engine.getTotalBet()).toBe(76);

    // Right-click remove with a 50 chip on red (75 -> 25) and verify history stays exact
    engine.setSelectedChip(50);
    expect(engine.removeChipFromSpot(red.id)).toBe(50);
    expect(engine.getTotalBet()).toBe(26);

    // Undo removes straight7 (1), then remaining 25 on red — never over-refunds
    expect(engine.undoLastChip()).toBe(1);
    expect(engine.undoLastChip()).toBe(25);
    expect(engine.undoLastChip()).toBe(0);
    expect(engine.getTotalBet()).toBe(0);

    // Place 50 + double -> 100, spin winning red (7 is red), payout = 200, then rebet = 100
    engine.setSelectedChip(50);
    expect(engine.placeChip(red, 100)).toBe(50);
    expect(engine.doubleBets(50)).toBe(50);
    expect(engine.getTotalBet()).toBe(100);

    const res = engine.startSpin(7);
    expect(res!.totalStaked).toBe(100);
    expect(res!.totalPayout).toBe(200);
    engine.completeSpin();

    expect(engine.rebet(200)).toBe(100);
    expect(engine.clearAll()).toBe(100);
  });

  it('validates 50-chip bets cleanly in both competitive and shared_pot economy modes', () => {
    for (const mode of ['competitive', 'shared_pot'] as const) {
      const economy = new EconomyManager({ mode, startingChips: 100, useStorage: false });
      const engine = new RouletteEngine();
      engine.setSelectedChip(50);
      const black = createStandardBetSpot('black', []);

      const spent1 = engine.placeChip(black, economy.getActiveBalance());
      expect(spent1).toBe(50);
      expect(economy.requestDebit(spent1, 'Ruleta').ok).toBe(true);
      expect(economy.getActiveBalance()).toBe(50);

      const spent2 = engine.placeChip(black, economy.getActiveBalance());
      expect(spent2).toBe(50);
      expect(economy.requestDebit(spent2, 'Ruleta').ok).toBe(true);
      expect(economy.getActiveBalance()).toBe(0);

      // Insufficient funds blocks a third 50 chip
      expect(engine.placeChip(black, economy.getActiveBalance())).toBe(0);

      // Undo refunds exact 50 back to economy
      const refund = engine.undoLastChip();
      expect(refund).toBe(50);
      expect(economy.reportCredit(refund, 'Ruleta').ok).toBe(true);
      expect(economy.getActiveBalance()).toBe(50);
    }
  });
});
