import Peer, { DataConnection } from 'peerjs';
import {
  decodeSignalBundle,
  encodeSignalBundle,
  FastChannelMessage,
  generateRoomCode,
  isNetMessage,
  NetMessage,
  normalizeRoomCode,
  ReliableChannelMessage,
  roomCodeToPeerId,
} from './protocol';

export type SessionRole = 'offline' | 'host' | 'client';
export type SessionTransport = 'none' | 'peerjs' | 'manual_sdp';
export type SessionConnectionState = 'idle' | 'connecting' | 'connected' | 'error';

export interface SessionStatus {
  role: SessionRole;
  transport: SessionTransport;
  state: SessionConnectionState;
  roomCode: string;
  localPeerId: string;
  peerCount: number;
  rttMs: number | null;
  errorMessage: string | null;
}

export interface WebRtcSessionCallbacks {
  onStatusChange?: (status: SessionStatus) => void;
  onPeerConnected?: (peerId: string) => void;
  onPeerDisconnected?: (peerId: string) => void;
  onMessage?: (fromPeerId: string, msg: NetMessage, channel: 'reliable' | 'presence') => void;
}

interface PeerLink {
  peerId: string;
  reliable?: DataConnection | RTCDataChannel;
  presence?: DataConnection | RTCDataChannel;
  rtc?: RTCPeerConnection;
  isOpen: boolean;
}

const PUBLIC_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const ICE_GATHER_TIMEOUT_MS = 4500;
const PING_INTERVAL_MS = 3000;

function isRtcDataChannel(ch: DataConnection | RTCDataChannel): ch is RTCDataChannel {
  return typeof (ch as RTCDataChannel).readyState === 'string';
}

function sendOverChannel(ch: DataConnection | RTCDataChannel | undefined, payload: NetMessage): boolean {
  if (!ch) return false;
  try {
    if (isRtcDataChannel(ch)) {
      if (ch.readyState !== 'open') return false;
      ch.send(JSON.stringify(payload));
      return true;
    }
    if (!ch.open) return false;
    ch.send(payload);
    return true;
  } catch {
    return false;
  }
}

function closeChannel(ch: DataConnection | RTCDataChannel | undefined): void {
  if (!ch) return;
  try {
    ch.close();
  } catch {
    // Ignore close errors
  }
}

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = ICE_GATHER_TIMEOUT_MS): Promise<void> {
  if (pc.iceGatheringState === 'complete') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      pc.removeEventListener('icegatheringstatechange', onState);
      window.clearTimeout(timer);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    pc.addEventListener('icegatheringstatechange', onState);
    const timer = window.setTimeout(finish, timeoutMs);
  });
}

/**
 * Zero-backend WebRTC P2P transport supporting:
 *  1. Quick Room by Code/Invite Link via PeerJS public signaling + public STUN.
 *  2. Zero-server Manual SDP Offer/Answer fallback via native RTCPeerConnection.
 *
 * Uses two logical channels:
 *  - 'presence' (unreliable / unordered fast channel for ~18 Hz position/waddle updates)
 *  - 'reliable' (ordered reliable channel for join/leave, economy requests/state, reactions, ping)
 */
export class WebRtcSession {
  private readonly callbacks: WebRtcSessionCallbacks;
  private peer: Peer | null = null;
  private readonly links = new Map<string, PeerLink>();
  private manualPendingPc: RTCPeerConnection | null = null;
  private manualPendingPeerId: string | null = null;
  private pingTimer: number | null = null;
  private hostPeerId: string | null = null;

  private status: SessionStatus = {
    role: 'offline',
    transport: 'none',
    state: 'idle',
    roomCode: '',
    localPeerId: '',
    peerCount: 0,
    rttMs: null,
    errorMessage: null,
  };

  constructor(callbacks: WebRtcSessionCallbacks = {}) {
    this.callbacks = callbacks;
  }

