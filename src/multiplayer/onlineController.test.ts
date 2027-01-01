import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EconomyManager } from '../economy/economyManager';
import { RemotePlayersManager } from '../world3d/remotePlayersManager';
import { LocalMultiplayerSimulator } from './localSimulator';

describe('EconomyManager authoritative network sync (Host -> Client)', () => {
  it('exports Host authoritative state and reconciles Client shared_pot & leaderboard accurately', () => {
    const hostEcon = new EconomyManager({
      mode: 'shared_pot',
      startingChips: 1000,
      localPlayerId: 'human',
      localPlayerName: 'HostAna',
      localPreset: 'vip_player',
      useStorage: false,
    });
    hostEcon.registerPlayer({
      id: 'peer-luis',
      name: 'Luis',
      preset: 'tophat',
      activity: 'roulette',
      balance: 1000,
      isBot: false,
    });

    // Host processes atomic debit + credit
    expect(hostEcon.requestDebit(150, 'Ruleta', 'peer-luis').ok).toBe(true);
    expect(hostEcon.reportCredit(300, 'Slots', 'human').ok).toBe(true);

    const exported = hostEcon.exportAuthoritativeState();
    // Remap host 'human' to host network id
    const wireState = {
      ...exported,
      players: exported.players.map((p) => (p.id === 'human' ? { ...p, id: 'peer-host' } : p)),
    };

    // Client receives authoritative snapshot and maps 'peer-luis' -> local 'human'
    const clientEcon = new EconomyManager({
      mode: 'competitive',
      startingChips: 500,
      localPlayerId: 'human',
      localPlayerName: 'Luis',
      localPreset: 'tophat',
      useStorage: false,
    });

    clientEcon.applyAuthoritativeState(wireState, 'peer-luis');

    expect(clientEcon.getMode()).toBe('shared_pot');
    expect(clientEcon.getSharedPotBalance()).toBe(1150);
    expect(clientEcon.getActiveBalance()).toBe(1150);
    expect(clientEcon.getSharedPotHistory()).toHaveLength(2);
    expect(clientEcon.getLeaderboard().find((e) => e.isLocal)?.name).toBe('Luis');
  });

  it('disables LocalMultiplayerSimulator bots cleanly when switching to online mode', () => {
    const scene = new THREE.Scene();
    const econ = new EconomyManager({ useStorage: false });
    const remote = new RemotePlayersManager(scene);
    const sim = new LocalMultiplayerSimulator(econ, remote);

    sim.setEnabled(true);
    expect(sim.isEnabled()).toBe(true);
    expect(remote.getPlayerCount()).toBe(4);

    sim.setEnabled(false);
    expect(sim.isEnabled()).toBe(false);
    expect(remote.getPlayerCount()).toBe(0);
    remote.dispose();
  });
});
