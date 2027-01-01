import {
  EconomyManager,
  EconomyMode,
  EconomySnapshot,
  formatSharedPotTransaction,
} from '../economy/economyManager';
import { LocalMultiplayerSimulator } from '../multiplayer/localSimulator';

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
 * Discreet Room / Multiplayer HUD providing:
 *  - Economy mode selector (Competitive vs. Shared Pot)
 *  - Optional starting balance selector
 *  - Local mock/simulation toggle (roaming + playing bots without network)
 *  - Real-time Leaderboard (Competitive) or Shared Pot balance + transaction history (Shared Pot)
 */
export class MultiplayerHud {
  private readonly root: HTMLElement;
  private readonly triggerBtn: HTMLButtonElement;
  private readonly economy: EconomyManager;
  private readonly simulator: LocalMultiplayerSimulator;
  private readonly callbacks: MultiplayerHudCallbacks;

  private drawerOpen = false;
  private miniDockDismissed = false;
  private selectedStartingChips: number;
  private snapshot: EconomySnapshot;
  private readonly unsubscribe: () => void;

  constructor(
    root: HTMLElement,
    triggerBtn: HTMLButtonElement,
    economy: EconomyManager,
    simulator: LocalMultiplayerSimulator,
    callbacks: MultiplayerHudCallbacks = {}
  ) {
    this.root = root;
    this.triggerBtn = triggerBtn;
    this.economy = economy;
    this.simulator = simulator;
    this.callbacks = callbacks;

    this.snapshot = economy.getSnapshot();
    this.selectedStartingChips = this.snapshot.startingChips;

    this.triggerBtn.addEventListener('click', this.handleTriggerClick);
    this.root.addEventListener('click', this.handleRootClick);
    window.addEventListener('keydown', this.handleKeyDown);

    this.unsubscribe = this.economy.subscribe((next) => {
      this.snapshot = next;
      this.render();
      this.callbacks.onEconomyChange?.(next);
    });

    this.render();
  }

  public dispose(): void {
    this.unsubscribe();
    this.triggerBtn.removeEventListener('click', this.handleTriggerClick);
    this.root.removeEventListener('click', this.handleRootClick);
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private handleTriggerClick = (): void => {
    this.drawerOpen = !this.drawerOpen;
    if (this.drawerOpen) {
      this.miniDockDismissed = false;
    }
    this.render();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.drawerOpen) {
      this.drawerOpen = false;
      this.render();
    }
  };

  private handleRootClick = (e: MouseEvent): void => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-mp-action]');
    if (!target) return;

    const action = target.dataset.mpAction;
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

    if (action === 'set-mode') {
      const mode = target.dataset.mode as EconomyMode | undefined;
      if (mode === 'competitive' || mode === 'shared_pot') {
        this.economy.setMode(mode);
        this.miniDockDismissed = false;
      }
      return;
    }

    if (action === 'select-chips') {
      const val = Number(target.dataset.chips);
      if (Number.isFinite(val) && val >= 100) {
        this.selectedStartingChips = val;
        this.render();
      }
      return;
    }

    if (action === 'apply-reset') {
      this.economy.resetSessionBalances(this.selectedStartingChips);
      return;
    }

    if (action === 'toggle-sim') {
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

  private syncTriggerButton(): void {
    const isShared = this.snapshot.mode === 'shared_pot';
    const simOn = this.simulator.isEnabled();
    const modeLabel = isShared ? 'Bote Común' : 'Competición';
    const countBadge = simOn ? ` (${this.snapshot.playerCount})` : '';
    this.triggerBtn.textContent = `${isShared ? '🤝' : '🏆'} Sala · ${modeLabel}${countBadge}`;
    this.triggerBtn.classList.toggle('is-active', this.drawerOpen || simOn || isShared);
  }

  private renderLeaderboardRows(limit?: number): string {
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
              <span class="mp-lb-activity">${escapeHtml(entry.activityLabel)}</span>
            </div>
            <span class="mp-lb-chips">🐟 ${entry.balance.toLocaleString('es-ES')}</span>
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
      return `<div class="mp-empty-hint">Sin movimientos aún — juega o activa los bots de prueba.</div>`;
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

    const isShared = this.snapshot.mode === 'shared_pot';
    const simOn = this.simulator.isEnabled();
    const showMiniDock = !this.drawerOpen && !this.miniDockDismissed && (simOn || isShared);

    const drawerHtml = this.drawerOpen
      ? `
        <aside class="mp-drawer" role="dialog" aria-label="Configuración de sala multijugador">
          <div class="mp-drawer-header">
            <div>
              <h3 class="mp-drawer-title">Sala del Iceberg</h3>
              <p class="mp-drawer-sub">Sesiones independientes · Pre-WebRTC</p>
            </div>
            <button class="mp-close-btn" type="button" data-mp-action="close-drawer" aria-label="Cerrar">✕</button>
          </div>

          <section class="mp-section">
            <span class="mp-label">Modo de Economía</span>
            <div class="mp-mode-grid">
              <button
                type="button"
                class="mp-mode-btn ${!isShared ? 'is-selected' : ''}"
                data-mp-action="set-mode"
                data-mode="competitive"
              >
                <span class="mp-mode-title">🏆 Competición</span>
                <span class="mp-mode-desc">Saldo individual y ranking en vivo</span>
              </button>
              <button
                type="button"
                class="mp-mode-btn ${isShared ? 'is-selected' : ''}"
                data-mp-action="set-mode"
                data-mode="shared_pot"
              >
                <span class="mp-mode-title">🤝 Bote Común</span>
                <span class="mp-mode-desc">Único saldo compartido e historial</span>
              </button>
            </div>
          </section>

          <section class="mp-section">
            <div class="mp-row-between">
              <span class="mp-label">Saldo inicial de sala</span>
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
          </section>

          <section class="mp-section mp-sim-box">
            <div class="mp-row-between">
              <div>
                <span class="mp-label">Modo Simulado (sin red)</span>
                <span class="mp-sim-sub">4 pingüinos paseando y jugando por el salón</span>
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
                ? `<button type="button" class="mp-sim-play-btn" data-mp-action="sim-play-now">⚡ Simular jugada remota ahora</button>`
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
                  <span class="mp-label">Historial reciente</span>
                  <div class="mp-tx-list">
                    ${this.renderHistoryRows(10)}
                  </div>
                `
            }
          </section>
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
            </button>
            <button type="button" class="mp-mini-dock-close" data-mp-action="dismiss-mini" title="Ocultar resumen">✕</button>
          </div>
          <div class="mp-mini-dock-body">
            ${isShared ? this.renderHistoryRows(3) : this.renderLeaderboardRows(4)}
          </div>
        </div>
      `
      : '';

    this.root.innerHTML = `${drawerHtml}${miniDockHtml}`;
  }
}