  public getStatus(): SessionStatus {
    return { ...this.status };
  }

  public getConnectedPeerIds(): string[] {
    const ids: string[] = [];
    for (const [id, link] of this.links.entries()) {
      if (link.isOpen) ids.push(id);
    }
    return ids;
  }

  /**
   * Mode 1 (Host): Creates a quick room using PeerJS public broker + STUN.
   */
  public async createRoom(preferredCode?: string): Promise<string> {
    this.disconnect(false);
    const roomCode = preferredCode ? normalizeRoomCode(preferredCode) : generateRoomCode();
    const peerId = roomCodeToPeerId(roomCode);

    this.updateStatus({
      role: 'host',
      transport: 'peerjs',
      state: 'connecting',
      roomCode,
      localPeerId: peerId,
      peerCount: 0,
      rttMs: null,
      errorMessage: null,
    });

    return new Promise((resolve, reject) => {
      const peer = new Peer(peerId, {
        config: { iceServers: PUBLIC_ICE_SERVERS },
        debug: 0,
      });
      this.peer = peer;
      let opened = false;

      peer.on('open', (id) => {
        opened = true;
        this.updateStatus({
          state: 'connected',
          localPeerId: id,
          errorMessage: null,
        });
        this.startPingLoop();
        resolve(roomCode);
      });

      peer.on('connection', (conn) => {
        this.attachPeerJsConnection(conn);
      });

      peer.on('error', (err) => {
        const msg = this.describePeerError(err);
        this.updateStatus({
          state: opened ? this.status.state : 'error',
          errorMessage: msg,
        });
        if (!opened) {
          reject(new Error(msg));
        }
      });

      peer.on('disconnected', () => {
        if (this.peer === peer && !peer.destroyed) {
          try {
            peer.reconnect();
          } catch {
            // Ignore reconnect errors
          }
        }
      });
    });
  }

  /**
   * Mode 1 (Client): Joins a Host room by code using PeerJS with 2 logical channels.
   */
  public async joinRoom(rawRoomCode: string): Promise<void> {
    this.disconnect(false);
    const roomCode = normalizeRoomCode(rawRoomCode);
    if (!roomCode) {
      throw new Error('Código de sala inválido.');
    }
    const targetHostId = roomCodeToPeerId(roomCode);
    this.hostPeerId = targetHostId;

    this.updateStatus({
      role: 'client',
      transport: 'peerjs',
      state: 'connecting',
      roomCode,
      localPeerId: '',
      peerCount: 0,
      rttMs: null,
      errorMessage: null,
    });

    return new Promise((resolve, reject) => {
      const peer = new Peer({
        config: { iceServers: PUBLIC_ICE_SERVERS },
        debug: 0,
      });
      this.peer = peer;
      let settled = false;

      const connectTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          const msg = 'Tiempo de espera agotado al conectar con el Host. Prueba el Fallback manual.';
          this.updateStatus({ state: 'error', errorMessage: msg });
          reject(new Error(msg));
        }
      }, 12000);

      peer.on('open', (id) => {
        this.updateStatus({ localPeerId: id });

        const reliableConn = peer.connect(targetHostId, {
          label: 'reliable',
          reliable: true,
        });
        const presenceConn = peer.connect(targetHostId, {
          label: 'presence',
          reliable: false,
        });

        this.attachPeerJsConnection(reliableConn, () => {
          if (!settled) {
            settled = true;
            window.clearTimeout(connectTimeout);
            this.updateStatus({ state: 'connected', errorMessage: null });
            this.startPingLoop();
            resolve();
          }
        });
        this.attachPeerJsConnection(presenceConn);
      });

