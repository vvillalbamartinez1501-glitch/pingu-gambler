import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SharedBlackjackHost } from '../blackjack/sharedBlackjackHost';
import { EconomyManager } from '../economy/economyManager';
import { NetMessage, ReliableChannelMessage } from '../net/protocol';
import { SessionStatus, WebRtcSession, WebRtcSessionCallbacks } from '../net/webrtcSession';
import { SharedPokerHost } from '../poker/sharedPokerHost';
import { RemotePlayersManager } from '../world3d/remotePlayersManager';
import { LocalMultiplayerSimulator } from './localSimulator';
import { KickNotice, OnlineMultiplayerController } from './onlineController';

class MockWebRtcSession {
  public status: SessionStatus;
  public connectedPeers = new Set<string>();
  public sentReliable: Array<{ targetPeerId?: string; msg: ReliableChannelMessage }> = [];
  public broadcastExcept: Array<{ excludePeerId: string; msg: ReliableChannelMessage }> = [];
  public disconnectedPeers: string[] = [];
  public disconnectCount = 0;
  private callbacks: WebRtcSessionCallbacks = {};

  constructor(initial: Partial<SessionStatus>) {
    this.status = {
      role: 'offline',
      transport: 'none',
      state: 'idle',
      roomCode: '',
      localPeerId: '',
      peerCount: 0,
      rttMs: null,
      errorMessage: null,
      ...initial,
    };
  }

  public bindCallbacks(cb: WebRtcSessionCallbacks): void {
    this.callbacks = cb;
  }

  public getStatus(): SessionStatus {
    return { ...this.status, peerCount: this.connectedPeers.size };
  }

  public getConnectedPeerIds(): string[] {
    return Array.from(this.connectedPeers);
  }

  public sendReliable(msg: ReliableChannelMessage, targetPeerId?: string): void {
    this.sentReliable.push({ targetPeerId, msg });
  }

  public sendPresence(): void {
    // No-op in unit tests
  }

  public broadcastReliableExcept(msg: ReliableChannelMessage, excludePeerId: string): void {
    this.broadcastExcept.push({ excludePeerId, msg });
  }

  public disconnectPeer(peerId: string, options?: { silent?: boolean }): boolean {
    if (!this.connectedPeers.has(peerId)) return false;
    this.connectedPeers.delete(peerId);
    this.disconnectedPeers.push(peerId);
    if (!options?.silent) {
      this.callbacks.onPeerDisconnected?.(peerId);
    }
    return true;
  }

  public disconnect(): void {
    this.disconnectCount += 1;
    this.connectedPeers.clear();
    this.status = {
      role: 'offline',
      transport: 'none',
      state: 'idle',
      roomCode: '',
      localPeerId: '',
      peerCount: 0,
      rttMs: null,
      errorMessage: null,
    };
  }

  public emitIncoming(fromPeerId: string, msg: NetMessage, channel: 'reliable' | 'presence' = 'reliable'): void {
    this.callbacks.onMessage?.(fromPeerId, msg, channel);
  }
}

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

