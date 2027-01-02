import type {
  EconomyMode,
  SharedPotTransaction,
} from '../economy/economyManager';
import type { PlayerActivity, PlayerPresence } from '../multiplayer/presence';
import type {
  SharedTableAction,
  SharedTableId,
  SharedTablePlayerProfile,
  SharedTableStatePayload,
} from '../multiplayer/sharedTableSession';
import type { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';

export type ReactionKind = 'win' | 'lose' | 'jackpot' | 'bust';

export interface NetworkPlayerEconomy {
  id: string;
  name: string;
  preset: ChibiPenguinPreset;
  balance: number;
  activity: PlayerActivity;
}

export interface NetworkEconomyState {
  mode: EconomyMode;
  startingChips: number;
  sharedPotBalance: number;
  players: NetworkPlayerEconomy[];
  sharedPotHistory: SharedPotTransaction[];
  revision: number;
}

// Fast unreliable channel messages (ordered: false, maxRetransmits: 0, ~18 Hz)
export type FastChannelMessage = {
  type: 'presence';
  presence: PlayerPresence;
};

// Reliable ordered channel messages (ordered: true)
export type ReliableChannelMessage =
  | {
      type: 'join';
      player: {
        id: string;
        name: string;
        preset: ChibiPenguinPreset;
      };
    }
  | {
      type: 'leave';
      playerId: string;
    }
  | {
      type: 'player_kicked';
      playerId: string;
      reason?: string;
    }
  | {
      type: 'economy_request';
      reqId: string;
      playerId: string;
      op: 'debit' | 'credit';
      amount: number;
      reason: string;
    }
  | {
      type: 'economy_response';
      reqId: string;
      ok: boolean;
      balance: number;
      error?: string;
    }
  | {
      type: 'economy_state';
      state: NetworkEconomyState;
    }
  | {
      type: 'reaction_event';
      playerId: string;
      reaction: ReactionKind;
    }
  | {
      type: 'table_join';
      tableId: SharedTableId;
      player: SharedTablePlayerProfile;
    }
  | {
      type: 'table_leave';
      tableId: SharedTableId;
      playerId: string;
    }
  | {
      type: 'table_config';
      tableId: SharedTableId;
      fillWithBots: boolean;
    }
  | {
      type: 'table_action';
      playerId: string;
      payload: SharedTableAction;
    }
  | {
      type: 'table_state';
      payload: SharedTableStatePayload;
    }
  | {
      type: 'table_resync_request';
      tableId: SharedTableId;
      playerId: string;
    }
  | {
      type: 'ping';
      ts: number;
    }
  | {
      type: 'pong';
      ts: number;
    };

export type NetMessage = FastChannelMessage | ReliableChannelMessage;

export interface ManualSignalBundle {
  v: 1;
  kind: 'offer' | 'answer';
  sdp: string;
  roomCode?: string;
}

const SIGNAL_PREFIX = 'PG1:';
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return `ICE-${code}`;
}

export function normalizeRoomCode(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('ICE-')) return cleaned;
  if (cleaned.length === 4) return `ICE-${cleaned}`;
  return cleaned;
}

export function roomCodeToPeerId(roomCode: string): string {
  const clean = normalizeRoomCode(roomCode).replace(/[^A-Z0-9]/g, '').toLowerCase();
  return `pingugambler-room-${clean}`;
}

export function buildInviteUrl(roomCode: string): string {
  if (typeof window === 'undefined') return `?room=${encodeURIComponent(roomCode)}`;
  const url = new URL(window.location.href);
  url.searchParams.set('room', normalizeRoomCode(roomCode));
  return url.toString();
}

export function readRoomCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room');
    if (!raw) return null;
    const norm = normalizeRoomCode(raw);
    return norm || null;
  } catch {
    return null;
  }
}

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string {
  const norm = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeSignalBundle(bundle: ManualSignalBundle): string {
  const json = JSON.stringify(bundle);
  return `${SIGNAL_PREFIX}${toBase64Url(json)}`;
}

export function decodeSignalBundle(token: string): ManualSignalBundle | null {
  const trimmed = token.trim();
  if (!trimmed.startsWith(SIGNAL_PREFIX)) return null;
  try {
    const json = fromBase64Url(trimmed.slice(SIGNAL_PREFIX.length));
    const parsed = JSON.parse(json) as Partial<ManualSignalBundle>;
    if (
      parsed.v !== 1 ||
      (parsed.kind !== 'offer' && parsed.kind !== 'answer') ||
      typeof parsed.sdp !== 'string' ||
      parsed.sdp.length < 16
    ) {
      return null;
    }
    return {
      v: 1,
      kind: parsed.kind,
      sdp: parsed.sdp,
      roomCode: typeof parsed.roomCode === 'string' ? parsed.roomCode : undefined,
    };
  } catch {
    return null;
  }
}

export function isNetMessage(data: unknown): data is NetMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    typeof (data as { type?: unknown }).type === 'string'
  );
}