      peer.on('error', (err) => {
        const msg = this.describePeerError(err);
        this.updateStatus({ state: 'error', errorMessage: msg });
        if (!settled) {
          settled = true;
          window.clearTimeout(connectTimeout);
          reject(new Error(msg));
        }
      });
    });
  }

  /**
   * Mode 2 (Fallback Host): Creates a serverless RTCPeerConnection Offer token (PG1:...)
   * with both reliable and fast unreliable DataChannels.
   */
  public async createManualOffer(): Promise<string> {
    if (this.status.transport !== 'manual_sdp' || this.status.role !== 'host') {
      this.disconnect(false);
    }
    const roomCode = this.status.roomCode || generateRoomCode();
    const peerId = `manual-guest-${Math.random().toString(36).slice(2, 7)}`;

    const pc = new RTCPeerConnection({ iceServers: PUBLIC_ICE_SERVERS });
    this.manualPendingPc = pc;
    this.manualPendingPeerId = peerId;

    const reliable = pc.createDataChannel('reliable', { ordered: true });
    const presence = pc.createDataChannel('presence', { ordered: false, maxRetransmits: 0 });

    const link: PeerLink = { peerId, reliable, presence, rtc: pc, isOpen: false };
    this.links.set(peerId, link);
    this.bindRtcDataChannel(peerId, reliable, 'reliable');
    this.bindRtcDataChannel(peerId, presence, 'presence');
    this.bindRtcConnectionState(peerId, pc);

    this.updateStatus({
      role: 'host',
      transport: 'manual_sdp',
      state: 'connecting',
      roomCode,
      localPeerId: this.status.localPeerId || `manual-host-${roomCode}`,
      errorMessage: null,
    });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);

    if (!pc.localDescription?.sdp) {
      throw new Error('No se pudo generar la oferta WebRTC.');
    }

    return encodeSignalBundle({
      v: 1,
      kind: 'offer',
      sdp: pc.localDescription.sdp,
      roomCode,
    });
  }

  /**
   * Mode 2 (Fallback Client): Accepts a Host Offer token and returns a copyable Answer token.
   */
  public async acceptManualOffer(offerToken: string): Promise<string> {
    const bundle = decodeSignalBundle(offerToken);
    if (!bundle || bundle.kind !== 'offer') {
      throw new Error('Código de Oferta inválido (debe empezar por PG1:).');
    }

    this.disconnect(false);
    const roomCode = bundle.roomCode || 'MANUAL';
    const hostId = `manual-host-${roomCode}`;
    this.hostPeerId = hostId;

    const pc = new RTCPeerConnection({ iceServers: PUBLIC_ICE_SERVERS });
    const link: PeerLink = { peerId: hostId, rtc: pc, isOpen: false };
    this.links.set(hostId, link);
    this.bindRtcConnectionState(hostId, pc);

    pc.ondatachannel = (ev) => {
      const ch = ev.channel;
      const kind = ch.label === 'presence' ? 'presence' : 'reliable';
      if (kind === 'presence') link.presence = ch;
      else link.reliable = ch;
      this.bindRtcDataChannel(hostId, ch, kind);
    };

    this.updateStatus({
      role: 'client',
      transport: 'manual_sdp',
      state: 'connecting',
      roomCode,
      localPeerId: `manual-client-${Math.random().toString(36).slice(2, 7)}`,
      errorMessage: null,
    });

    await pc.setRemoteDescription({ type: 'offer', sdp: bundle.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc);

    if (!pc.localDescription?.sdp) {
      throw new Error('No se pudo generar la respuesta WebRTC.');
    }

    return encodeSignalBundle({
      v: 1,
      kind: 'answer',
      sdp: pc.localDescription.sdp,
      roomCode,
    });
  }

  /**
   * Mode 2 (Fallback Host): Completes the direct P2P handshake with the Guest's Answer token.
   */
  public async acceptManualAnswer(answerToken: string): Promise<void> {
    const bundle = decodeSignalBundle(answerToken);
    if (!bundle || bundle.kind !== 'answer') {
      throw new Error('Código de Respuesta inválido (debe empezar por PG1:).');
    }
    if (!this.manualPendingPc || !this.manualPendingPeerId) {
      throw new Error('Genera primero una Oferta SDP antes de pegar la Respuesta.');
    }
    const pc = this.manualPendingPc;
    this.manualPendingPc = null;
    this.manualPendingPeerId = null;

    await pc.setRemoteDescription({ type: 'answer', sdp: bundle.sdp });
  }

  /**
   * Sends a message over the reliable ordered channel to one peer or all peers.
   */
  public sendReliable(msg: ReliableChannelMessage, targetPeerId?: string): void {
    if (targetPeerId) {
      const link = this.links.get(targetPeerId);
      sendOverChannel(link?.reliable, msg);
      return;
    }
    for (const link of this.links.values()) {
      sendOverChannel(link.reliable, msg);
    }
  }

  /**
   * Sends a presence update over the fast unreliable channel (falls back to reliable if needed).
   */
  public sendPresence(msg: FastChannelMessage, excludePeerId?: string): void {
    for (const [id, link] of this.links.entries()) {
      if (excludePeerId && id === excludePeerId) continue;
      if (!sendOverChannel(link.presence, msg)) {
        sendOverChannel(link.reliable, msg);
      }
    }
  }

  /**
   * Sends a reliable message to all peers except `excludePeerId` (used by Host to relay events).
   */
  public broadcastReliableExcept(msg: ReliableChannelMessage, excludePeerId: string): void {
    for (const [id, link] of this.links.entries()) {
      if (id === excludePeerId) continue;
      sendOverChannel(link.reliable, msg);
    }
  }

  /**
   * Closes and removes a single peer link (used by Host to kick a guest).
   */
  public disconnectPeer(peerId: string, options?: { silent?: boolean }): boolean {
    const link = this.links.get(peerId);
    if (!link) return false;
    const wasOpen = link.isOpen;
    closeChannel(link.reliable);
    closeChannel(link.presence);
    try {
      link.rtc?.close();
    } catch {
      // Ignore close errors
    }
    this.links.delete(peerId);
    this.refreshPeerCount();

    if (!options?.silent && wasOpen) {
      this.callbacks.onPeerDisconnected?.(peerId);
    }
    return true;
  }

  public disconnect(emitStatus = true): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }

    for (const link of this.links.values()) {
      closeChannel(link.reliable);
      closeChannel(link.presence);
      try {
        link.rtc?.close();
      } catch {
        // Ignore close errors
      }
    }
    this.links.clear();
    this.manualPendingPc = null;
    this.manualPendingPeerId = null;
    this.hostPeerId = null;

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // Ignore destroy errors
      }
      this.peer = null;
    }

    if (emitStatus) {
      this.updateStatus({
        role: 'offline',
        transport: 'none',
        state: 'idle',
        roomCode: '',
        localPeerId: '',
        peerCount: 0,
        rttMs: null,
        errorMessage: null,
      });
    }
  }

  private attachPeerJsConnection(conn: DataConnection, onOpenCb?: () => void): void {
    const peerId = conn.peer;
    const kind: 'reliable' | 'presence' = conn.label === 'presence' ? 'presence' : 'reliable';

    let link = this.links.get(peerId);
    if (!link) {
      link = { peerId, isOpen: false };
      this.links.set(peerId, link);
    }

    if (kind === 'presence') {
      link.presence = conn;
    } else {
      link.reliable = conn;
    }

    conn.on('open', () => {
      if (!link) return;
      const wasOpen = link.isOpen;
      if (kind === 'reliable') {
        link.isOpen = true;
      }
      this.refreshPeerCount();
      if (!wasOpen && link.isOpen) {
        this.callbacks.onPeerConnected?.(peerId);
      }
      onOpenCb?.();
    });

    conn.on('data', (raw) => {
      this.handleIncomingRaw(peerId, raw, kind);
    });

    const handleClose = () => {
      if (kind === 'reliable') {
        this.removeLink(peerId);
      } else if (link) {
        link.presence = undefined;
      }
    };

    conn.on('close', handleClose);
    conn.on('error', handleClose);
  }

  private bindRtcDataChannel(
    peerId: string,
    ch: RTCDataChannel,
    kind: 'reliable' | 'presence'
  ): void {
    ch.onopen = () => {
      const link = this.links.get(peerId);
      if (!link) return;
      const wasOpen = link.isOpen;
      if (kind === 'reliable') {
        link.isOpen = true;
      }
      this.refreshPeerCount();
      if (this.status.state !== 'connected' && link.isOpen) {
        this.updateStatus({ state: 'connected', errorMessage: null });
        this.startPingLoop();
      }
      if (!wasOpen && link.isOpen) {
        this.callbacks.onPeerConnected?.(peerId);
      }
    };

    ch.onmessage = (ev) => {
      try {
        const parsed = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
        this.handleIncomingRaw(peerId, parsed, kind);
      } catch {
        // Ignore malformed packets
      }
    };

    ch.onclose = () => {
      if (kind === 'reliable') {
        this.removeLink(peerId);
      }
    };
  }

  private bindRtcConnectionState(peerId: string, pc: RTCPeerConnection): void {
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.removeLink(peerId);
      }
    };
  }

  private handleIncomingRaw(
    fromPeerId: string,
    raw: unknown,
    channel: 'reliable' | 'presence'
  ): void {
    if (!isNetMessage(raw)) return;

    if (raw.type === 'ping') {
      this.sendReliable({ type: 'pong', ts: raw.ts }, fromPeerId);
      return;
    }

    if (raw.type === 'pong') {
      const rtt = Math.max(1, Math.round(Date.now() - raw.ts));
      this.updateStatus({ rttMs: rtt });
      return;
    }

    this.callbacks.onMessage?.(fromPeerId, raw, channel);
  }

  private removeLink(peerId: string): void {
    const link = this.links.get(peerId);
    if (!link) return;
    const wasOpen = link.isOpen;
    closeChannel(link.reliable);
    closeChannel(link.presence);
    try {
      link.rtc?.close();
    } catch {
      // Ignore
    }
    this.links.delete(peerId);
    this.refreshPeerCount();

    if (wasOpen) {
      this.callbacks.onPeerDisconnected?.(peerId);
    }

    // If client lost connection to host, surface error cleanly
    if (this.status.role === 'client' && peerId === this.hostPeerId) {
      this.updateStatus({
        state: 'error',
        rttMs: null,
        errorMessage: 'Se perdió la conexión con el Host.',
      });
    }
  }

  private startPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
    }
    this.pingTimer = window.setInterval(() => {
      if (this.links.size === 0) return;
      this.sendReliable({ type: 'ping', ts: Date.now() });
    }, PING_INTERVAL_MS);
  }

  private refreshPeerCount(): void {
    const count = this.getConnectedPeerIds().length;
    if (count !== this.status.peerCount) {
      this.updateStatus({ peerCount: count });
    }
  }

  private updateStatus(partial: Partial<SessionStatus>): void {
    this.status = { ...this.status, ...partial };
    this.callbacks.onStatusChange?.(this.getStatus());
  }

  private describePeerError(err: unknown): string {
    const type = (err as { type?: string })?.type;
    if (type === 'unavailable-id') {
      return 'Ese código de sala ya está en uso. Prueba a crear otro.';
    }
    if (type === 'peer-unavailable') {
      return 'Sala no encontrada. Comprueba el código o usa el Fallback manual.';
    }
    if (type === 'network' || type === 'server-error' || type === 'socket-error') {
      return 'No se pudo conectar al broker público. Usa el Fallback manual (SDP).';
    }
    return (err as { message?: string })?.message || 'Error de conexión WebRTC.';
  }
}
