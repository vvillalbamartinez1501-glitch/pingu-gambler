import { EconomyManager, EconomyMode } from '../economy/economyManager';
import { NetMessage, ReactionKind, ReliableChannelMessage } from '../net/protocol';
import { SessionStatus, WebRtcSession } from '../net/webrtcSession';
import { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';
import { RemotePlayersManager } from '../world3d/remotePlayersManager';
import { LocalMultiplayerSimulator } from './localSimulator';
import { PlayerActivity, PlayerAnimState, PlayerPresence } from './presence';

export interface LocalPresenceInput {
  position: { x: number; y: number; z: number };
  rotationY: number;
  activity: PlayerActivity;
  animState: PlayerAnimState;
}

export interface OnlineControllerSnapshot {
  session: SessionStatus;
  profileName: string;
  profilePreset: ChibiPenguinPreset;
  isOnline: boolean;
}

export interface KickNotice {
  reason: string;
  roomCode: string;
}

export interface KickPlayerResult {
  ok: boolean;
  error?: string;
}

export interface OnlineControllerOptions {
  /** Delay (ms) before Host closes a kicked peer's DataChannel so `player_kicked` flushes cleanly. */
  kickCloseDelayMs?: number;
}

const PRESENCE_SEND_INTERVAL_MS = 55; // ~18 Hz
const PRESENCE_HEARTBEAT_MS = 1200;

/**
 * Coordinates real WebRTC P2P multiplayer sessions on top of:
 *  - WebRtcSession (PeerJS room code OR zero-server manual SDP fallback)
 *  - EconomyManager (Host-authoritative competitive & shared_pot sync)
 *  - RemotePlayersManager (3D Chibi Vinyl penguins + lerp + reactions)
 *  - LocalMultiplayerSimulator (automatically disabled when online)
 */
export class OnlineMultiplayerController {
  private readonly economy: EconomyManager;
  private readonly remotePlayers: RemotePlayersManager;
  private readonly simulator: LocalMultiplayerSimulator;
  private readonly session: WebRtcSession;

  private listeners: Array<(snap: OnlineControllerSnapshot) => void> = [];
  private tableMessageListeners: Array<
    (fromPeerId: string, msg: ReliableChannelMessage) => void
  > = [];
  private peerDisconnectListeners: Array<(peerId: string, playerId: string) => void> = [];
  private peerConnectListeners: Array<(peerId: string) => void> = [];
  private playerKickedListeners: Array<
    (peerId: string | null, playerId: string, reason: string) => void
  > = [];
  private kickedNoticeListeners: Array<(notice: KickNotice) => void> = [];
  private peerToPlayerId = new Map<string, string>();
  private kickedPlayerIds = new Set<string>();
  private kickedPeerIds = new Set<string>();
  private kickCloseTimers = new Map<string, number>();
  private readonly kickCloseDelayMs: number;
  private reqCounter = 0;

  // Saved single-player state restored cleanly when leaving an online room
  private preSessionBackup: {
    mode: EconomyMode;
    balance: number;
    startingChips: number;
  } | null = null;

  private lastPresenceSentAt = 0;
  private lastPresenceSignature = '';
  private applyingRemoteEconomy = false;

  constructor(
    economy: EconomyManager,
    remotePlayers: RemotePlayersManager,
    simulator: LocalMultiplayerSimulator,
    session?: WebRtcSession,
    options?: OnlineControllerOptions
  ) {
    this.economy = economy;
    this.remotePlayers = remotePlayers;
    this.simulator = simulator;
    this.kickCloseDelayMs = options?.kickCloseDelayMs ?? 80;

    this.session =
      session ??
      new WebRtcSession({
        onStatusChange: () => {
          this.emit();
        },
        onPeerConnected: (peerId) => {
          this.handlePeerConnected(peerId);
        },
        onPeerDisconnected: (peerId) => {
          this.handlePeerDisconnected(peerId);
        },
        onMessage: (fromPeerId, msg) => {
          this.handleMessage(fromPeerId, msg);
        },
      });

    // Observe local game debits/credits so Host broadcasts state and Clients send requests
    this.economy.setOperationObserver((ev) => {
      if (this.applyingRemoteEconomy) return;
      const st = this.session.getStatus();
      if (st.role === 'offline' || st.state !== 'connected') return;

      const isLocalPlayerOp = ev.playerId === this.economy.getLocalPlayerId();
      if (!isLocalPlayerOp) return;

      if (st.role === 'host') {
        this.broadcastAuthoritativeEconomy();
        if (ev.op === 'credit' && ev.amount > 0 && ev.reason !== 'Recarga') {
          this.broadcastLocalReaction(ev.amount >= 250 ? 'jackpot' : 'win');
        }
      } else if (st.role === 'client') {
        this.reqCounter += 1;
        const myNetId = this.getLocalNetworkId();
        this.session.sendReliable({
          type: 'economy_request',
          reqId: `req-${this.reqCounter}`,
          playerId: myNetId,
          op: ev.op,
          amount: ev.amount,
          reason: ev.reason,
        });
        if (ev.op === 'credit' && ev.amount > 0 && ev.reason !== 'Recarga') {
          this.broadcastLocalReaction(ev.amount >= 250 ? 'jackpot' : 'win');
        }
      }
    });
  }

  public subscribe(listener: (snap: OnlineControllerSnapshot) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public onTableMessage(
    listener: (fromPeerId: string, msg: ReliableChannelMessage) => void
  ): () => void {
    this.tableMessageListeners.push(listener);
    return () => {
      this.tableMessageListeners = this.tableMessageListeners.filter((l) => l !== listener);
    };
  }

  public onPeerConnected(listener: (peerId: string) => void): () => void {
    this.peerConnectListeners.push(listener);
    return () => {
      this.peerConnectListeners = this.peerConnectListeners.filter((l) => l !== listener);
    };
  }

  public onPeerDisconnected(listener: (peerId: string, playerId: string) => void): () => void {
    this.peerDisconnectListeners.push(listener);
    return () => {
      this.peerDisconnectListeners = this.peerDisconnectListeners.filter((l) => l !== listener);
    };
  }

  public onPlayerKicked(
    listener: (peerId: string | null, playerId: string, reason: string) => void
  ): () => void {
    this.playerKickedListeners.push(listener);
    return () => {
      this.playerKickedListeners = this.playerKickedListeners.filter((l) => l !== listener);
    };
  }

  public onKicked(listener: (notice: KickNotice) => void): () => void {
    this.kickedNoticeListeners.push(listener);
    return () => {
      this.kickedNoticeListeners = this.kickedNoticeListeners.filter((l) => l !== listener);
    };
  }

  public getKickedPlayerIds(): string[] {
    return Array.from(this.kickedPlayerIds);
  }

  public isHost(): boolean {
    const st = this.session.getStatus();
    return st.role === 'host' && st.state === 'connected';
  }

  /**
   * Host-only: kicks a remote player from the room, notifies them reliably,
   * triggers clean table/economy cleanup, removes their 3D avatar, and closes the P2P link.
   */
  public kickPlayer(
    playerId: string,
    reason = 'Expulsado por el anfitrión'
  ): KickPlayerResult {
    const st = this.session.getStatus();
    if (st.role !== 'host') {
      return { ok: false, error: 'Solo el anfitrión puede expulsar jugadores.' };
    }
    if (
      !playerId ||
      playerId === this.economy.getLocalPlayerId() ||
      playerId === this.getLocalNetworkId()
    ) {
      return { ok: false, error: 'No puedes expulsarte a ti mismo.' };
    }

    const peerId = this.getPeerIdForPlayerId(playerId);
    const econEntry = this.economy
      .getLeaderboard()
      .find((e) => e.playerId === playerId && !e.isLocal && !e.isBot);
    const hasRemote = this.remotePlayers.hasPlayer(playerId);

    if (!peerId && !econEntry && !hasRemote) {
      return { ok: false, error: 'Jugador no encontrado en la sala.' };
    }

    const cleanReason = reason.trim() || 'Expulsado por el anfitrión';
    this.kickedPlayerIds.add(playerId);
    if (peerId) {
      this.kickedPeerIds.add(peerId);
      this.session.sendReliable(
        {
          type: 'player_kicked',
          playerId,
          reason: cleanReason,
        },
        peerId
      );
      this.peerToPlayerId.delete(peerId);
    }

    // Notify shared tables BEFORE unregistering from economy so active shared-pot bets can resolve/refund cleanly
    for (const listener of this.playerKickedListeners) {
      listener(peerId, playerId, cleanReason);
    }

    this.remotePlayers.removePlayer(playerId);
    this.economy.unregisterPlayer(playerId);

    if (peerId) {
      this.session.broadcastReliableExcept({ type: 'leave', playerId }, peerId);
      this.schedulePeerDisconnect(peerId);
    } else {
      this.session.sendReliable({ type: 'leave', playerId });
    }
    this.broadcastAuthoritativeEconomy();
    this.emit();

    return { ok: true };
  }

  public sendTableMessage(msg: ReliableChannelMessage, targetPeerId?: string): void {
    const st = this.session.getStatus();
    if (st.role === 'offline' || st.state !== 'connected') return;
    this.session.sendReliable(msg, targetPeerId);
  }

  public getConnectedPeers(): Array<{ peerId: string; playerId: string }> {
    return this.session.getConnectedPeerIds().map((peerId) => ({
      peerId,
      playerId: this.peerToPlayerId.get(peerId) ?? peerId,
    }));
  }

  public getPeerIdForPlayerId(playerId: string): string | null {
    for (const [peerId, pid] of this.peerToPlayerId.entries()) {
      if (pid === playerId) return peerId;
    }
    return this.session.getConnectedPeerIds().includes(playerId) ? playerId : null;
  }

  public getLocalNetworkId(): string {
    const st = this.session.getStatus();
    return st.localPeerId || this.economy.getLocalPlayerId();
  }

  public hasConnectedPeers(): boolean {
    const st = this.session.getStatus();
    return st.role !== 'offline' && st.state === 'connected' && st.peerCount > 0;
  }

  public getSnapshot(): OnlineControllerSnapshot {
    const session = this.session.getStatus();
    const profile = this.economy.getLocalProfile();
    return {
      session,
      profileName: profile.name,
      profilePreset: profile.preset,
      isOnline: session.role !== 'offline',
    };
  }

  public setLocalProfile(name: string, preset: ChibiPenguinPreset): void {
    this.economy.setLocalProfile(name, preset);
    this.lastPresenceSignature = '';
    const st = this.session.getStatus();
    if (st.state === 'connected') {
      const profile = this.economy.getLocalProfile();
      if (st.role === 'client') {
        this.session.sendReliable({
          type: 'join',
          player: {
            id: this.getLocalNetworkId(),
            name: profile.name,
            preset: profile.preset,
          },
        });
      } else if (st.role === 'host') {
        this.broadcastAuthoritativeEconomy();
      }
    }
    this.emit();
  }

  public async createRoom(preferredCode?: string): Promise<string> {
    this.prepareForOnlineSession();
    try {
      const code = await this.session.createRoom(preferredCode);
      this.emit();
      return code;
    } catch (err) {
      this.emit();
      throw err;
    }
  }

  public async joinRoom(roomCode: string): Promise<void> {
    this.prepareForOnlineSession();
    try {
      await this.session.joinRoom(roomCode);
      this.emit();
    } catch (err) {
      this.emit();
      throw err;
    }
  }

  public async createManualOffer(): Promise<string> {
    this.prepareForOnlineSession();
    const token = await this.session.createManualOffer();
    this.emit();
    return token;
  }

  public async acceptManualOffer(offerToken: string): Promise<string> {
    this.prepareForOnlineSession();
    const answer = await this.session.acceptManualOffer(offerToken);
    this.emit();
    return answer;
  }

  public async acceptManualAnswer(answerToken: string): Promise<void> {
    await this.session.acceptManualAnswer(answerToken);
    this.emit();
  }

  /**
   * Leaves the active online room cleanly and restores the local single-player session.
   */
  public leaveRoom(): void {
    const st = this.session.getStatus();
    if (st.role !== 'offline') {
      this.session.sendReliable({
        type: 'leave',
        playerId: this.getLocalNetworkId(),
      });
    }

    this.resetToSoloSession();
    this.emit();
  }

  private resetToSoloSession(): void {
    this.clearKickTimers();
    this.session.disconnect(true);
    this.peerToPlayerId.clear();
    this.kickedPlayerIds.clear();
    this.kickedPeerIds.clear();
    this.remotePlayers.clear();
    this.economy.clearRemotePlayers();

    if (this.preSessionBackup) {
      const backup = this.preSessionBackup;
      this.preSessionBackup = null;
      this.applyingRemoteEconomy = true;
      try {
        this.economy.setMode(backup.mode, { startingChips: backup.startingChips });
        this.economy.registerPlayer({
          id: this.economy.getLocalPlayerId(),
          name: this.economy.getLocalProfile().name,
          preset: this.economy.getLocalProfile().preset,
          balance: backup.balance,
          isLocal: true,
        });
      } finally {
        this.applyingRemoteEconomy = false;
      }
    }
  }

  private handleLocalKicked(reason: string): void {
    const roomCode = this.session.getStatus().roomCode;
    this.resetToSoloSession();
    this.emit();
    const notice: KickNotice = {
      reason: reason || 'Expulsado por el anfitrión',
      roomCode,
    };
    for (const listener of this.kickedNoticeListeners) {
      listener(notice);
    }
  }

  private schedulePeerDisconnect(peerId: string): void {
    const existing = this.kickCloseTimers.get(peerId);
    if (existing !== undefined && typeof window !== 'undefined') {
      window.clearTimeout(existing);
      this.kickCloseTimers.delete(peerId);
    }
    if (this.kickCloseDelayMs <= 0 || typeof window === 'undefined') {
      this.session.disconnectPeer(peerId, { silent: true });
      return;
    }
    const timer = window.setTimeout(() => {
      this.kickCloseTimers.delete(peerId);
      this.session.disconnectPeer(peerId, { silent: true });
    }, this.kickCloseDelayMs);
    this.kickCloseTimers.set(peerId, timer);
  }

  private clearKickTimers(): void {
    if (typeof window !== 'undefined') {
      for (const timer of this.kickCloseTimers.values()) {
        window.clearTimeout(timer);
      }
    }
    this.kickCloseTimers.clear();
  }

  /**
   * Broadcasts local player presence over the fast channel (~18 Hz throttled).
   */
  public update(local: LocalPresenceInput): void {
    const st = this.session.getStatus();
    if (st.role === 'offline' || st.state !== 'connected' || st.peerCount === 0) {
      return;
    }

    const now = Date.now();
    if (now - this.lastPresenceSentAt < PRESENCE_SEND_INTERVAL_MS) {
      return;
    }

    const profile = this.economy.getLocalProfile();
    const rx = Math.round(local.position.x * 100) / 100;
    const ry = Math.round(local.position.y * 100) / 100;
    const rz = Math.round(local.position.z * 100) / 100;
    const rot = Math.round(local.rotationY * 100) / 100;
    const sig = `${rx}|${ry}|${rz}|${rot}|${local.activity}|${local.animState}|${profile.name}|${profile.preset}`;

    if (sig === this.lastPresenceSignature && now - this.lastPresenceSentAt < PRESENCE_HEARTBEAT_MS) {
      return;
    }

    this.lastPresenceSentAt = now;
    this.lastPresenceSignature = sig;

    const presence: PlayerPresence = {
      id: this.getLocalNetworkId(),
      name: profile.name,
      preset: profile.preset,
      position: { x: rx, y: ry, z: rz },
      rotationY: rot,
      activity: local.activity,
      animState: local.animState,
      updatedAt: now,
    };

    this.session.sendPresence({ type: 'presence', presence });
  }

  /**
   * Host-only: syncs economy mode / reset changes immediately to all connected guests.
   */
  public broadcastEconomyIfHost(): void {
    const st = this.session.getStatus();
    if (st.role === 'host' && st.state === 'connected') {
      this.broadcastAuthoritativeEconomy();
    }
  }

  public broadcastLocalReaction(reaction: ReactionKind): void {
    const st = this.session.getStatus();
    if (st.role === 'offline' || st.state !== 'connected') return;
    this.session.sendReliable({
      type: 'reaction_event',
      playerId: this.getLocalNetworkId(),
      reaction,
    });
  }

  public dispose(): void {
    this.economy.setOperationObserver(null);
    this.leaveRoom();
  }

  private prepareForOnlineSession(): void {
    // Always disable local mock bots when entering an online room
    if (this.simulator.isEnabled()) {
      this.simulator.setEnabled(false);
    }

    if (!this.preSessionBackup) {
      this.preSessionBackup = {
        mode: this.economy.getMode(),
        balance: this.economy.getPlayerBalance(this.economy.getLocalPlayerId()),
        startingChips: this.economy.getStartingChips(),
      };
    }

    this.clearKickTimers();
    this.kickedPlayerIds.clear();
    this.kickedPeerIds.clear();
    this.remotePlayers.clear();
    this.economy.clearRemotePlayers();
  }

  private handlePeerConnected(peerId: string): void {
    const st = this.session.getStatus();
    const profile = this.economy.getLocalProfile();

    if (st.role === 'client') {
      // Introduce ourselves to the Host
      this.session.sendReliable({
        type: 'join',
        player: {
          id: this.getLocalNetworkId(),
          name: profile.name,
          preset: profile.preset,
        },
      });
    } else if (st.role === 'host') {
      // Send current authoritative economy snapshot to the newly connected peer
      this.session.sendReliable(
        {
          type: 'economy_state',
          state: this.buildHostEconomyState(),
        },
        peerId
      );
    }
    for (const listener of this.peerConnectListeners) {
      listener(peerId);
    }
    this.emit();
  }

  private handlePeerDisconnected(peerId: string): void {
    if (this.session.getStatus().role === 'host' && this.kickedPeerIds.has(peerId) && !this.peerToPlayerId.has(peerId)) {
      this.emit();
      return;
    }

    const playerId = this.peerToPlayerId.get(peerId) ?? peerId;
    this.peerToPlayerId.delete(peerId);
    this.remotePlayers.removePlayer(playerId);
    this.economy.unregisterPlayer(playerId);

    for (const listener of this.peerDisconnectListeners) {
      listener(peerId, playerId);
    }

    if (this.session.getStatus().role === 'host') {
      this.session.broadcastReliableExcept({ type: 'leave', playerId }, peerId);
      this.broadcastAuthoritativeEconomy();
    }
    this.emit();
  }

  private handleMessage(fromPeerId: string, msg: NetMessage): void {
    const st = this.session.getStatus();

    if (msg.type === 'player_kicked') {
      if (st.role !== 'client') return;
      if (msg.playerId && msg.playerId !== this.getLocalNetworkId()) return;
      this.handleLocalKicked(msg.reason || 'Expulsado por el anfitrión');
      return;
    }

    // Host ignores traffic from already-kicked peers (and rejects re-entry attempts)
    if (st.role === 'host' && this.kickedPeerIds.has(fromPeerId)) {
      if (msg.type === 'join') {
        this.session.sendReliable(
          {
            type: 'player_kicked',
            playerId: msg.player.id,
            reason: 'No puedes volver a entrar a esta sala.',
          },
          fromPeerId
        );
        this.schedulePeerDisconnect(fromPeerId);
      }
      return;
    }

    if (msg.type === 'presence') {
      const p = msg.presence;
      if (p.id === this.getLocalNetworkId()) return;
      if (st.role === 'host' && this.kickedPlayerIds.has(p.id)) {
        this.kickedPeerIds.add(fromPeerId);
        this.schedulePeerDisconnect(fromPeerId);
        return;
      }
      this.peerToPlayerId.set(fromPeerId, p.id);
      this.remotePlayers.upsertPlayer(p);
      this.economy.setPlayerActivity(p.id, p.activity);

      // Host relays guest presence to all other guests
      if (st.role === 'host') {
        this.session.sendPresence(msg, fromPeerId);
      }
      return;
    }

    if (msg.type === 'join') {
      if (st.role !== 'host') return;
      const { id, name, preset } = msg.player;
      if (this.kickedPlayerIds.has(id)) {
        this.kickedPeerIds.add(fromPeerId);
        this.session.sendReliable(
          {
            type: 'player_kicked',
            playerId: id,
            reason: 'No puedes volver a entrar a esta sala.',
          },
          fromPeerId
        );
        this.schedulePeerDisconnect(fromPeerId);
        return;
      }
      this.peerToPlayerId.set(fromPeerId, id);
      this.economy.registerPlayer({
        id,
        name,
        preset,
        activity: 'roaming',
        balance: this.economy.getStartingChips(),
        isBot: false,
      });
      this.broadcastAuthoritativeEconomy();
      return;
    }

    if (msg.type === 'leave') {
      this.remotePlayers.removePlayer(msg.playerId);
      this.economy.unregisterPlayer(msg.playerId);
      if (st.role === 'host') {
        this.session.broadcastReliableExcept(msg, fromPeerId);
        this.broadcastAuthoritativeEconomy();
      }
      return;
    }

    if (msg.type === 'economy_request') {
      if (st.role !== 'host') return;
      const targetId = msg.playerId;
      if (this.kickedPlayerIds.has(targetId)) {
        this.session.sendReliable(
          {
            type: 'economy_response',
            reqId: msg.reqId,
            ok: false,
            balance: 0,
            error: 'rejected_by_host',
          },
          fromPeerId
        );
        return;
      }
      // Ensure player is registered on Host even if join packet arrived out of order
      if (this.economy.getLeaderboard().every((e) => e.playerId !== targetId)) {
        this.economy.registerPlayer({
          id: targetId,
          name: 'Invitado',
          balance: this.economy.getStartingChips(),
          isBot: false,
        });
      }

      const result =
        msg.op === 'debit'
          ? this.economy.requestDebit(msg.amount, msg.reason, targetId)
          : this.economy.reportCredit(msg.amount, msg.reason, targetId);

      this.session.sendReliable(
        {
          type: 'economy_response',
          reqId: msg.reqId,
          ok: result.ok,
          balance: result.balance,
          error: result.error,
        },
        fromPeerId
      );

      this.broadcastAuthoritativeEconomy();
      return;
    }

    if (msg.type === 'economy_state') {
      if (st.role !== 'client') return;
      this.applyingRemoteEconomy = true;
      try {
        this.economy.applyAuthoritativeState(msg.state, this.getLocalNetworkId());
      } finally {
        this.applyingRemoteEconomy = false;
      }
      return;
    }

    if (msg.type === 'reaction_event') {
      if (msg.playerId !== this.getLocalNetworkId()) {
        const mapped: 'win' | 'lose' =
          msg.reaction === 'win' || msg.reaction === 'jackpot' ? 'win' : 'lose';
        const duration = msg.reaction === 'jackpot' ? 2.6 : 1.7;
        this.remotePlayers.triggerReaction(msg.playerId, mapped, duration);
      }
      if (st.role === 'host') {
        this.session.broadcastReliableExcept(msg, fromPeerId);
      }
      return;
    }

    if (
      msg.type === 'table_join' ||
      msg.type === 'table_leave' ||
      msg.type === 'table_config' ||
      msg.type === 'table_action' ||
      msg.type === 'table_state' ||
      msg.type === 'table_resync_request'
    ) {
      for (const listener of this.tableMessageListeners) {
        listener(fromPeerId, msg);
      }
    }
  }

  private buildHostEconomyState() {
    const raw = this.economy.exportAuthoritativeState();
    const hostLocalId = this.economy.getLocalPlayerId();
    const hostNetId = this.getLocalNetworkId();
    return {
      ...raw,
      players: raw.players.map((p) => (p.id === hostLocalId ? { ...p, id: hostNetId } : p)),
    };
  }

  private broadcastAuthoritativeEconomy(): void {
    this.session.sendReliable({
      type: 'economy_state',
      state: this.buildHostEconomyState(),
    });
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
