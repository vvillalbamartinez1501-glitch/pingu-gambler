import { getActivityLabel, PlayerActivity } from '../multiplayer/presence';
import type { NetworkEconomyState } from '../net/protocol';
import {
  DEFAULT_PLAYER_PRESET,
  generateArcticCasinoName,
  isValidPlayerPreset,
  loadOrCreatePlayerProfile,
  MAX_PLAYER_NAME_LENGTH,
  savePlayerProfile,
} from '../profile/playerProfile';
import type { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';

export type EconomyMode = 'competitive' | 'shared_pot';

export const DEFAULT_STARTING_CHIPS = 1000;
export const MAX_SHARED_POT_HISTORY = 24;
const LEGACY_SAVE_KEY = 'pingu_gambler_save_v1';

export interface EconomyPlayerRecord {
  id: string;
  name: string;
  preset: ChibiPenguinPreset;
  balance: number;
  activity: PlayerActivity;
  isLocal: boolean;
  isBot: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  name: string;
  preset: ChibiPenguinPreset;
  balance: number;
  activity: PlayerActivity;
  activityLabel: string;
  isLocal: boolean;
  isBot: boolean;
}

export interface SharedPotTransaction {
  id: string;
  playerId: string;
  playerName: string;
  delta: number;
  reason: string;
  balanceAfter: number;
  timestamp: number;
}

export interface EconomyOperationResult {
  ok: boolean;
  mode: EconomyMode;
  balance: number;
  delta: number;
  error?: 'invalid_amount' | 'insufficient_funds' | 'unknown_player' | 'rejected_by_host';
  transaction?: SharedPotTransaction;
}

export interface EconomySnapshot {
  mode: EconomyMode;
  startingChips: number;
  localPlayerId: string;
  activeBalance: number;
  sharedPotBalance: number;
  leaderboard: LeaderboardEntry[];
  sharedPotHistory: SharedPotTransaction[];
  playerCount: number;
}

/**
 * Optional authority hook for future WebRTC Host-authoritative validation.
 * Returning `{ approved: false }` rejects the operation cleanly.
 */
export interface EconomyAuthorityHandler {
  validateDebit?: (req: {
    playerId: string;
    amount: number;
    reason: string;
    mode: EconomyMode;
    currentBalance: number;
  }) => { approved: boolean };
  validateCredit?: (req: {
    playerId: string;
    amount: number;
    reason: string;
    mode: EconomyMode;
    currentBalance: number;
  }) => { approved: boolean };
}

export interface EconomyManagerOptions {
  mode?: EconomyMode;
  startingChips?: number;
  localPlayerId?: string;
  localPlayerName?: string;
  localPreset?: ChibiPenguinPreset;
  useStorage?: boolean;
}

function loadLegacyLocalChips(): number | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LEGACY_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { chips?: unknown };
    if (typeof parsed.chips === 'number' && Number.isFinite(parsed.chips) && parsed.chips >= 0) {
      return Math.floor(parsed.chips);
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function persistLegacyLocalChips(chips: number): void {
  try {
    if (typeof localStorage === 'undefined') return;
    let handsWon = 0;
    const raw = localStorage.getItem(LEGACY_SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { handsWon?: unknown };
      if (typeof parsed.handsWon === 'number' && Number.isFinite(parsed.handsWon)) {
        handsWon = parsed.handsWon;
      }
    }
    localStorage.setItem(LEGACY_SAVE_KEY, JSON.stringify({ chips: Math.max(0, Math.floor(chips)), handsWon }));
  } catch {
    // Ignore storage errors
  }
}

export function formatSharedPotTransaction(tx: SharedPotTransaction): string {
  const sign = tx.delta >= 0 ? '+' : '';
  return `${tx.playerName} ${sign}${tx.delta} (${tx.reason})`;
}

/**
 * Dual-mode EconomyManager supporting:
 *  - 'competitive': independent per-player balances + live leaderboard.
 *  - 'shared_pot': single room bankroll with atomic debit/credit validation + transaction history.
 */
export class EconomyManager {
  private mode: EconomyMode;
  private startingChips: number;
  private readonly localPlayerId: string;
  private readonly useStorage: boolean;
  private readonly players = new Map<string, EconomyPlayerRecord>();
  private sharedPotBalance: number;
  private sharedPotHistory: SharedPotTransaction[] = [];
  private txCounter = 0;
  private stateRevision = 0;
  private authorityHandler: EconomyAuthorityHandler | null = null;
  private operationObserver:
    | ((ev: {
        playerId: string;
        op: 'debit' | 'credit';
        amount: number;
        reason: string;
        ok: boolean;
      }) => void)
    | null = null;
  private listeners: Array<(snapshot: EconomySnapshot) => void> = [];

  constructor(options: EconomyManagerOptions = {}) {
    this.mode = options.mode ?? 'competitive';
    this.startingChips = Math.max(100, Math.floor(options.startingChips ?? DEFAULT_STARTING_CHIPS));
    this.localPlayerId = options.localPlayerId ?? 'human';
    this.useStorage = options.useStorage ?? true;

    const savedLocalChips = this.useStorage ? loadLegacyLocalChips() : null;
    const initialLocalBalance =
      savedLocalChips !== null && savedLocalChips > 0 ? savedLocalChips : this.startingChips;

    const storedProfile = this.useStorage ? loadOrCreatePlayerProfile(true) : null;
    const explicitName = options.localPlayerName?.trim().slice(0, MAX_PLAYER_NAME_LENGTH);
    const initialLocalName =
      explicitName || storedProfile?.name || generateArcticCasinoName();
    const initialLocalPreset =
      options.localPreset ?? storedProfile?.preset ?? DEFAULT_PLAYER_PRESET;

    this.sharedPotBalance = initialLocalBalance;

    this.players.set(this.localPlayerId, {
      id: this.localPlayerId,
      name: initialLocalName,
      preset: initialLocalPreset,
      balance: initialLocalBalance,
      activity: 'roaming',
      isLocal: true,
      isBot: false,
    });
  }

  public setAuthorityHandler(handler: EconomyAuthorityHandler | null): void {
    this.authorityHandler = handler;
  }

  public setOperationObserver(
    observer:
      | ((ev: {
          playerId: string;
          op: 'debit' | 'credit';
          amount: number;
          reason: string;
          ok: boolean;
        }) => void)
      | null
  ): void {
    this.operationObserver = observer;
  }

  public getLocalProfile(): { id: string; name: string; preset: ChibiPenguinPreset } {
    const local = this.players.get(this.localPlayerId);
    return {
      id: this.localPlayerId,
      name: local?.name ?? 'PinguAllIn',
      preset: local?.preset ?? DEFAULT_PLAYER_PRESET,
    };
  }

  public setLocalProfile(name: string, preset: ChibiPenguinPreset): void {
    const local = this.players.get(this.localPlayerId);
    if (!local) return;
    const cleanName =
      name.trim().slice(0, MAX_PLAYER_NAME_LENGTH) || local.name || generateArcticCasinoName();
    const cleanPreset = isValidPlayerPreset(preset) ? preset : local.preset;
    if (local.name === cleanName && local.preset === cleanPreset) return;
    local.name = cleanName;
    local.preset = cleanPreset;
    savePlayerProfile({ name: cleanName, preset: cleanPreset }, this.useStorage);
    this.emit();
  }

  public clearRemotePlayers(): void {
    let changed = false;
    for (const id of Array.from(this.players.keys())) {
      if (id !== this.localPlayerId) {
        this.players.delete(id);
        changed = true;
      }
    }
    if (changed) {
      this.emit();
    }
  }

  /**
   * Exports a network-serializable authoritative snapshot (used by WebRTC Host).
   */
  public exportAuthoritativeState(): NetworkEconomyState {
    this.stateRevision += 1;
    return {
      mode: this.mode,
      startingChips: this.startingChips,
      sharedPotBalance: this.sharedPotBalance,
      players: Array.from(this.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        preset: p.preset,
        balance: p.balance,
        activity: p.activity,
      })),
      sharedPotHistory: this.getSharedPotHistory(),
      revision: this.stateRevision,
    };
  }

  /**
   * Applies an authoritative economy snapshot from the WebRTC Host onto a Client.
   * Maps the remote `localNetworkId` to this client's `localPlayerId` so all local HUDs stay in sync.
   */
  public applyAuthoritativeState(
    state: NetworkEconomyState,
    localNetworkId?: string
  ): void {
    this.mode = state.mode;
    this.startingChips = Math.max(100, Math.floor(state.startingChips));
    this.sharedPotBalance = Math.max(0, Math.floor(state.sharedPotBalance));
    this.sharedPotHistory = state.sharedPotHistory
      .slice(0, MAX_SHARED_POT_HISTORY)
      .map((tx) => ({ ...tx }));
    this.stateRevision = Math.max(this.stateRevision, state.revision);

    const localRec = this.players.get(this.localPlayerId);
    const nextPlayers = new Map<string, EconomyPlayerRecord>();

    for (const p of state.players) {
      const isMe = Boolean(localNetworkId && p.id === localNetworkId);
      const key = isMe ? this.localPlayerId : p.id;
      nextPlayers.set(key, {
        id: key,
        name: isMe && localRec ? localRec.name : p.name,
        preset: isMe && localRec ? localRec.preset : p.preset,
        balance: Math.max(0, Math.floor(p.balance)),
        activity: p.activity,
        isLocal: isMe,
        isBot: false,
      });
    }

    if (!nextPlayers.has(this.localPlayerId) && localRec) {
      nextPlayers.set(this.localPlayerId, localRec);
    }

    this.players.clear();
    for (const [k, v] of nextPlayers.entries()) {
      this.players.set(k, v);
    }

    this.emit();
  }

  public subscribe(listener: (snapshot: EconomySnapshot) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  public getMode(): EconomyMode {
    return this.mode;
  }

  public getStartingChips(): number {
    return this.startingChips;
  }

  public getLocalPlayerId(): string {
    return this.localPlayerId;
  }

  public getActiveBalance(): number {
    if (this.mode === 'shared_pot') {
      return this.sharedPotBalance;
    }
    return this.players.get(this.localPlayerId)?.balance ?? 0;
  }

  public getSharedPotBalance(): number {
    return this.sharedPotBalance;
  }

  public getPlayerBalance(playerId: string): number {
    if (this.mode === 'shared_pot') {
      return this.sharedPotBalance;
    }
    return this.players.get(playerId)?.balance ?? 0;
  }

  public getSharedPotHistory(): SharedPotTransaction[] {
    return this.sharedPotHistory.map((tx) => ({ ...tx }));
  }

  public getLeaderboard(): LeaderboardEntry[] {
    const records = Array.from(this.players.values());
    records.sort((a, b) => {
      if (b.balance !== a.balance) return b.balance - a.balance;
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      return a.name.localeCompare(b.name, 'es');
    });

    return records.map((rec, index) => ({
      rank: index + 1,
      playerId: rec.id,
      name: rec.name,
      preset: rec.preset,
      balance: rec.balance,
      activity: rec.activity,
      activityLabel: getActivityLabel(rec.activity),
      isLocal: rec.isLocal,
      isBot: rec.isBot,
    }));
  }

  public getSnapshot(): EconomySnapshot {
    return {
      mode: this.mode,
      startingChips: this.startingChips,
      localPlayerId: this.localPlayerId,
      activeBalance: this.getActiveBalance(),
      sharedPotBalance: this.sharedPotBalance,
      leaderboard: this.getLeaderboard(),
      sharedPotHistory: this.getSharedPotHistory(),
      playerCount: this.players.size,
    };
  }

  public registerPlayer(player: {
    id: string;
    name: string;
    preset?: ChibiPenguinPreset;
    activity?: PlayerActivity;
    balance?: number;
    isLocal?: boolean;
    isBot?: boolean;
  }): void {
    const existing = this.players.get(player.id);
    if (existing) {
      existing.name = player.name;
      if (player.preset) existing.preset = player.preset;
      if (player.activity) existing.activity = player.activity;
      if (typeof player.balance === 'number' && Number.isFinite(player.balance)) {
        existing.balance = Math.max(0, Math.floor(player.balance));
      }
      this.emit();
      return;
    }

    this.players.set(player.id, {
      id: player.id,
      name: player.name,
      preset: player.preset ?? 'scarf',
      balance:
        typeof player.balance === 'number' && Number.isFinite(player.balance)
          ? Math.max(0, Math.floor(player.balance))
          : this.startingChips,
      activity: player.activity ?? 'roaming',
      isLocal: Boolean(player.isLocal || player.id === this.localPlayerId),
      isBot: Boolean(player.isBot),
    });
    this.emit();
  }

  public unregisterPlayer(playerId: string): void {
    if (playerId === this.localPlayerId) return;
    if (this.players.delete(playerId)) {
      this.emit();
    }
  }

  public setPlayerActivity(playerId: string, activity: PlayerActivity): void {
    const rec = this.players.get(playerId);
    if (!rec || rec.activity === activity) return;
    rec.activity = activity;
    this.emit();
  }

  /**
   * Switches between 'competitive' and 'shared_pot' modes.
   * Optionally updates startingChips and/or resets session balances.
   */
  public setMode(
    mode: EconomyMode,
    options?: { startingChips?: number; resetBalances?: boolean }
  ): void {
    const changedMode = this.mode !== mode;
    this.mode = mode;

    if (typeof options?.startingChips === 'number' && Number.isFinite(options.startingChips)) {
      this.startingChips = Math.max(100, Math.floor(options.startingChips));
    }

    if (options?.resetBalances) {
      this.resetSessionBalances(this.startingChips);
      return;
    }

    if (changedMode && mode === 'shared_pot' && this.sharedPotHistory.length === 0) {
      // Seed shared pot from startingChips or local balance if fresh
      const localBal = this.players.get(this.localPlayerId)?.balance ?? this.startingChips;
      this.sharedPotBalance = Math.max(this.startingChips, localBal);
    }

    this.emit();
  }

  public setStartingChips(amount: number, resetBalances = false): void {
    const clean = Math.max(100, Math.floor(amount));
    this.startingChips = clean;
    if (resetBalances) {
      this.resetSessionBalances(clean);
    } else {
      this.emit();
    }
  }

  public resetSessionBalances(chips = this.startingChips): void {
    const clean = Math.max(100, Math.floor(chips));
    this.startingChips = clean;
    this.sharedPotBalance = clean;
    this.sharedPotHistory = [];
    for (const rec of this.players.values()) {
      rec.balance = clean;
    }
    this.persistLocalIfNeeded();
    this.emit();
  }

  /**
   * Atomic debit request.
   * Validates amount > 0, player existence, optional host authority, and sufficient funds
   * BEFORE mutating any balance so concurrent bets can never drive the balance negative.
   */
  public requestDebit(
    amount: number,
    reason: string,
    playerId = this.localPlayerId
  ): EconomyOperationResult {
    const cleanAmount = Math.floor(amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
      return {
        ok: false,
        mode: this.mode,
        balance: this.getPlayerBalance(playerId),
        delta: 0,
        error: 'invalid_amount',
      };
    }

    const player = this.players.get(playerId);
    if (!player) {
      return {
        ok: false,
        mode: this.mode,
        balance: this.getActiveBalance(),
        delta: 0,
        error: 'unknown_player',
      };
    }

    const currentBalance = this.mode === 'shared_pot' ? this.sharedPotBalance : player.balance;

    if (this.authorityHandler?.validateDebit) {
      const verdict = this.authorityHandler.validateDebit({
        playerId,
        amount: cleanAmount,
        reason,
        mode: this.mode,
        currentBalance,
      });
      if (!verdict.approved) {
        return {
          ok: false,
          mode: this.mode,
          balance: currentBalance,
          delta: 0,
          error: 'rejected_by_host',
        };
      }
    }

    if (currentBalance < cleanAmount) {
      return {
        ok: false,
        mode: this.mode,
        balance: currentBalance,
        delta: 0,
        error: 'insufficient_funds',
      };
    }

    let nextBalance: number;
    let transaction: SharedPotTransaction | undefined;

    if (this.mode === 'shared_pot') {
      this.sharedPotBalance -= cleanAmount;
      nextBalance = this.sharedPotBalance;
      transaction = this.recordSharedPotTx(player, -cleanAmount, reason, nextBalance);
    } else {
      player.balance -= cleanAmount;
      nextBalance = player.balance;
      if (player.isLocal) {
        this.persistLocalIfNeeded();
      }
    }

    this.emit();
    this.operationObserver?.({
      playerId,
      op: 'debit',
      amount: cleanAmount,
      reason,
      ok: true,
    });
    return {
      ok: true,
      mode: this.mode,
      balance: nextBalance,
      delta: -cleanAmount,
      transaction,
    };
  }

  /**
   * Atomic credit report (winnings, payouts, or rebuys).
   */
  public reportCredit(
    amount: number,
    reason: string,
    playerId = this.localPlayerId
  ): EconomyOperationResult {
    const cleanAmount = Math.floor(amount);
    if (!Number.isFinite(cleanAmount) || cleanAmount < 0) {
      return {
        ok: false,
        mode: this.mode,
        balance: this.getPlayerBalance(playerId),
        delta: 0,
        error: 'invalid_amount',
      };
    }

    const player = this.players.get(playerId);
    if (!player) {
      return {
        ok: false,
        mode: this.mode,
        balance: this.getActiveBalance(),
        delta: 0,
        error: 'unknown_player',
      };
    }

    if (cleanAmount === 0) {
      return {
        ok: true,
        mode: this.mode,
        balance: this.getPlayerBalance(playerId),
        delta: 0,
      };
    }

    const currentBalance = this.mode === 'shared_pot' ? this.sharedPotBalance : player.balance;

    if (this.authorityHandler?.validateCredit) {
      const verdict = this.authorityHandler.validateCredit({
        playerId,
        amount: cleanAmount,
        reason,
        mode: this.mode,
        currentBalance,
      });
      if (!verdict.approved) {
        return {
          ok: false,
          mode: this.mode,
          balance: currentBalance,
          delta: 0,
          error: 'rejected_by_host',
        };
      }
    }

    let nextBalance: number;
    let transaction: SharedPotTransaction | undefined;

    if (this.mode === 'shared_pot') {
      this.sharedPotBalance += cleanAmount;
      nextBalance = this.sharedPotBalance;
      transaction = this.recordSharedPotTx(player, cleanAmount, reason, nextBalance);
    } else {
      player.balance += cleanAmount;
      nextBalance = player.balance;
      if (player.isLocal) {
        this.persistLocalIfNeeded();
      }
    }

    this.emit();
    this.operationObserver?.({
      playerId,
      op: 'credit',
      amount: cleanAmount,
      reason,
      ok: true,
    });
    return {
      ok: true,
      mode: this.mode,
      balance: nextBalance,
      delta: cleanAmount,
      transaction,
    };
  }

  private recordSharedPotTx(
    player: EconomyPlayerRecord,
    delta: number,
    reason: string,
    balanceAfter: number
  ): SharedPotTransaction {
    this.txCounter += 1;
    const tx: SharedPotTransaction = {
      id: `tx-${this.txCounter}`,
      playerId: player.id,
      playerName: player.name,
      delta,
      reason: reason || 'Salón',
      balanceAfter,
      timestamp: Date.now(),
    };
    this.sharedPotHistory.unshift(tx);
    if (this.sharedPotHistory.length > MAX_SHARED_POT_HISTORY) {
      this.sharedPotHistory.length = MAX_SHARED_POT_HISTORY;
    }
    return tx;
  }

  private persistLocalIfNeeded(): void {
    if (!this.useStorage) return;
    const local = this.players.get(this.localPlayerId);
    if (local) {
      persistLegacyLocalChips(local.balance);
    }
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}
