import {
  EconomyManager,
  EconomyMode,
  EconomySnapshot,
  formatSharedPotTransaction,
  LeaderboardEntry,
} from '../economy/economyManager';
import { LocalMultiplayerSimulator } from '../multiplayer/localSimulator';
import {
  KickNotice,
  OnlineControllerSnapshot,
  OnlineMultiplayerController,
} from '../multiplayer/onlineController';
import { buildInviteUrl, readRoomCodeFromUrl } from '../net/protocol';
import {
  generateArcticCasinoName,
  getSkinOption,
  PLAYER_SKIN_OPTIONS,
} from '../profile/playerProfile';
import { ChibiPenguinPreset } from '../world3d/penguinChibiBuilder';

const STARTING_CHIPS_PRESETS = [500, 1000, 2500, 5000] as const;

export interface MultiplayerHudCallbacks {
  onEconomyChange?: (snapshot: EconomySnapshot) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Online P2P & Local Room HUD:
 *  - Create/Join WebRTC room by code or invite link (?room=ICE-XXXX)
 *  - Zero-server Manual SDP Offer/Answer fallback
 *  - Connection diagnostics (Host / Cliente P2P / Conectando / Fallback, peer count, RTT)
 *  - Player name & Chibi Vinyl preset selector
 *  - Economy mode selector (Competitive vs. Shared Pot) & live Leaderboard / Shared Pot history
 *  - Local mock simulator toggle (explicitly offline-only)
 */
export class MultiplayerHud {
  private readonly root: HTMLElement;
  private readonly triggerBtn: HTMLButtonElement;
  private readonly economy: EconomyManager;
  private readonly simulator: LocalMultiplayerSimulator;
  private readonly online: OnlineMultiplayerController;
  private readonly callbacks: MultiplayerHudCallbacks;

  private drawerOpen = false;
  private miniDockDismissed = false;
  private showFallback = false;
  private selectedStartingChips: number;
  private joinCodeInput = '';
  private profileNameInput: string;
  private manualOfferOutput = '';
  private manualAnswerInput = '';
  private manualGuestOfferInput = '';
  private manualGuestAnswerOutput = '';
  private feedbackMessage = '';
  private feedbackIsError = false;
  private copiedInvite = false;
  private pendingKick: { playerId: string; name: string } | null = null;
  private isKicking = false;
  private kickedBanner: KickNotice | null = null;
  private kickedBannerTimer: number | null = null;

  private snapshot: EconomySnapshot;
  private onlineSnap: OnlineControllerSnapshot;
  private readonly unsubEconomy: () => void;
  private readonly unsubOnline: () => void;
  private readonly unsubKicked: () => void;

  constructor(
    root: HTMLElement,
    triggerBtn: HTMLButtonElement,
    economy: EconomyManager,
    simulator: LocalMultiplayerSimulator,
    online: OnlineMultiplayerController,
    callbacks: MultiplayerHudCallbacks = {}
  ) {
    this.root = root;
    this.triggerBtn = triggerBtn;
    this.economy = economy;
    this.simulator = simulator;
    this.online = online;
    this.callbacks = callbacks;

    this.snapshot = economy.getSnapshot();
    this.onlineSnap = online.getSnapshot();
    this.selectedStartingChips = this.snapshot.startingChips;
    this.profileNameInput = this.onlineSnap.profileName;

    // Auto-detect ?room=ICE-XXXX invite link on load
    const urlRoom = readRoomCodeFromUrl();
    if (urlRoom) {
      this.joinCodeInput = urlRoom;
      this.drawerOpen = true;
    }

    this.triggerBtn.addEventListener('click', this.handleTriggerClick);
    this.root.addEventListener('click', this.handleRootClick);
    this.root.addEventListener('input', this.handleRootInput);
    this.root.addEventListener('keydown', this.handleRootKeyDown);
    window.addEventListener('keydown', this.handleWindowKeyDown);

    this.unsubEconomy = this.economy.subscribe((next) => {
      this.snapshot = next;
      if (
        this.pendingKick &&
        !next.leaderboard.some((e) => e.playerId === this.pendingKick?.playerId && !e.isLocal)
      ) {
        this.pendingKick = null;
        this.isKicking = false;
      }
      this.render();
      this.callbacks.onEconomyChange?.(next);
    });

    this.unsubOnline = this.online.subscribe((next) => {
      this.onlineSnap = next;
      if (next.session.role !== 'host' && this.pendingKick) {
        this.pendingKick = null;
        this.isKicking = false;
      }
      const active = document.activeElement as HTMLElement | null;
      if (!active || active.dataset.mpField !== 'profile-name') {
        this.profileNameInput = next.profileName;
      }
      if (next.session.errorMessage) {
        this.setFeedback(next.session.errorMessage, true);
      }
      this.render();
    });

    this.unsubKicked = this.online.onKicked((notice) => {
      this.pendingKick = null;
      this.isKicking = false;
      this.kickedBanner = notice;
      const roomPart = notice.roomCode ? ` (${notice.roomCode})` : '';
      this.setFeedback(
        `Has sido expulsado de la sala${roomPart}: ${notice.reason}. Has vuelto a tu sesión local.`,
        true
      );
      if (this.kickedBannerTimer !== null) {
        window.clearTimeout(this.kickedBannerTimer);
      }
      this.kickedBannerTimer = window.setTimeout(() => {
        this.kickedBanner = null;
        this.kickedBannerTimer = null;
        this.render();
      }, 9000);
      this.render();
      this.callbacks.onEconomyChange?.(this.economy.getSnapshot());
    });

    this.render();
  }

