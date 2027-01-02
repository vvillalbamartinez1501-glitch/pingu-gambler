import { SoundEngine } from '../audio/soundEngine';
import {
  PLINKO_ROW_OPTIONS,
  PlinkoEngine,
  PlinkoLandingResult,
  PlinkoRisk,
  PlinkoRows,
} from '../plinko/plinkoEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { NpcSeatInfo } from '../world3d/types';
import { bindUtilityGroup, renderUtilityGroup } from './clubMenu';
import {
  bindNpcSeatsEvents,
  renderNpcSeatsButton,
  renderNpcSeatsModal,
} from './npcSeatPanel';

const FISH_CHIP_SVG = `
  <svg class="fish-chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" fill="#132c3d" stroke="#f5b841" stroke-width="1.8"/>
    <circle cx="12" cy="12" r="7.5" fill="none" stroke="#f5b841" stroke-width="0.9" stroke-dasharray="2.5 2"/>
    <path d="M7.5 12 C9.5 9.2 13.5 9.2 15.8 12 C13.5 14.8 9.5 14.8 7.5 12 Z" fill="#fbbf24"/>
    <polygon points="15.2,12 18.2,9.8 18.2,14.2" fill="#f59e0b"/>
    <circle cx="10.3" cy="11.5" r="0.85" fill="#081521"/>
  </svg>
`;

export interface PlinkoHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onLayoutChange: () => void;
  getNpcSeats?: () => NpcSeatInfo[];
  onSetNpcOccupied?: (seatIndex: number, occupied: boolean) => boolean;
}

export class PlinkoHud {
  private readonly root: HTMLElement;
  private readonly plinkoEngine: PlinkoEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: PlinkoHudCallbacks;

  private active = false;
  private showRules = false;
  private showNpcModal = false;
  private bannerText =
    typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0
      ? 'Pulsa Soltar Bola o toca lo alto del tablero'
      : 'Pulsa Espacio o haz clic en la parte superior del tablero para soltar bolas';
  private bannerTier: 'idle' | 'small' | 'big' | 'jackpot' = 'idle';

  constructor(
    root: HTMLElement,
    plinkoEngine: PlinkoEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: PlinkoHudCallbacks
  ) {
    this.root = root;
    this.plinkoEngine = plinkoEngine;
    this.pokerEngine = pokerEngine;
    this.sound = sound;
    this.callbacks = callbacks;

    this.bindShortcuts();
    this.render();
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
    if (!isActive) {
      this.showRules = false;
      this.showNpcModal = false;
    } else {
      this.render();
    }
  }

  public refresh(): void {
    this.render();
  }

  public triggerDrop(dropXNorm = 0): void {
    if (!this.active || this.showRules) return;
    this.sound.unlock();

    const chips = this.pokerEngine.getHumanChips();
    const res = this.plinkoEngine.dropBall(chips, dropXNorm);
    if (!res) {
      this.bannerText = 'Saldo insuficiente — baja la apuesta o recarga';
      this.bannerTier = 'idle';
      this.render();
      return;
    }

    this.pokerEngine.adjustHumanChips(-res.cost);
    this.sound.playPlinkoDrop();
    this.render();
  }

  public handleLandings(landings: PlinkoLandingResult[]): void {
    if (landings.length === 0) return;

    let totalPaid = 0;
    let best: PlinkoLandingResult = landings[0];
    for (const l of landings) {
      totalPaid += l.payout;
      if (l.multiplier > best.multiplier) best = l;
    }

    if (totalPaid > 0) {
      this.pokerEngine.adjustHumanChips(totalPaid);
    }

    if (best.multiplier >= 10) {
      this.bannerText = `¡JACKPOT ×${best.multiplier}! +${best.payout.toLocaleString('es-ES')}`;
      this.bannerTier = 'jackpot';
    } else if (best.multiplier >= 2) {
      this.bannerText = `¡Gran caída ×${best.multiplier}! +${best.payout.toLocaleString('es-ES')}`;
      this.bannerTier = 'big';
    } else if (best.multiplier >= 1) {
      this.bannerText = `Ranura ×${best.multiplier} (+${best.payout.toLocaleString('es-ES')})`;
      this.bannerTier = 'small';
    } else {
      this.bannerText = `Ranura ×${best.multiplier} (+${best.payout.toLocaleString('es-ES')})`;
      this.bannerTier = 'idle';
    }

    if (this.active) {
      this.render();
    }
  }

