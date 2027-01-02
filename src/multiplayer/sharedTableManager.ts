import { BlackjackEvent } from '../blackjack/blackjackEngine';
import { SharedBlackjackHost } from '../blackjack/sharedBlackjackHost';
import { EconomyManager } from '../economy/economyManager';
import { ReliableChannelMessage } from '../net/protocol';
import { SharedPokerHost } from '../poker/sharedPokerHost';
import { GameEvent } from '../poker/types';
import { RemotePlayersManager } from '../world3d/remotePlayersManager';
import { OnlineMultiplayerController } from './onlineController';
import {
  SharedBlackjackAction,
  SharedBlackjackSnapshot,
  SharedPokerAction,
  SharedPokerPrivatePayload,
  SharedPokerSnapshot,
  SharedTableSession,
} from './sharedTableSession';

export interface SharedPokerViewState {
  snapshot: SharedPokerSnapshot;
  privatePayload?: SharedPokerPrivatePayload;
}

/**
 * Orchestrates Host-authoritative shared tables (Texas Hold'em Poker & Blackjack)
 * over OnlineMultiplayerController when 2+ humans are in the same WebRTC room.
 *
 * - Solo / offline (no peers): sessions report `isActive() === false` so local solo engines run untouched.
 * - Online room with peers: Host runs `SharedPokerHost` & `SharedBlackjackHost`, sends unicast
 *   redacted snapshots + per-player private cards, manages turn/bot/dealer timers, and syncs EconomyManager.
 * - Exposes two standard `SharedTableSession` handles (`poker` and `blackjack`).
 */
export class SharedTableManager {
  private readonly economy: EconomyManager;
  private readonly online: OnlineMultiplayerController;
  private readonly remotePlayers: RemotePlayersManager;

  private readonly pokerHost: SharedPokerHost;
  private readonly blackjackHost: SharedBlackjackHost;

  private pokerView: SharedPokerViewState | null = null;
  private blackjackView: SharedBlackjackSnapshot | null = null;

  private pokerListeners: Array<(state: SharedPokerViewState | null, event?: GameEvent) => void> =
    [];
  private blackjackListeners: Array<
    (state: SharedBlackjackSnapshot | null, event?: BlackjackEvent) => void
  > = [];

  private pokerBotTimer: number | null = null;
  private pokerRunoutTimer: number | null = null;
  private bjDealerTimer: number | null = null;
  private timeoutInterval: number | null = null;

  private localSeatedPoker = false;
  private localSeatedBlackjack = false;
  private lastLocalProfileSig = '';

  public readonly poker: SharedTableSession<SharedPokerViewState, SharedPokerAction, GameEvent>;
  public readonly blackjack: SharedTableSession<
    SharedBlackjackSnapshot,
    SharedBlackjackAction,
    BlackjackEvent
  >;

