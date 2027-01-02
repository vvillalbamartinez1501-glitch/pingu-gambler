import { describe, expect, it } from 'vitest';
import { EconomyManager } from '../economy/economyManager';
import { SharedBlackjackHost } from './sharedBlackjackHost';

function createBjHostSetup(mode: 'competitive' | 'shared_pot' = 'competitive') {
  const economy = new EconomyManager({
    mode,
    startingChips: 1000,
    localPlayerId: 'human',
    localPlayerName: 'HostAna',
    localPreset: 'vip_player',
    useStorage: false,
  });
  economy.registerPlayer({
    id: 'peer-sofia',
    name: 'Sofía',
    preset: 'scarf',
    balance: 1000,
    isBot: false,
  });

  const host = new SharedBlackjackHost(economy, (netId) =>
    netId === 'host-net' ? 'human' : netId
  );

  return { economy, host };
}

describe('SharedBlackjackHost (Host-Authoritative Multiplayer Blackjack)', () => {
  it('shares the same 6-deck shoe and dealer across 2+ humans, enforcing turn order and bots toggle', () => {
    const { economy, host } = createBjHostSetup('competitive');

    host.setFillWithBots(false);
    host.sitHuman({ id: 'host-net', name: 'HostAna', preset: 'vip_player' });
    host.sitHuman({ id: 'peer-sofia', name: 'Sofía', preset: 'scarf' });

    expect(host.getHumanCount()).toBe(2);
    expect(host.applyHumanAction('host-net', { type: 'set_bet', bet: 50 })).toBe(true);
    expect(host.applyHumanAction('peer-sofia', { type: 'set_bet', bet: 100 })).toBe(true);

    // Deal starts hand and deducts bets atomically
    expect(host.applyHumanAction('host-net', { type: 'deal' })).toBe(true);
    expect(economy.getPlayerBalance('human')).toBe(950);
    expect(economy.getPlayerBalance('peer-sofia')).toBe(900);

    const snap = host.buildSnapshot();
    expect(snap.seats.filter((s) => s.occupied)).toHaveLength(2);
    expect(snap.dealerCards).toHaveLength(2);

    // Play through turns if not immediately resolved by natural blackjack
    if (snap.phase === 'player_turns') {
      const firstActor = snap.seats[snap.activeSeatIndex].playerId!;
      const secondActor = firstActor === 'host-net' ? 'peer-sofia' : 'host-net';
      // Out-of-turn action rejected
      expect(host.applyHumanAction(secondActor, { type: 'stand' })).toBe(false);
      // In-turn stand succeeds
      expect(host.applyHumanAction(firstActor, { type: 'stand' })).toBe(true);

      const midSnap = host.buildSnapshot();
      if (midSnap.phase === 'player_turns') {
        expect(host.applyHumanAction(secondActor, { type: 'stand' })).toBe(true);
      }
    }

    // Step dealer until resolved
    let guard = 0;
    while (host.getPhase() === 'dealer_turn' && guard < 12) {
      host.stepDealer();
      guard++;
    }
    expect(host.getPhase()).toBe('resolved');
  });

  it('auto-stands a human who disconnects mid-hand without hanging the table', () => {
    const { host } = createBjHostSetup('shared_pot');
    host.setFillWithBots(false);
    host.sitHuman({ id: 'host-net', name: 'HostAna', preset: 'vip_player' });
    host.sitHuman({ id: 'peer-sofia', name: 'Sofía', preset: 'scarf' });

    // Deal until we get a non-instant-blackjack player_turns hand
    let attempts = 0;
    while (host.getPhase() !== 'player_turns' && attempts < 10) {
      host.applyHumanAction('host-net', { type: 'deal' });
      attempts++;
    }

    if (host.getPhase() === 'player_turns') {
      const snap = host.buildSnapshot();
      const activeId = snap.seats[snap.activeSeatIndex].playerId!;
      expect(host.leaveHuman(activeId)).toBe(true);

      // Remaining player or dealer can finish the hand cleanly
      const afterSnap = host.buildSnapshot();
      if (afterSnap.phase === 'player_turns') {
        const nextId = afterSnap.seats[afterSnap.activeSeatIndex].playerId!;
        expect(host.applyHumanAction(nextId, { type: 'stand' })).toBe(true);
      }
      let guard = 0;
      while (host.getPhase() === 'dealer_turn' && guard < 12) {
        host.stepDealer();
        guard++;
      }
      expect(host.getPhase()).toBe('resolved');
      expect(host.getHumanCount()).toBe(1);
    }
  });
});