  private bindShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (e.key === 'Escape') {
        if (this.showNpcModal) {
          this.showNpcModal = false;
          this.render();
        } else if (this.showRules) {
          this.showRules = false;
          this.render();
        } else if (!this.plinkoEngine.hasActiveBalls()) {
          this.callbacks.onStandUp();
        }
        return;
      }

      if (this.showRules || this.showNpcModal) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.triggerDrop(0);
      } else if (e.key === '+' || e.key === '=' || e.key === 'ArrowUp') {
        this.plinkoEngine.increaseBet();
        this.render();
      } else if (e.key === '-' || e.key === 'ArrowDown') {
        this.plinkoEngine.decreaseBet();
        this.render();
      }
    });
  }

  private renderRulesModal(): string {
    if (!this.showRules) return '';
    return `
      <div class="modal-backdrop" data-pl-action="close-rules">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Reglas de Glacial Plinko">
          <div class="modal-header">
            <h2>Glacial Plinko — Iceberg Lounge</h2>
            <button class="icon-btn" data-pl-action="close-rules" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <p>Suelta perlas de hielo desde lo alto de la pirámide de clavijas y gana según la ranura multiplicadora inferior donde caigan. Puedes lanzar <strong>varias bolas simultáneas</strong>.</p>
            <div class="hand-ladder">
              <div><strong>Riesgo Bajo:</strong> Premios frecuentes y estables (hasta <code>×8</code>)</div>
              <div><strong>Riesgo Medio:</strong> Equilibrio entre centro y bordes (hasta <code>×25</code>)</div>
              <div><strong>Riesgo Alto:</strong> Bordes explosivos con Jackpot de hasta <code>×60</code></div>
              <div><strong>Filas (8 / 12 / 16):</strong> Ajusta la altura y densidad de la pirámide</div>
            </div>
            <p class="shortcuts-hint"><strong>Controles:</strong> <code>Espacio</code> o clic en la parte superior del tablero para soltar · <code>+</code> / <code>-</code> Apuesta · <code>Esc</code> Levantarse</p>
          </div>
        </div>
      </div>
    `;
  }

  public render(): void {
    const chips = this.pokerEngine.getHumanChips();
    const bet = this.plinkoEngine.getBet();
    const risk = this.plinkoEngine.getRisk();
    const rows = this.plinkoEngine.getRows();
    const hasBalls = this.plinkoEngine.hasActiveBalls();
    const isMuted = this.sound.isMuted();
    const recent = this.plinkoEngine.getRecentResults();
    const needsRebuy = chips < bet && !hasBalls;

    const recentHtml =
      recent.length > 0
        ? `<div class="rl-history">
            ${recent
              .slice(0, 7)
              .map((r) => {
                const cls =
                  r.multiplier >= 10
                    ? 'pl-m-jackpot'
                    : r.multiplier >= 2
                    ? 'pl-m-big'
                    : r.multiplier >= 1
                    ? 'pl-m-even'
                    : 'pl-m-low';
                return `<span class="pl-hist-pill ${cls}">${r.multiplier}×</span>`;
              })
              .join('')}
          </div>`
        : '';

    const riskLabels: Record<PlinkoRisk, string> = {
      low: 'Bajo',
      medium: 'Medio',
      high: 'Alto',
    };

    const npcSeats = this.callbacks.getNpcSeats?.() ?? [];

    this.root.innerHTML = `
      <div class="slots-hud-shell">
        <header class="top-hud fp-top-hud">
          <div class="bj-score-cluster">
            <div class="slots-status-banner tier-${this.bannerTier}">
              ${this.bannerText}
            </div>
            ${recentHtml}
          </div>

          <div class="hud-actions">
            ${renderUtilityGroup(`
              ${npcSeats.length > 0 ? renderNpcSeatsButton(npcSeats, this.showNpcModal) : ''}
              <button class="icon-btn" data-pl-action="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
                ${isMuted ? '🔇' : '🔊'}
              </button>
              <button class="icon-btn" data-pl-action="open-rules" title="Reglas de Plinko" aria-label="Reglas">
                ?
              </button>
            `)}
            <button class="standup-btn" data-pl-action="stand-up" ${hasBalls ? 'disabled' : ''} title="${hasBalls ? 'Espera a que caigan las bolas activas' : 'Volver al salón 3D (Esc)'}">
              <span>← <span class="pg-hide-mobile">Levantarse</span></span>
              <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        <footer class="betting-dock fp-betting-dock">
          <div class="dock-inner pl-dock-inner">
            <div class="slots-balance">
              ${FISH_CHIP_SVG}
              <strong>${chips.toLocaleString('es-ES')}</strong>
            </div>

            <div class="slots-bet-control">
              <button class="btn-bet-step" data-pl-action="bet-down" aria-label="Reducir apuesta">−</button>
              <div class="slots-bet-readout">
                <span class="slots-label">Apuesta</span>
                <strong>${bet}</strong>
              </div>
              <button class="btn-bet-step" data-pl-action="bet-up" aria-label="Subir apuesta">+</button>
            </div>

            <div class="pl-seg-group" role="group" aria-label="Nivel de riesgo">
              ${(['low', 'medium', 'high'] as PlinkoRisk[])
                .map(
                  (r) =>
                    `<button class="pl-seg-btn ${risk === r ? 'is-active' : ''}" data-pl-risk="${r}" ${hasBalls ? 'disabled' : ''}>${riskLabels[r]}</button>`
                )
                .join('')}
            </div>

            <div class="pl-seg-group" role="group" aria-label="Número de filas">
              ${PLINKO_ROW_OPTIONS.map(
                (rc) =>
                  `<button class="pl-seg-btn ${rows === rc ? 'is-active' : ''}" data-pl-rows="${rc}" ${hasBalls ? 'disabled' : ''}>${rc}F</button>`
              ).join('')}
            </div>

            ${
              needsRebuy
                ? `<button class="btn btn-gold" data-pl-action="rebuy">${FISH_CHIP_SVG} Recargar +${STARTING_CHIPS.toLocaleString('es-ES')}</button>`
                : `<button class="btn btn-gold slots-spin-btn" data-pl-action="drop" ${chips < bet ? 'disabled' : ''}>
                    <span>Soltar Bola</span>
                    <kbd>Espacio</kbd>
                  </button>`
            }
          </div>
        </footer>

        ${renderNpcSeatsModal(
          'Glacial Plinko',
          npcSeats,
          this.showNpcModal,
          'Elige qué pingüinos se sientan a animar junto al muro de Plinko.'
        )}
        ${this.renderRulesModal()}
      </div>
    `;

    this.bindDomEvents();
    bindUtilityGroup(this.root);
  }

  private bindDomEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-pl-risk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.unlock();
        if (this.plinkoEngine.setRisk(btn.dataset.plRisk as PlinkoRisk)) {
          this.callbacks.onLayoutChange();
          this.render();
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pl-rows]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.unlock();
        if (this.plinkoEngine.setRows(Number(btn.dataset.plRows) as PlinkoRows)) {
          this.callbacks.onLayoutChange();
          this.render();
        }
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-pl-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (el.classList.contains('modal-backdrop') && e.target !== el) return;
        this.sound.unlock();
        const act = el.dataset.plAction;

        switch (act) {
          case 'drop':
            this.triggerDrop(0);
            break;
          case 'bet-up':
            this.plinkoEngine.increaseBet();
            this.render();
            break;
          case 'bet-down':
            this.plinkoEngine.decreaseBet();
            this.render();
            break;
          case 'rebuy':
            this.pokerEngine.rebuyHuman(STARTING_CHIPS);
            this.bannerText = `¡+${STARTING_CHIPS.toLocaleString('es-ES')} peces dorados recargados!`;
            this.bannerTier = 'small';
            this.render();
            break;
          case 'stand-up':
            if (!this.plinkoEngine.hasActiveBalls()) {
              this.callbacks.onStandUp();
            }
            break;
          case 'toggle-mute':
            this.sound.toggleMute();
            this.callbacks.onSoundToggle();
            this.render();
            break;
          case 'open-rules':
            this.showRules = true;
            this.render();
            break;
          case 'close-rules':
            this.showRules = false;
            this.render();
            break;
        }
      });
    });

    bindNpcSeatsEvents(this.root, {
      onToggleOpen: () => {
        this.sound.unlock();
        this.showRules = false;
        this.showNpcModal = !this.showNpcModal;
        this.render();
      },
      onClose: () => {
        this.showNpcModal = false;
        this.render();
      },
      onSetSeat: (seatIndex, occupied) => {
        this.sound.unlock();
        if (this.callbacks.onSetNpcOccupied?.(seatIndex, occupied)) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
      onSetAll: (occupied) => {
        this.sound.unlock();
        let changed = false;
        for (const s of this.callbacks.getNpcSeats?.() ?? []) {
          if (this.callbacks.onSetNpcOccupied?.(s.seatIndex, occupied)) changed = true;
        }
        if (changed) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
    });
  }
}
