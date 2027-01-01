import { describe, expect, it } from 'vitest';
import {
  EconomyManager,
  formatSharedPotTransaction,
  MAX_SHARED_POT_HISTORY,
} from './economyManager';

describe('EconomyManager', () => {
  it('manages independent balances and live sorted leaderboard in competitive mode', () => {
    const econ = new EconomyManager({
      mode: 'competitive',
      startingChips: 1000,
      localPlayerId: 'human',
      localPlayerName: 'Tú',
      useStorage: false,
    });

    econ.registerPlayer({ id: 'ana', name: 'Ana', activity: 'plinko', balance: 1000, isBot: true });
    econ.registerPlayer({ id: 'luis', name: 'Luis', activity: 'roulette', balance: 1000, isBot: true });

    expect(econ.requestDebit(200, 'Plinko', 'ana').ok).toBe(true);
    expect(econ.reportCredit(650, 'Plinko', 'ana').ok).toBe(true);
    expect(econ.requestDebit(150, 'Ruleta', 'luis').ok).toBe(true);
    expect(econ.reportCredit(100, 'Slots', 'human').ok).toBe(true);

    expect(econ.getPlayerBalance('ana')).toBe(1450);
    expect(econ.getPlayerBalance('human')).toBe(1100);
    expect(econ.getPlayerBalance('luis')).toBe(850);

    const board = econ.getLeaderboard();
    expect(board.map((e) => `${e.rank}:${e.name}:${e.balance}:${e.activityLabel}`)).toEqual([
      '1:Ana:1450:Plinko',
      '2:Tú:1100:Salón',
      '3:Luis:850:Ruleta',
    ]);
  });

  it('enforces atomic debits without negative balance and logs recent history in shared_pot mode', () => {
    const econ = new EconomyManager({
      mode: 'shared_pot',
      startingChips: 100,
      localPlayerId: 'human',
      localPlayerName: 'Tú',
      useStorage: false,
    });

    econ.registerPlayer({ id: 'luis', name: 'Luis', activity: 'roulette', isBot: true });
    econ.registerPlayer({ id: 'sofia', name: 'Sofía', activity: 'slots', isBot: true });

    // Two players attempt to bet 60 simultaneously against a 100 shared pot:
    // first succeeds (40 left), second is atomically rejected so balance never goes negative.
    const bet1 = econ.requestDebit(60, 'Ruleta', 'luis');
    const bet2 = econ.requestDebit(60, 'Slots', 'sofia');

    expect(bet1.ok).toBe(true);
    expect(bet1.balance).toBe(40);
    expect(bet2.ok).toBe(false);
    expect(bet2.error).toBe('insufficient_funds');
    expect(econ.getSharedPotBalance()).toBe(40);
    expect(econ.getActiveBalance()).toBe(40);

    const win = econ.reportCredit(120, 'Slots', 'sofia');
    expect(win.ok).toBe(true);
    expect(win.balance).toBe(160);

    const history = econ.getSharedPotHistory();
    expect(history).toHaveLength(2);
    expect(formatSharedPotTransaction(history[0])).toBe('Sofía +120 (Slots)');
    expect(formatSharedPotTransaction(history[1])).toBe('Luis -60 (Ruleta)');
  });

  it('supports optional host authority handler and caps shared pot history length', () => {
    const econ = new EconomyManager({
      mode: 'shared_pot',
      startingChips: 5000,
      useStorage: false,
    });

    econ.setAuthorityHandler({
      validateDebit: ({ amount }) => ({ approved: amount <= 500 }),
    });

    const blocked = econ.requestDebit(600, 'Póker');
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toBe('rejected_by_host');
    expect(econ.getSharedPotBalance()).toBe(5000);

    econ.setAuthorityHandler(null);
    for (let i = 0; i < MAX_SHARED_POT_HISTORY + 10; i++) {
      econ.requestDebit(10, 'Dice');
    }
    expect(econ.getSharedPotHistory()).toHaveLength(MAX_SHARED_POT_HISTORY);
  });

  it('switches modes and resets session balances cleanly', () => {
    const econ = new EconomyManager({
      mode: 'competitive',
      startingChips: 1000,
      useStorage: false,
    });
    econ.registerPlayer({ id: 'ana', name: 'Ana', isBot: true });
    econ.requestDebit(300, 'Slots', 'human');
    expect(econ.getActiveBalance()).toBe(700);

    econ.setMode('shared_pot', { startingChips: 2500, resetBalances: true });
    expect(econ.getMode()).toBe('shared_pot');
    expect(econ.getActiveBalance()).toBe(2500);
    expect(econ.getSharedPotBalance()).toBe(2500);
    expect(econ.getSharedPotHistory()).toHaveLength(0);
  });
});