describe('Host kick flow, re-entry block, and shared table / shared_pot cleanup', () => {
  it('allows Host to kick a guest, sends player_kicked, cleans up presence/economy, and blocks re-entry', () => {
    const scene = new THREE.Scene();
    const econ = new EconomyManager({
      mode: 'competitive',
      startingChips: 1000,
      localPlayerId: 'human',
      localPlayerName: 'HostAna',
      useStorage: false,
    });
    const remote = new RemotePlayersManager(scene);
    const sim = new LocalMultiplayerSimulator(econ, remote);
    const mockSession = new MockWebRtcSession({
      role: 'host',
      transport: 'peerjs',
      state: 'connected',
      roomCode: 'ICE-KICK',
      localPeerId: 'host-peer',
    });
    mockSession.connectedPeers.add('peer-guest-1');

    const controller = new OnlineMultiplayerController(
      econ,
      remote,
      sim,
      mockSession as unknown as WebRtcSession,
      { kickCloseDelayMs: 0 }
    );
    // Wire incoming message dispatch on mock session
    mockSession.bindCallbacks({
      onMessage: (from, msg) =>
        (controller as unknown as { handleMessage: (f: string, m: NetMessage) => void }).handleMessage(
          from,
          msg
        ),
    });

    // Guest joins & sends presence
    mockSession.emitIncoming('peer-guest-1', {
      type: 'join',
      player: { id: 'player-luis', name: 'Luis', preset: 'tophat' },
    });
    mockSession.emitIncoming(
      'peer-guest-1',
      {
        type: 'presence',
        presence: {
          id: 'player-luis',
          name: 'Luis',
          preset: 'tophat',
          position: { x: 1, y: 0, z: 2 },
          rotationY: 0,
          activity: 'roaming',
          animState: 'idle',
        },
      },
      'presence'
    );

    expect(remote.hasPlayer('player-luis')).toBe(true);
    expect(econ.getLeaderboard().some((e) => e.playerId === 'player-luis')).toBe(true);

    // Host cannot kick self
    expect(controller.kickPlayer('human').ok).toBe(false);
    expect(controller.kickPlayer('host-peer').ok).toBe(false);

    // Host kicks Luis
    const kickedEvents: string[] = [];
    controller.onPlayerKicked((_peerId, playerId) => kickedEvents.push(playerId));

    const res = controller.kickPlayer('player-luis', 'Expulsado por el anfitrión');
    expect(res.ok).toBe(true);
    expect(kickedEvents).toEqual(['player-luis']);
    expect(remote.hasPlayer('player-luis')).toBe(false);
    expect(econ.getLeaderboard().some((e) => e.playerId === 'player-luis')).toBe(false);
    expect(mockSession.disconnectedPeers).toContain('peer-guest-1');
    expect(controller.getKickedPlayerIds()).toContain('player-luis');

    const kickPacket = mockSession.sentReliable.find(
      (s) => s.targetPeerId === 'peer-guest-1' && s.msg.type === 'player_kicked'
    );
    expect(kickPacket).toBeDefined();
    expect(
      mockSession.broadcastExcept.some(
        (b) => b.excludePeerId === 'peer-guest-1' && b.msg.type === 'leave' && b.msg.playerId === 'player-luis'
      )
    ).toBe(true);

    // Re-entry attempt by kicked playerId is rejected cleanly
    mockSession.connectedPeers.add('peer-guest-reconnect');
    mockSession.emitIncoming('peer-guest-reconnect', {
      type: 'join',
      player: { id: 'player-luis', name: 'Luis', preset: 'tophat' },
    });
    expect(econ.getLeaderboard().some((e) => e.playerId === 'player-luis')).toBe(false);
    expect(mockSession.disconnectedPeers).toContain('peer-guest-reconnect');

    remote.dispose();
  });

  it('handles player_kicked on Client by restoring solo session and emitting kick notice', () => {
    const scene = new THREE.Scene();
    const econ = new EconomyManager({
      mode: 'competitive',
      startingChips: 1200,
      localPlayerId: 'human',
      localPlayerName: 'Sofía',
      localPreset: 'scarf',
      useStorage: false,
    });
    const remote = new RemotePlayersManager(scene);
    const sim = new LocalMultiplayerSimulator(econ, remote);
    const mockSession = new MockWebRtcSession({
      role: 'client',
      transport: 'peerjs',
      state: 'connected',
      roomCode: 'ICE-ROOM',
      localPeerId: 'client-sofia',
    });
    mockSession.connectedPeers.add('host-peer');

    const controller = new OnlineMultiplayerController(
      econ,
      remote,
      sim,
      mockSession as unknown as WebRtcSession,
      { kickCloseDelayMs: 0 }
    );
    mockSession.bindCallbacks({
      onMessage: (from, msg) =>
        (controller as unknown as { handleMessage: (f: string, m: NetMessage) => void }).handleMessage(
          from,
          msg
        ),
    });

    // Non-host cannot kick
    expect(controller.kickPlayer('host-peer').ok).toBe(false);

    const notices: KickNotice[] = [];
    controller.onKicked((n) => notices.push(n));

    mockSession.emitIncoming('host-peer', {
      type: 'player_kicked',
      playerId: 'client-sofia',
      reason: 'Expulsado por el anfitrión',
    });

    expect(notices).toHaveLength(1);
    expect(notices[0].roomCode).toBe('ICE-ROOM');
    expect(notices[0].reason).toBe('Expulsado por el anfitrión');
    expect(mockSession.disconnectCount).toBe(1);
    expect(controller.getSnapshot().session.role).toBe('offline');
    expect(econ.getLocalProfile().name).toBe('Sofía');
    expect(econ.getLocalProfile().preset).toBe('scarf');
    remote.dispose();
  });

  it('refunds unresolved Shared Pot bet and frees seat when a player is kicked mid-hand in Shared Blackjack', () => {
    const econ = new EconomyManager({
      mode: 'shared_pot',
      startingChips: 1000,
      localPlayerId: 'human',
      localPlayerName: 'HostAna',
      useStorage: false,
    });
    econ.registerPlayer({ id: 'guest-1', name: 'Luis', balance: 1000, isBot: false });

    const bj = new SharedBlackjackHost(econ, (id) => (id === 'host-net' ? 'human' : id));
    bj.setFillWithBots(false);
    bj.sitHuman({ id: 'host-net', name: 'HostAna', preset: 'vip_player' });
    bj.sitHuman({ id: 'guest-1', name: 'Luis', preset: 'tophat' });

    // Deal (default bet = 20 each -> 40 debited from 1000 = 960)
    expect(bj.applyHumanAction('host-net', { type: 'deal' })).toBe(true);
    const snapAfterDeal = bj.buildSnapshot();
    if (snapAfterDeal.phase === 'player_turns') {
      expect(econ.getSharedPotBalance()).toBe(960);

      // Kick guest-1 mid-hand -> their 20 bet is cleanly refunded to shared pot (980) and seat freed
      expect(bj.leaveHuman('guest-1', { kicked: true })).toBe(true);
      expect(econ.getSharedPotBalance()).toBe(980);
      expect(bj.getSeatedHumanIds()).toEqual(['host-net']);
    }
  });

  it('auto-folds and cleans up Shared Poker when a seated player is kicked mid-hand', () => {
    const econ = new EconomyManager({
      mode: 'shared_pot',
      startingChips: 1000,
      localPlayerId: 'human',
      localPlayerName: 'HostAna',
      useStorage: false,
    });
    econ.registerPlayer({ id: 'guest-1', name: 'Luis', balance: 1000, isBot: false });

    const poker = new SharedPokerHost(econ, (id) => (id === 'host-net' ? 'human' : id));
    poker.setFillWithBots(false);
    poker.sitHuman({ id: 'host-net', name: 'HostAna', preset: 'vip_player' });
    poker.sitHuman({ id: 'guest-1', name: 'Luis', preset: 'tophat' });

    expect(poker.startNewHand()).toBe(true);
    expect(poker.leaveHuman('guest-1', { kicked: true })).toBe(true);
    // Remaining human wins the hand by fold (showdown) without hanging
    expect(poker.getStreet()).toBe('showdown');
    expect(poker.getSeatedHumanIds()).toEqual(['host-net']);
  });
});