  constructor(
    economy: EconomyManager,
    online: OnlineMultiplayerController,
    remotePlayers: RemotePlayersManager
  ) {
    this.economy = economy;
    this.online = online;
    this.remotePlayers = remotePlayers;

    const resolveEconId = (netPlayerId: string): string => {
      if (netPlayerId === this.online.getLocalNetworkId()) {
        return this.economy.getLocalPlayerId();
      }
      return netPlayerId;
    };

    const onEconomyMutated = () => {
      this.online.broadcastEconomyIfHost();
    };

    this.pokerHost = new SharedPokerHost(economy, resolveEconId, onEconomyMutated);
    this.blackjackHost = new SharedBlackjackHost(economy, resolveEconId, onEconomyMutated);

    this.pokerHost.subscribe((event) => {
      if (!this.isHost()) return;
      this.broadcastPokerState(event);
      this.scheduleHostPokerTimers();
      this.syncHiddenRemoteAvatars();
    });

    this.blackjackHost.subscribe((event, actorId) => {
      if (!this.isHost()) return;
      this.broadcastBlackjackState(event, actorId);
      this.scheduleHostBlackjackTimers();
      this.syncHiddenRemoteAvatars();
    });

    this.online.onTableMessage((fromPeerId, msg) => {
      this.handleTableMessage(fromPeerId, msg);
    });

    this.online.onPeerConnected((peerId) => {
      if (this.isHost()) {
        // Send latest table snapshots on connect/reconnect
        const peerPlayerId =
          this.online.getConnectedPeers().find((p) => p.peerId === peerId)?.playerId ?? peerId;
        if (this.pokerHost.getHumanCount() > 0) {
          this.online.sendTableMessage(
            {
              type: 'table_state',
              payload: this.pokerHost.buildClientEnvelope(peerPlayerId),
            },
            peerId
          );
        }
        if (this.blackjackHost.getHumanCount() > 0) {
          const snap = this.blackjackHost.buildSnapshot();
          this.online.sendTableMessage(
            {
              type: 'table_state',
              payload: {
                tableId: 'blackjack',
                revision: snap.revision,
                snapshot: snap,
              },
            },
            peerId
          );
        }
      }
    });

    this.online.onPeerDisconnected((_peerId, playerId) => {
      if (this.isHost()) {
        this.pokerHost.leaveHuman(playerId);
        this.blackjackHost.leaveHuman(playerId);
      }
    });

    this.online.onPlayerKicked((_peerId, playerId) => {
      if (this.isHost()) {
        this.pokerHost.leaveHuman(playerId, { kicked: true });
        this.blackjackHost.leaveHuman(playerId, { kicked: true });
        this.syncHiddenRemoteAvatars();
      }
    });

    const initialProfile = this.economy.getLocalProfile();
    this.lastLocalProfileSig = `${initialProfile.name}|${initialProfile.preset}`;

    this.online.subscribe((snap) => {
      const profileSig = `${snap.profileName}|${snap.profilePreset}`;
      const profileChanged = profileSig !== this.lastLocalProfileSig;
      this.lastLocalProfileSig = profileSig;

      if (snap.session.role === 'offline' || snap.session.state === 'error') {
        this.resetAllLocalViews();
      } else if (snap.session.state === 'connected' && snap.session.peerCount > 0) {
        // If local player was already seated when a friend connected, seat them into the shared table
        if (this.localSeatedPoker && (!this.pokerView || profileChanged)) {
          this.sitLocalPoker();
        }
        if (this.localSeatedBlackjack && (!this.blackjackView || profileChanged)) {
          this.sitLocalBlackjack();
        }
      }
    });

    this.poker = {
      tableId: 'poker',
      isActive: () => this.isSharedModeActive(),
      isHost: () => this.isHost(),
      getLocalPlayerId: () => this.online.getLocalNetworkId(),
      getSnapshot: () => this.pokerView,
      sitLocal: () => this.sitLocalPoker(),
      leaveLocal: () => this.leaveLocalPoker(),
      submitAction: (action) => this.submitPokerAction(action),
      setFillWithBots: (fill) => this.setPokerFillWithBots(fill),
      requestResync: () => this.requestResync('poker'),
      subscribe: (listener) => {
        this.pokerListeners.push(listener);
        return () => {
          this.pokerListeners = this.pokerListeners.filter((l) => l !== listener);
        };
      },
    };

    this.blackjack = {
      tableId: 'blackjack',
      isActive: () => this.isSharedModeActive(),
      isHost: () => this.isHost(),
      getLocalPlayerId: () => this.online.getLocalNetworkId(),
      getSnapshot: () => this.blackjackView,
      sitLocal: () => this.sitLocalBlackjack(),
      leaveLocal: () => this.leaveLocalBlackjack(),
      submitAction: (action) => this.submitBlackjackAction(action),
      setFillWithBots: (fill) => this.setBlackjackFillWithBots(fill),
      requestResync: () => this.requestResync('blackjack'),
      subscribe: (listener) => {
        this.blackjackListeners.push(listener);
        return () => {
          this.blackjackListeners = this.blackjackListeners.filter((l) => l !== listener);
        };
      },
    };

    if (typeof window !== 'undefined') {
      this.timeoutInterval = window.setInterval(() => {
        if (!this.isHost()) return;
        const now = Date.now();
        this.pokerHost.checkTurnTimeout(now);
        this.blackjackHost.checkTurnTimeout(now);
      }, 1000);
    }
  }

  public isSharedModeActive(): boolean {
    return this.online.hasConnectedPeers();
  }

  public isHost(): boolean {
    const snap = this.online.getSnapshot();
    return snap.session.role === 'host' && snap.session.state === 'connected';
  }