  public dispose(): void {
    this.unsubEconomy();
    this.unsubOnline();
    this.unsubKicked();
    if (this.kickedBannerTimer !== null) {
      window.clearTimeout(this.kickedBannerTimer);
      this.kickedBannerTimer = null;
    }
    this.triggerBtn.removeEventListener('click', this.handleTriggerClick);
    this.root.removeEventListener('click', this.handleRootClick);
    this.root.removeEventListener('input', this.handleRootInput);
    this.root.removeEventListener('keydown', this.handleRootKeyDown);
    window.removeEventListener('keydown', this.handleWindowKeyDown);
  }

  private setFeedback(msg: string, isError = false): void {
    this.feedbackMessage = msg;
    this.feedbackIsError = isError;
  }

  private handleTriggerClick = (): void => {
    this.drawerOpen = !this.drawerOpen;
    if (this.drawerOpen) {
      this.miniDockDismissed = false;
    }
    this.render();
  };

  private handleWindowKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    if (this.pendingKick) {
      e.preventDefault();
      e.stopPropagation();
      if (!this.isKicking) {
        this.pendingKick = null;
        this.render();
      }
      return;
    }
    if (this.drawerOpen) {
      this.drawerOpen = false;
      this.render();
    }
  };

  private handleRootKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      // Prevent WASD / E / F from moving the penguin while typing in room inputs
      e.stopPropagation();
    }
  };

  private handleRootInput = (e: Event): void => {
    const el = e.target as HTMLInputElement | HTMLTextAreaElement | null;
    if (!el) return;
    const field = el.dataset.mpField;
    if (field === 'profile-name') {
      this.profileNameInput = el.value;
      this.online.setLocalProfile(this.profileNameInput, this.onlineSnap.profilePreset);
    } else if (field === 'join-code') {
      this.joinCodeInput = el.value;
    } else if (field === 'manual-answer-in') {
      this.manualAnswerInput = el.value;
    } else if (field === 'manual-offer-in') {
      this.manualGuestOfferInput = el.value;
    }
  };

  private handleRootClick = (e: MouseEvent): void => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-mp-action]');
    if (!target) return;

    const action = target.dataset.mpAction;

    if (action === 'cancel-kick-backdrop') {
      // Only close when clicking directly on the backdrop outside the modal card
      if (e.target === target && !this.isKicking) {
        this.pendingKick = null;
        this.render();
      }
      return;
    }

    if (action === 'cancel-kick') {
      if (!this.isKicking) {
        this.pendingKick = null;
        this.render();
      }
      return;
    }

    if (action === 'request-kick') {
      if (this.onlineSnap.session.role !== 'host') return;
      const playerId = target.dataset.playerId;
      const playerName = target.dataset.playerName || 'este jugador';
      if (!playerId) return;
      this.pendingKick = { playerId, name: playerName };
      this.render();
      return;
    }

    if (action === 'confirm-kick') {
      if (!this.pendingKick || this.isKicking) return;
      const targetPlayer = this.pendingKick;
      this.isKicking = true;
      this.render();
      const res = this.online.kickPlayer(targetPlayer.playerId, 'Expulsado por el anfitrión');
      this.isKicking = false;
      this.pendingKick = null;
      if (res.ok) {
        this.setFeedback(`${targetPlayer.name} ha sido expulsado de la sala.`, false);
      } else {
        this.setFeedback(res.error || 'No se pudo expulsar al jugador.', true);
      }
      this.render();
      return;
    }

    if (action === 'dismiss-kicked-toast') {
      this.kickedBanner = null;
      if (this.kickedBannerTimer !== null) {
        window.clearTimeout(this.kickedBannerTimer);
        this.kickedBannerTimer = null;
      }
      this.render();
      return;
    }

    if (action === 'close-drawer') {
      this.drawerOpen = false;
      this.render();
      return;
    }

    if (action === 'open-drawer') {
      this.drawerOpen = true;
      this.miniDockDismissed = false;
      this.render();
      return;
    }

    if (action === 'dismiss-mini') {
      this.miniDockDismissed = true;
      this.render();
      return;
    }

    if (action === 'select-preset') {
      const preset = target.dataset.preset as ChibiPenguinPreset | undefined;
      if (preset) {
        this.online.setLocalProfile(this.profileNameInput, preset);
      }
      return;
    }

    if (action === 'reroll-name') {
      const nextName = generateArcticCasinoName(this.profileNameInput);
      this.profileNameInput = nextName;
      this.online.setLocalProfile(nextName, this.onlineSnap.profilePreset);
      return;
    }

    if (action === 'set-mode') {
      if (this.onlineSnap.session.role === 'client') return;
      const mode = target.dataset.mode as EconomyMode | undefined;
      if (mode === 'competitive' || mode === 'shared_pot') {
        this.economy.setMode(mode);
        this.online.broadcastEconomyIfHost();
        this.miniDockDismissed = false;
      }
      return;
    }

    if (action === 'select-chips') {
      if (this.onlineSnap.session.role === 'client') return;
      const val = Number(target.dataset.chips);
      if (Number.isFinite(val) && val >= 100) {
        this.selectedStartingChips = val;
        this.render();
      }
      return;
    }

    if (action === 'apply-reset') {
      if (this.onlineSnap.session.role === 'client') return;
      this.economy.resetSessionBalances(this.selectedStartingChips);
      this.online.broadcastEconomyIfHost();
      return;
    }

    if (action === 'create-room') {
      this.setFeedback('Creando sala WebRTC…', false);
      this.render();
      void this.online
        .createRoom()
        .then((code) => {
          this.setFeedback(`Sala ${code} lista. Comparte el enlace o código.`, false);
          this.render();
        })
        .catch((err: Error) => {
          this.setFeedback(err.message || 'No se pudo crear la sala.', true);
          this.render();
        });
      return;
    }

    if (action === 'join-room') {
      const code = this.joinCodeInput.trim();
      if (!code) {
        this.setFeedback('Introduce un código de sala (ej. ICE-4K2M).', true);
        this.render();
        return;
      }
      this.setFeedback(`Conectando a ${code}…`, false);
      this.render();
      void this.online
        .joinRoom(code)
        .then(() => {
          this.setFeedback(`¡Conectado a la sala ${this.online.getSnapshot().session.roomCode}!`, false);
          this.render();
        })
        .catch((err: Error) => {
          this.setFeedback(err.message || 'No se pudo conectar a la sala.', true);
          this.render();
        });
      return;
    }

    if (action === 'copy-invite') {
      const code = this.onlineSnap.session.roomCode;
      if (!code) return;
      const url = buildInviteUrl(code);
      void navigator.clipboard?.writeText(url).then(() => {
        this.copiedInvite = true;
        this.setFeedback('Enlace de invitación copiado al portapapeles.', false);
        this.render();
        window.setTimeout(() => {
          this.copiedInvite = false;
          this.render();
        }, 2000);
      });
      return;
    }

    if (action === 'leave-room') {
      this.online.leaveRoom();
      this.manualOfferOutput = '';
      this.manualAnswerInput = '';
      this.manualGuestOfferInput = '';
      this.manualGuestAnswerOutput = '';
      this.setFeedback('Has salido de la sala y vuelto a tu sesión local.', false);
      this.render();
      return;
    }

    if (action === 'toggle-fallback') {
      this.showFallback = !this.showFallback;
      this.render();
      return;
    }

    if (action === 'manual-create-offer') {
      this.setFeedback('Generando oferta SDP (esperando ICE)…', false);
      this.render();
      void this.online
        .createManualOffer()
        .then((token) => {
          this.manualOfferOutput = token;
          this.setFeedback('Oferta lista: cópiala y envíala a tu amigo.', false);
          this.render();
        })
        .catch((err: Error) => {
          this.setFeedback(err.message, true);
          this.render();
        });
      return;
    }

    if (action === 'manual-copy-offer') {
      if (this.manualOfferOutput) {
        void navigator.clipboard?.writeText(this.manualOfferOutput);
        this.setFeedback('Oferta SDP copiada.', false);
        this.render();
      }
      return;
    }

    if (action === 'manual-accept-answer') {
      if (!this.manualAnswerInput.trim()) {
        this.setFeedback('Pega primero la Respuesta SDP de tu amigo.', true);
        this.render();
        return;
      }
      void this.online
        .acceptManualAnswer(this.manualAnswerInput)
        .then(() => {
          this.manualOfferOutput = '';
          this.manualAnswerInput = '';
          this.setFeedback('¡Conexión P2P directa establecida!', false);
          this.render();
        })
        .catch((err: Error) => {
          this.setFeedback(err.message, true);
          this.render();
        });
      return;
    }

    if (action === 'manual-accept-offer') {
      if (!this.manualGuestOfferInput.trim()) {
        this.setFeedback('Pega primero la Oferta SDP del Host.', true);
        this.render();
        return;
      }
      this.setFeedback('Generando respuesta SDP (esperando ICE)…', false);
      this.render();
      void this.online
        .acceptManualOffer(this.manualGuestOfferInput)
        .then((answer) => {
          this.manualGuestAnswerOutput = answer;
          this.setFeedback('Respuesta lista: cópiala y envíasela al Host.', false);
          this.render();
        })
        .catch((err: Error) => {
          this.setFeedback(err.message, true);
          this.render();
        });
      return;
    }

    if (action === 'manual-copy-answer') {
      if (this.manualGuestAnswerOutput) {
        void navigator.clipboard?.writeText(this.manualGuestAnswerOutput);
        this.setFeedback('Respuesta SDP copiada.', false);
        this.render();
      }
      return;
    }

    if (action === 'toggle-sim') {
      if (this.onlineSnap.isOnline) return;
      const enabled = this.simulator.toggle();
      if (enabled) {
        this.miniDockDismissed = false;
      }
      this.render();
      return;
    }

    if (action === 'sim-play-now') {
      this.simulator.triggerInstantPlay();
      return;
    }
  };

  private getConnectionBadgeLabel(): { text: string; cls: string } {
    const s = this.onlineSnap.session;
    if (s.role === 'offline') {
      return { text: 'Local (Offline)', cls: 'is-offline' };
    }
    if (s.state === 'connecting') {
      return {
        text: s.transport === 'manual_sdp' ? 'Fallback · Conectando' : 'Conectando…',
        cls: 'is-connecting',
      };
    }
    if (s.state === 'error') {
      return { text: 'Error conexión', cls: 'is-error' };
    }
    if (s.transport === 'manual_sdp') {
      return { text: s.role === 'host' ? 'Host (Fallback)' : 'Fallback P2P', cls: 'is-online' };
    }
    return {
      text: s.role === 'host' ? 'Host' : 'Cliente P2P',
      cls: 'is-online',
    };
  }

  private syncTriggerButton(): void {
    const s = this.onlineSnap.session;
    const isShared = this.snapshot.mode === 'shared_pot';
    const simOn = this.simulator.isEnabled();

    if (s.role !== 'offline') {
      const prefix = s.state === 'connecting' ? '🔄' : s.state === 'error' ? '⚠️' : '🟢';
      const roleTag =
        s.transport === 'manual_sdp'
          ? 'Fallback'
          : s.role === 'host'
            ? 'Host'
            : 'P2P';
      const codePart = s.roomCode ? ` · ${s.roomCode}` : '';
      this.triggerBtn.textContent = `${prefix} ${roleTag}${codePart} (${this.snapshot.playerCount})`;
      this.triggerBtn.classList.add('is-active');
      return;
    }

    const modeLabel = isShared ? 'Bote Común' : 'Competición';
    const countBadge = simOn ? ` (${this.snapshot.playerCount})` : '';
    this.triggerBtn.textContent = `${isShared ? '🤝' : '🏆'} Sala · ${modeLabel}${countBadge}`;
    this.triggerBtn.classList.toggle('is-active', this.drawerOpen || simOn || isShared);
  }

  private canKickEntry(entry: LeaderboardEntry): boolean {
    return this.onlineSnap.session.role === 'host' && !entry.isLocal && !entry.isBot;
  }

  private renderKickButton(entry: LeaderboardEntry, compact = false): string {
    if (!this.canKickEntry(entry)) return '';
    const safeName = escapeHtml(entry.name);
    const safeId = escapeHtml(entry.playerId);
    return `
      <button
        type="button"
        class="mp-kick-btn ${compact ? 'is-compact' : ''}"
        data-mp-action="request-kick"
        data-player-id="${safeId}"
        data-player-name="${safeName}"
        aria-label="Echar a ${safeName} de la sala"
        title="Echar a ${safeName} de la sala"
      >${compact ? '✕' : '✕ Echar'}</button>
    `;
  }

  private renderLeaderboardRows(limit?: number, compact = false): string {
    const entries = limit ? this.snapshot.leaderboard.slice(0, limit) : this.snapshot.leaderboard;
    return entries
      .map((entry) => {
        const medal =
          entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`;
        return `
          <div class="mp-lb-row ${entry.isLocal ? 'is-local' : ''}">
            <span class="mp-lb-rank">${medal}</span>
            <div class="mp-lb-info">
              <span class="mp-lb-name">${escapeHtml(entry.name)}</span>
              ${this.renderKickButton(entry, compact)}
              <span class="mp-lb-activity">${escapeHtml(entry.activityLabel)}</span>
            </div>
            <span class="mp-lb-chips">🐟 ${entry.balance.toLocaleString('es-ES')}</span>
          </div>
        `;
      })
      .join('');
  }

  private renderSharedPotMembers(): string {
    const entries = this.snapshot.leaderboard;
    return entries
      .map((entry) => {
        const roleTag = entry.isLocal
          ? this.onlineSnap.session.role === 'host'
            ? 'Anfitrión'
            : 'Tú'
          : entry.activityLabel;
        return `
          <div class="mp-lb-row ${entry.isLocal ? 'is-local' : ''}">
            <div class="mp-lb-info">
              <span class="mp-lb-name">${escapeHtml(entry.name)}</span>
              ${this.renderKickButton(entry, false)}
            </div>
            <span class="mp-lb-activity">${escapeHtml(roleTag)}</span>
          </div>
        `;
      })
      .join('');
  }

  private renderHistoryRows(limit?: number): string {
    const list = limit
      ? this.snapshot.sharedPotHistory.slice(0, limit)
      : this.snapshot.sharedPotHistory;

    if (list.length === 0) {
      return `<div class="mp-empty-hint">Sin movimientos aún — apuesta en cualquier juego para actualizar el bote.</div>`;
    }

    return list
      .map((tx) => {
        const cls = tx.delta >= 0 ? 'is-credit' : 'is-debit';
        return `
          <div class="mp-tx-row ${cls}">
            <span class="mp-tx-text">${escapeHtml(formatSharedPotTransaction(tx))}</span>
            <span class="mp-tx-after">🐟 ${tx.balanceAfter.toLocaleString('es-ES')}</span>
          </div>
        `;
      })
      .join('');
  }

  private render(): void {
    this.syncTriggerButton();

    const s = this.onlineSnap.session;
    const isOnline = this.onlineSnap.isOnline;
    const isClient = s.role === 'client';
    const isShared = this.snapshot.mode === 'shared_pot';
    const simOn = this.simulator.isEnabled();
    const badge = this.getConnectionBadgeLabel();
    const rttText = s.rttMs !== null ? `${s.rttMs} ms` : '—';
    const showMiniDock =
      !this.drawerOpen && !this.miniDockDismissed && (isOnline || simOn || isShared);

    const drawerHtml = this.drawerOpen
      ? `
        <aside class="mp-drawer" role="dialog" aria-label="Multijugador Online WebRTC">
          <div class="mp-drawer-header">
            <div>
              <h3 class="mp-drawer-title">Multijugador · Iceberg P2P</h3>
              <div class="mp-diag-row">
                <span class="mp-status-badge ${badge.cls}">${badge.text}</span>
                <span class="mp-diag-meta">👥 ${this.snapshot.playerCount}</span>
                ${isOnline ? `<span class="mp-diag-meta">📶 ${rttText}</span>` : ''}
              </div>
            </div>
            <button class="mp-close-btn" type="button" data-mp-action="close-drawer" aria-label="Cerrar">✕</button>
          </div>

          ${
            this.feedbackMessage
              ? `<div class="mp-feedback ${this.feedbackIsError ? 'is-error' : ''}">${escapeHtml(this.feedbackMessage)}</div>`
              : ''
          }

          <section class="mp-section">
            <span class="mp-label">Tu Pingüino</span>
            <div class="mp-profile-row">
              <input
                type="text"
                class="mp-input"
                maxlength="18"
                placeholder="Nombre ártico"
                value="${escapeHtml(this.profileNameInput)}"
                data-mp-field="profile-name"
              />
              <button
                type="button"
                class="mp-dice-btn"
                data-mp-action="reroll-name"
                title="Generar nombre ártico aleatorio"
                aria-label="Generar nombre ártico aleatorio"
              >🎲</button>
            </div>
            ${(() => {
              const activeSkin = getSkinOption(this.onlineSnap.profilePreset);
              return `
                <div class="mp-profile-preview">
                  <span class="mp-preview-badge" style="border-color:${activeSkin.accentHex}">${activeSkin.icon}</span>
                  <div class="mp-preview-meta">
                    <span class="mp-preview-name">${escapeHtml(this.onlineSnap.profileName)}</span>
                    <span class="mp-preview-desc">${escapeHtml(activeSkin.label)} · ${escapeHtml(activeSkin.description)}</span>
                  </div>
                </div>
              `;
            })()}
            <div class="mp-presets-grid">
              ${PLAYER_SKIN_OPTIONS.map(
                (p) => `
                  <button
                    type="button"
                    class="mp-preset-chip ${this.onlineSnap.profilePreset === p.id ? 'is-selected' : ''}"
                    data-mp-action="select-preset"
                    data-preset="${p.id}"
                    title="${escapeHtml(p.description)}"
                  >
                    <span>${p.icon}</span> ${p.label}
                  </button>
                `
              ).join('')}
            </div>
          </section>

          <section class="mp-section">
            <span class="mp-label">Conexión Online (WebRTC P2P)</span>
            ${
              !isOnline
                ? `
                  <button type="button" class="mp-primary-btn" data-mp-action="create-room">
                    ❄ Crear Sala Online
                  </button>
                  <div class="mp-join-row">
                    <input
                      type="text"
                      class="mp-input mp-code-input"
                      maxlength="12"
                      placeholder="Código (ej. ICE-4K2M)"
                      value="${escapeHtml(this.joinCodeInput)}"
                      data-mp-field="join-code"
                    />
                    <button type="button" class="mp-secondary-btn" data-mp-action="join-room">
                      Unirse
                    </button>
                  </div>
                  <button type="button" class="mp-link-btn" data-mp-action="toggle-fallback">
                    ${this.showFallback ? '▾ Ocultar fallback manual (sin servidor)' : '▸ Fallback manual sin servidor (Oferta/Respuesta SDP)'}
                  </button>
                `
                : `
                  <div class="mp-active-room-card">
                    <div>
                      <span class="mp-room-code-label">Código de sala</span>
                      <div class="mp-room-code-val">${escapeHtml(s.roomCode || 'DIRECTO')}</div>
                    </div>
                    <div class="mp-room-card-actions">
                      ${
                        s.transport === 'peerjs' && s.roomCode
                          ? `<button type="button" class="mp-mini-action" data-mp-action="copy-invite">${this.copiedInvite ? '✓ Copiado' : '📋 Copiar enlace'}</button>`
                          : ''
                      }
                      <button type="button" class="mp-danger-btn" data-mp-action="leave-room">
                        Salir de la sala
                      </button>
                    </div>
                  </div>
                `
            }

            ${
              this.showFallback && (!isOnline || s.transport === 'manual_sdp')
                ? `
                  <div class="mp-fallback-box">
                    <p class="mp-fallback-note">Conexión 100% directa sin broker: el Host genera una Oferta, el Invitado devuelve la Respuesta.</p>
                    <div class="mp-fallback-col">
                      <button type="button" class="mp-secondary-btn" data-mp-action="manual-create-offer">
                        1. Host: Generar Oferta SDP
                      </button>
                      ${
                        this.manualOfferOutput
                          ? `
                            <textarea class="mp-textarea" readonly rows="2">${escapeHtml(this.manualOfferOutput)}</textarea>
                            <button type="button" class="mp-mini-action" data-mp-action="manual-copy-offer">Copiar Oferta</button>
                            <textarea class="mp-textarea" rows="2" placeholder="3. Pega aquí la Respuesta (PG1:...) del invitado" data-mp-field="manual-answer-in">${escapeHtml(this.manualAnswerInput)}</textarea>
                            <button type="button" class="mp-primary-btn" data-mp-action="manual-accept-answer">Conectar con Respuesta</button>
                          `
                          : ''
                      }
                    </div>
                    <div class="mp-fallback-col">
                      <textarea class="mp-textarea" rows="2" placeholder="2. Invitado: Pega aquí la Oferta (PG1:...) del Host" data-mp-field="manual-offer-in">${escapeHtml(this.manualGuestOfferInput)}</textarea>
                      <button type="button" class="mp-secondary-btn" data-mp-action="manual-accept-offer">
                        Generar Respuesta SDP
                      </button>
                      ${
                        this.manualGuestAnswerOutput
                          ? `
                            <textarea class="mp-textarea" readonly rows="2">${escapeHtml(this.manualGuestAnswerOutput)}</textarea>
                            <button type="button" class="mp-mini-action" data-mp-action="manual-copy-answer">Copiar Respuesta para el Host</button>
                          `
                          : ''
                      }
                    </div>
                  </div>
                `
                : ''
            }
          </section>

          <section class="mp-section">
            <div class="mp-row-between">
              <span class="mp-label">Modo de Economía</span>
              ${isClient ? `<span class="mp-pill-count">Fijado por Host</span>` : ''}
            </div>
            <div class="mp-mode-grid">
              <button
                type="button"
                class="mp-mode-btn ${!isShared ? 'is-selected' : ''}"
                data-mp-action="set-mode"
                data-mode="competitive"
                ${isClient ? 'disabled' : ''}
              >
                <span class="mp-mode-title">🏆 Competición</span>
                <span class="mp-mode-desc">Saldo individual y ranking en vivo</span>
              </button>
              <button
                type="button"
                class="mp-mode-btn ${isShared ? 'is-selected' : ''}"
                data-mp-action="set-mode"
                data-mode="shared_pot"
                ${isClient ? 'disabled' : ''}
              >
                <span class="mp-mode-title">🤝 Bote Común</span>
                <span class="mp-mode-desc">Único saldo compartido e historial</span>
              </button>
            </div>

            ${
              !isClient
                ? `
                  <div class="mp-row-between mp-row-spaced">
                    <span class="mp-label">Saldo inicial</span>
                    <button type="button" class="mp-mini-action" data-mp-action="apply-reset">
                      Aplicar y reiniciar
                    </button>
                  </div>
                  <div class="mp-chips-presets">
                    ${STARTING_CHIPS_PRESETS.map(
                      (val) => `
                        <button
                          type="button"
                          class="mp-chip-preset ${this.selectedStartingChips === val ? 'is-selected' : ''}"
                          data-mp-action="select-chips"
                          data-chips="${val}"
                        >
                          ${val.toLocaleString('es-ES')}
                        </button>
                      `
                    ).join('')}
                  </div>
                `
                : ''
            }
          </section>

          <section class="mp-section mp-live-section">
            ${
              !isShared
                ? `
                  <div class="mp-row-between">
                    <span class="mp-label">🏆 Ranking en tiempo real</span>
                    <span class="mp-pill-count">${this.snapshot.playerCount} jug.</span>
                  </div>
                  <div class="mp-lb-list">
                    ${this.renderLeaderboardRows()}
                  </div>
                `
                : `
                  <div class="mp-shared-banner">
                    <span class="mp-shared-label">Bote Común de la Sala</span>
                    <span class="mp-shared-value">🐟 ${this.snapshot.sharedPotBalance.toLocaleString('es-ES')}</span>
                  </div>
                  <div class="mp-row-between mp-row-spaced">
                    <span class="mp-label">👥 Miembros en sala</span>
                    <span class="mp-pill-count">${this.snapshot.playerCount} jug.</span>
                  </div>
                  <div class="mp-lb-list mp-members-list">
                    ${this.renderSharedPotMembers()}
                  </div>
                  <span class="mp-label mp-row-spaced">Historial reciente</span>
                  <div class="mp-tx-list">
                    ${this.renderHistoryRows(10)}
                  </div>
                `
            }
          </section>

          ${
            !isOnline
              ? `
                <section class="mp-section mp-sim-box">
                  <div class="mp-row-between">
                    <div>
                      <span class="mp-label">Prueba local (sin red)</span>
                      <span class="mp-sim-sub">Bots simulados solo en modo offline</span>
                    </div>
                    <button
                      type="button"
                      class="mp-toggle-btn ${simOn ? 'is-on' : ''}"
                      data-mp-action="toggle-sim"
                    >
                      ${simOn ? 'Activo' : 'Activar'}
                    </button>
                  </div>
                  ${
                    simOn
                      ? `<button type="button" class="mp-sim-play-btn" data-mp-action="sim-play-now">⚡ Simular jugada ahora</button>`
                      : ''
                  }
                </section>
              `
              : ''
          }
        </aside>
      `
      : '';

    const miniDockHtml = showMiniDock
      ? `
        <div class="mp-mini-dock" role="region" aria-label="Resumen en vivo de la sala">
          <div class="mp-mini-dock-head">
            <button type="button" class="mp-mini-dock-title" data-mp-action="open-drawer">
              ${
                isShared
                  ? `🤝 Bote Común · 🐟 ${this.snapshot.sharedPotBalance.toLocaleString('es-ES')}`
                  : `🏆 Ranking · ${this.snapshot.playerCount} en sala`
              }
              ${isOnline && s.rttMs !== null ? ` · ${s.rttMs}ms` : ''}
            </button>
            <button type="button" class="mp-mini-dock-close" data-mp-action="dismiss-mini" title="Ocultar resumen">✕</button>
          </div>
          <div class="mp-mini-dock-body">
            ${isShared ? this.renderHistoryRows(3) : this.renderLeaderboardRows(4, true)}
          </div>
        </div>
      `
      : '';

    const kickModalHtml = this.pendingKick
      ? `
        <div class="mp-kick-backdrop" data-mp-action="cancel-kick-backdrop" role="presentation">
          <div
            class="mp-kick-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="mp-kick-title"
            aria-describedby="mp-kick-desc"
          >
            <div class="mp-kick-modal-head">
              <h4 id="mp-kick-title" class="mp-kick-title">Expulsar de la sala</h4>
              <button
                type="button"
                class="mp-close-btn mp-kick-close"
                data-mp-action="cancel-kick"
                aria-label="Cancelar"
                ${this.isKicking ? 'disabled' : ''}
              >✕</button>
            </div>
            <div class="mp-kick-modal-body">
              <p id="mp-kick-desc" class="mp-kick-desc">
                ¿Seguro que quieres echar a <strong>${escapeHtml(this.pendingKick.name)}</strong> de la sala?
              </p>
              <p class="mp-kick-sub">
                Se cerrará su conexión P2P y saldrá limpiamente de cualquier mesa compartida.
              </p>
            </div>
            <div class="mp-kick-modal-actions">
              <button
                type="button"
                class="mp-secondary-btn"
                data-mp-action="cancel-kick"
                ${this.isKicking ? 'disabled' : ''}
              >
                Cancelar
              </button>
              <button
                type="button"
                class="mp-danger-btn"
                data-mp-action="confirm-kick"
                ${this.isKicking ? 'disabled' : ''}
              >
                ${this.isKicking ? 'Expulsando…' : 'Confirmar expulsión'}
              </button>
            </div>
          </div>
        </div>
      `
      : '';

    const kickedToastHtml = this.kickedBanner
      ? `
        <div class="mp-kicked-toast" role="status" aria-live="assertive">
          <div class="mp-kicked-toast-content">
            <strong>Expulsado de la sala${this.kickedBanner.roomCode ? ` · ${escapeHtml(this.kickedBanner.roomCode)}` : ''}</strong>
            <span>${escapeHtml(this.kickedBanner.reason)}. Has vuelto a tu sesión local.</span>
          </div>
          <button
            type="button"
            class="mp-kicked-toast-close"
            data-mp-action="dismiss-kicked-toast"
            aria-label="Cerrar aviso"
          >✕</button>
        </div>
      `
      : '';

    const activeEl = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    const focusedField =
      activeEl && this.root.contains(activeEl) ? activeEl.dataset.mpField ?? null : null;
    const selStart = focusedField ? activeEl?.selectionStart ?? null : null;
    const selEnd = focusedField ? activeEl?.selectionEnd ?? null : null;

    this.root.innerHTML = `${drawerHtml}${miniDockHtml}${kickModalHtml}${kickedToastHtml}`;

    if (focusedField) {
      const nextEl = this.root.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        `[data-mp-field="${focusedField}"]`
      );
      if (nextEl) {
        nextEl.focus();
        if (selStart !== null && selEnd !== null) {
          try {
            nextEl.setSelectionRange(selStart, selEnd);
          } catch {
            // Ignore selection range errors on unsupported input types
          }
        }
      }
    }
  }
}
