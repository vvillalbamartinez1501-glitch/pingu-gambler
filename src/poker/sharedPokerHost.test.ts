import { describe, expect, it } from 'vitest';
import { EconomyManager } from '../economy/economyManager';
import { SharedPokerHost } from './sharedPokerHost';

function createHostSetup(mode: 'competitive' | 'shared_pot' = 'competitive') {
  const economy = new EconomyManager({
    mode,
    startingChips: 1000,
    localPlayerId: 'human',
    localPlayerName: 'HostAna',
    localPreset: 'vip_player',
    useStorage: false,
  });
  economy.registerPlayer({
    id: 'peer-luis',
    name: 'Luis',
    preset: 'tophat',
    balance: 1000,
    isBot: false,
  });

  const host = new SharedPokerHost(economy, (netId) =>
    netId === 'host-net' ? 'human' : netId
  );

  return { economy, host };
}

describe('SharedPokerHost (Host-Authoritative Multiplayer Texas Hold\'em)', () => {
  it('prioritizes human seats over bots, toggles fillWithBots, and never leaks opponent private hole cards', () => {
    const { host } = createHostSetup('competitive');

    host.setFillWithBots(false);
    host.sitHuman({ id: 'host-net', name: 'HostAna', preset: 'vip_player' });
    host.sitHuman({ id: 'peer-luis', name: 'Luis', preset: 'tophat' });

    expect(host.getHumanCount()).toBe(2);
    expect(host.startNewHand()).toBe(true);

    const anaEnv = host.buildClientEnvelope('host-net');
    const luisEnv = host.buildClientEnvelope('peer-luis');

    // Only 2 seated players (no bots since fillWithBots === false)
    expect(anaEnv.snapshot.seats.filter((s) => s.seated)).toHaveLength(2);
    expect(anaEnv.snapshot.seats.every((s) => !s.seated || s.isHuman)).toBe(true);

    // Public snapshot MUST redact all hole cards before showdown
    expect(anaEnv.snapshot.seats.every((s) => s.holeCards.length === 0)).toBe(true);
    expect(luisEnv.snapshot.seats.every((s) => s.holeCards.length === 0)).toBe(true);

    // Each viewer receives ONLY their own 2 private cards
    expect(anaEnv.privatePayload?.holeCards).toHaveLength(2);
    expect(luisEnv.privatePayload?.holeCards).toHaveLength(2);
    const anaIds = new Set(anaEnv.privatePayload!.holeCards.map((c) => c.id));
    for (const card of luisEnv.privatePayload!.holeCards) {
      expect(anaIds.has(card.id)).toBe(false);
    }

    // Enabling fillWithBots populates remaining 3 seats with bots without displacing humans
    host.setFillWithBots(true);
    const afterBots = host.buildClientEnvelope('host-net').snapshot;
    expect(afterBots.seats.filter((s) => s.seated)).toHaveLength(5);
    expect(afterBots.seats.filter((s) => s.seated && s.isHuman)).toHaveLength(2);
  });

  it('syncs competitive economy atomically without double debits and handles mid-hand disconnect cleanly', () => {
    const { economy, host } = createHostSetup('competitive');
    host.setFillWithBots(false);
    host.sitHuman({ id: 'host-net', name: 'HostAna', preset: 'vip_player' });
    host.sitHuman({ id: 'peer-luis', name: 'Luis', preset: 'tophat' });

    expect(host.startNewHand()).toBe(true);

    // Blinds (10 + 20 = 30) deducted once from EconomyManager
    const totalBalancesAfterBlinds =
      economy.getPlayerBalance('human') + economy.getPlayerBalance('peer-luis');
    expect(totalBalancesAfterBlinds).toBe(1970);

    // Reject out-of-turn action from wrong player
    const snap = host.buildClientEnvelope('host-net').snapshot;
    const activePlayer = snap.seats[snap.activePlayerIndex];
    const otherPlayerId = activePlayer.id === 'host-net' ? 'peer-luis' : 'host-net';
    expect(host.applyHumanAction(otherPlayerId, { type: 'fold' })).toBe(false);

    // Active player disconnects mid-hand -> auto-folds cleanly, remaining player wins the pot
    expect(host.leaveHuman(activePlayer.id)).toBe(true);
    const afterLeave = host.buildClientEnvelope(otherPlayerId).snapshot;
    expect(afterLeave.street).toBe('showdown');
    expect(afterLeave.winners).toHaveLength(1);
    expect(afterLeave.winners[0].playerId).toBe(otherPlayerId);

    // Conservation of chips: total across both players returns to 2000
    expect(
      economy.getPlayerBalance('human') + economy.getPlayerBalance('peer-luis')
    ).toBe(2000);
  });

  it('operates cleanly against shared_pot economy without double-counting', () => {
    const { economy, host } = createHostSetup('shared_pot');
    host.setFillWithBots(false);
    host.sitHuman({ id: 'host-net', name: 'HostAna', preset: 'vip_player' });
    host.sitHuman({ id: 'peer-luis', name: 'Luis', preset: 'tophat' });

    expect(economy.getSharedPotBalance()).toBe(1000);
    expect(host.startNewHand()).toBe(true);
    // 10 + 20 blinds debited from shared pot
    expect(economy.getSharedPotBalance()).toBe(970);

    // Active player folds -> pot of 30 credited back to shared pot -> back to 1000
    const snap = host.buildClientEnvelope('host-net').snapshot;
    const activeId = snap.seats[snap.activePlayerIndex].id;
    expect(host.applyHumanAction(activeId, { type: 'fold' })).toBe(true);
    expect(economy.getSharedPotBalance()).toBe(1000);
  });
});