  public dispose(): void {
    this.clearTimers();
    if (this.timeoutInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timeoutInterval);
      this.timeoutInterval = null;
    }
  }

  private getLocalProfile() {
    const p = this.economy.getLocalProfile();
    return {
      id: this.online.getLocalNetworkId(),
      name: p.name,
      preset: p.preset,
    };
  }

  private sitLocalPoker(): void {
    this.localSeatedPoker = true;
    if (!this.isSharedModeActive()) return;
    const profile = this.getLocalProfile();
    if (this.isHost()) {
      this.pokerHost.sitHuman(profile);
    } else {
      this.online.sendTableMessage({
        type: 'table_join',
        tableId: 'poker',
        player: profile,
      });
    }
  }

  private leaveLocalPoker(): void {
    this.localSeatedPoker = false;
    if (!this.isSharedModeActive()) return;
    const myId = this.online.getLocalNetworkId();
    if (this.isHost()) {
      this.pokerHost.leaveHuman(myId);
    } else {
      this.online.sendTableMessage({
        type: 'table_leave',
        tableId: 'poker',
        playerId: myId,
      });
    }
  }

  private submitPokerAction(action: SharedPokerAction): boolean {
    if (!this.isSharedModeActive()) return false;
    const myId = this.online.getLocalNetworkId();
    if (this.isHost()) {
      return this.pokerHost.applyHumanAction(myId, action);
    }
    this.online.sendTableMessage({
      type: 'table_action',
      playerId: myId,
      payload: { tableId: 'poker', action },
    });
    return true;
  }

  private setPokerFillWithBots(fill: boolean): void {
    if (!this.isSharedModeActive()) return;
    if (this.isHost()) {
      this.pokerHost.setFillWithBots(fill);
    } else {
      this.online.sendTableMessage({
        type: 'table_config',
        tableId: 'poker',
        fillWithBots: fill,
      });
    }
  }

  private sitLocalBlackjack(): void {
    this.localSeatedBlackjack = true;
    if (!this.isSharedModeActive()) return;
    const profile = this.getLocalProfile();
    if (this.isHost()) {
      this.blackjackHost.sitHuman(profile);
    } else {
      this.online.sendTableMessage({
        type: 'table_join',
        tableId: 'blackjack',
        player: profile,
      });
    }
  }

  private leaveLocalBlackjack(): void {
    this.localSeatedBlackjack = false;
    if (!this.isSharedModeActive()) return;
    const myId = this.online.getLocalNetworkId();
    if (this.isHost()) {
      this.blackjackHost.leaveHuman(myId);
    } else {
      this.online.sendTableMessage({
        type: 'table_leave',
        tableId: 'blackjack',
        playerId: myId,
      });
    }
  }

  private submitBlackjackAction(action: SharedBlackjackAction): boolean {
    if (!this.isSharedModeActive()) return false;
    const myId = this.online.getLocalNetworkId();
    if (this.isHost()) {
      return this.blackjackHost.applyHumanAction(myId, action);
    }
    this.online.sendTableMessage({
      type: 'table_action',
      playerId: myId,
      payload: { tableId: 'blackjack', action },
    });
    return true;
  }

  private setBlackjackFillWithBots(fill: boolean): void {
    if (!this.isSharedModeActive()) return;
    if (this.isHost()) {
      this.blackjackHost.setFillWithBots(fill);
    } else {
      this.online.sendTableMessage({
        type: 'table_config',
        tableId: 'blackjack',
        fillWithBots: fill,
      });
    }
  }

  private requestResync(tableId: 'poker' | 'blackjack'): void {
    if (!this.isSharedModeActive()) return;
    if (this.isHost()) {
      if (tableId === 'poker') this.broadcastPokerState();
      else this.broadcastBlackjackState();
      return;
    }
    this.online.sendTableMessage({
      type: 'table_resync_request',
      tableId,
      playerId: this.online.getLocalNetworkId(),
    });
  }

  private handleTableMessage(fromPeerId: string, msg: ReliableChannelMessage): void {
    if (msg.type === 'table_join') {
      if (!this.isHost()) return;
      if (msg.tableId === 'poker') {
        this.pokerHost.sitHuman(msg.player);
      } else if (msg.tableId === 'blackjack') {
        this.blackjackHost.sitHuman(msg.player);
      }
      return;
    }

    if (msg.type === 'table_leave') {
      if (!this.isHost()) return;
      if (msg.tableId === 'poker') {
        this.pokerHost.leaveHuman(msg.playerId);
      } else if (msg.tableId === 'blackjack') {
        this.blackjackHost.leaveHuman(msg.playerId);
      }
      return;
    }

    if (msg.type === 'table_config') {
      if (!this.isHost()) return;
      if (msg.tableId === 'poker') {
        this.pokerHost.setFillWithBots(msg.fillWithBots);
      } else if (msg.tableId === 'blackjack') {
        this.blackjackHost.setFillWithBots(msg.fillWithBots);
      }
      return;
    }

    if (msg.type === 'table_action') {
      if (!this.isHost()) return;
      if (msg.payload.tableId === 'poker') {
        this.pokerHost.applyHumanAction(msg.playerId, msg.payload.action);
      } else if (msg.payload.tableId === 'blackjack') {
        this.blackjackHost.applyHumanAction(msg.playerId, msg.payload.action);
      }
      return;
    }

    if (msg.type === 'table_resync_request') {
      if (!this.isHost()) return;
      if (msg.tableId === 'poker') {
        this.online.sendTableMessage(
          {
            type: 'table_state',
            payload: this.pokerHost.buildClientEnvelope(msg.playerId),
          },
          fromPeerId
        );
      } else if (msg.tableId === 'blackjack') {
        const snap = this.blackjackHost.buildSnapshot();
        this.online.sendTableMessage(
          {
            type: 'table_state',
            payload: { tableId: 'blackjack', revision: snap.revision, snapshot: snap },
          },
          fromPeerId
        );
      }
      return;
    }

    if (msg.type === 'table_state') {
      if (this.isHost()) return;
      const payload = msg.payload;
      if (payload.tableId === 'poker') {
        this.pokerView = {
          snapshot: payload.snapshot,
          privatePayload: payload.privatePayload,
        };
        this.syncHiddenRemoteAvatars();
        for (const l of this.pokerListeners) {
          l(this.pokerView, payload.event);
        }
      } else if (payload.tableId === 'blackjack') {
        this.blackjackView = payload.snapshot;
        this.syncHiddenRemoteAvatars();
        for (const l of this.blackjackListeners) {
          l(this.blackjackView, payload.event);
        }
      }
    }
  }

  private broadcastPokerState(event?: GameEvent): void {
    const hostNetId = this.online.getLocalNetworkId();
    const hostEnv = this.pokerHost.buildClientEnvelope(hostNetId, event);
    this.pokerView = {
      snapshot: hostEnv.snapshot,
      privatePayload: hostEnv.privatePayload,
    };

    // Unicast per peer so each guest ONLY receives their own private hole cards
    for (const { peerId, playerId } of this.online.getConnectedPeers()) {
      const peerEnv = this.pokerHost.buildClientEnvelope(playerId, event);
      this.online.sendTableMessage(
        {
          type: 'table_state',
          payload: peerEnv,
        },
        peerId
      );
    }

    for (const l of this.pokerListeners) {
      l(this.pokerView, event);
    }
  }

  private broadcastBlackjackState(event?: BlackjackEvent, actorId?: string): void {
    const snap = this.blackjackHost.buildSnapshot();
    this.blackjackView = snap;

    this.online.sendTableMessage({
      type: 'table_state',
      payload: {
        tableId: 'blackjack',
        revision: snap.revision,
        snapshot: snap,
        event,
        actorId,
      },
    });

    for (const l of this.blackjackListeners) {
      l(this.blackjackView, event);
    }
  }

  private scheduleHostPokerTimers(): void {
    if (this.pokerBotTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.pokerBotTimer);
      this.pokerBotTimer = null;
    }
    if (this.pokerRunoutTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.pokerRunoutTimer);
      this.pokerRunoutTimer = null;
    }

    if (typeof window === 'undefined' || !this.isHost()) return;

    if (this.pokerHost.isRunoutActive()) {
      this.pokerRunoutTimer = window.setTimeout(() => {
        this.pokerHost.stepRunout();
      }, 950);
      return;
    }

    if (this.pokerHost.isActiveTurnBot()) {
      const delay = 720 + Math.floor(Math.random() * 480);
      this.pokerBotTimer = window.setTimeout(() => {
        this.pokerHost.stepBotTurn();
      }, delay);
    }
  }

  private scheduleHostBlackjackTimers(): void {
    if (this.bjDealerTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.bjDealerTimer);
      this.bjDealerTimer = null;
    }
    if (typeof window === 'undefined' || !this.isHost()) return;

    if (this.blackjackHost.getPhase() === 'dealer_turn') {
      this.bjDealerTimer = window.setTimeout(() => {
        this.blackjackHost.stepDealer();
      }, 680);
    }
  }

  private syncHiddenRemoteAvatars(): void {
    const hidden = new Set<string>();
    const myId = this.online.getLocalNetworkId();

    if (this.pokerView) {
      for (const s of this.pokerView.snapshot.seats) {
        if (s.seated && s.isHuman && s.id !== myId) {
          hidden.add(s.id);
        }
      }
    }
    if (this.blackjackView) {
      for (const s of this.blackjackView.seats) {
        if (s.occupied && s.isHuman && s.playerId && s.playerId !== myId) {
          hidden.add(s.playerId);
        }
      }
    }

    this.remotePlayers.syncHiddenPlayers(hidden);
  }

  private clearTimers(): void {
    if (typeof window === 'undefined') return;
    if (this.pokerBotTimer !== null) {
      window.clearTimeout(this.pokerBotTimer);
      this.pokerBotTimer = null;
    }
    if (this.pokerRunoutTimer !== null) {
      window.clearTimeout(this.pokerRunoutTimer);
      this.pokerRunoutTimer = null;
    }
    if (this.bjDealerTimer !== null) {
      window.clearTimeout(this.bjDealerTimer);
      this.bjDealerTimer = null;
    }
  }

  private resetAllLocalViews(): void {
    this.clearTimers();
    this.pokerView = null;
    this.blackjackView = null;
    this.localSeatedPoker = false;
    this.localSeatedBlackjack = false;
    this.remotePlayers.syncHiddenPlayers(new Set());
    for (const l of this.pokerListeners) l(null);
    for (const l of this.blackjackListeners) l(null);
  }
}
