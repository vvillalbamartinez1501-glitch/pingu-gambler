import { SoundEngine } from '../audio/soundEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import {
  getPocketColor,
  PlacedBet,
  ROULETTE_CHIP_VALUES,
  RouletteBetSpot,
  RouletteEngine,
  RouletteNpcSeat,
  RouletteSpinResult,
} from '../roulette/rouletteEngine';
import { RouletteCameraFocus } from '../world3d/rouletteTable3D';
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

export interface RouletteHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onSyncBets3D: (bets: PlacedBet[]) => void;
  onSyncNpcSeats3D?: (seats: RouletteNpcSeat[]) => void;
  onStartSpin3D: (
    result: RouletteSpinResult,
    onComplete: (res: RouletteSpinResult) => void
  ) => void;
  onToggleCameraFocus: () => RouletteCameraFocus;
}

export class RouletteHud {
  private readonly root: HTMLElement;
  private readonly rouletteEngine: RouletteEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: RouletteHudCallbacks;

  private active = false;
  private showRules = false;
  private showNpcModal = false;
  private removeMode = false;
  private hoveredSpot: RouletteBetSpot | null = null;
  private cameraFocus: RouletteCameraFocus = 'table';
  private bannerText =
    typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0
      ? 'Toca el tapete 3D para apostar'
      : 'Haz clic en el tapete 3D para apostar (clic izq. poner · der. quitar)';
  private bannerTier: 'idle' | 'spinning' | 'win' | 'lose' = 'idle';

  constructor(
    root: HTMLElement,
    rouletteEngine: RouletteEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: RouletteHudCallbacks
  ) {
    this.root = root;
    this.rouletteEngine = rouletteEngine;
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
      this.removeMode = false;
      this.hoveredSpot = null;
      this.cameraFocus = 'table';
    } else {
      this.callbacks.onSyncBets3D(this.rouletteEngine.getBets());
      this.callbacks.onSyncNpcSeats3D?.(this.rouletteEngine.getNpcSeats());
      this.render();
    }
  }

  public refresh(): void {
    this.render();
  }

  public handleSpotHover(spot: RouletteBetSpot | null): void {
    this.hoveredSpot = spot;
    const tip = this.root.querySelector<HTMLElement>('.rl-hover-pill');
    if (tip) {
      if (spot) {
        tip.textContent = spot.label;
        tip.hidden = false;
      } else {
        tip.hidden = true;
      }
    }
  }

  public handleSpotClick(spot: RouletteBetSpot, button: 'left' | 'right'): void {
    if (!this.active || this.showRules || this.rouletteEngine.isSpinning()) return;
    this.sound.unlock();

    if (button === 'right' || this.removeMode) {
      const refunded = this.rouletteEngine.removeChipFromSpot(spot.id);
      if (refunded > 0) {
        this.pokerEngine.adjustHumanChips(refunded);
        this.sound.playChipRemove();
        this.bannerText = `Ficha retirada de ${spot.label}`;
        this.bannerTier = 'idle';
        this.callbacks.onSyncBets3D(this.rouletteEngine.getBets());
        this.render();
      }
      return;
    }

    const chips = this.pokerEngine.getHumanChips();
    const spent = this.rouletteEngine.placeChip(spot, chips);
    if (spent > 0) {
      this.pokerEngine.adjustHumanChips(-spent);
      this.sound.playChipBet();
      this.bannerText = `Apostado ${spent} en ${spot.label}`;
      this.bannerTier = 'idle';
      this.callbacks.onSyncBets3D(this.rouletteEngine.getBets());
      this.render();
    } else if (chips < this.rouletteEngine.getSelectedChip()) {
      this.bannerText = 'Saldo insuficiente para esa ficha — elige una menor o recarga';
      this.bannerTier = 'lose';
      this.render();
    }
  }

  public triggerSpin(): void {
    if (!this.active || this.showRules || this.rouletteEngine.isSpinning()) return;
    if (this.rouletteEngine.getTotalBet() <= 0) return;

    this.sound.unlock();
    this.removeMode = false;
    const result = this.rouletteEngine.startSpin();
    if (!result) return;
    this.callbacks.onSyncNpcSeats3D?.(this.rouletteEngine.getNpcSeats());

    this.bannerText = 'No va más — ¡Girando la Ruleta Europea!';
    this.bannerTier = 'spinning';
    this.render();

    this.callbacks.onStartSpin3D(result, (finished) => {
      if (finished.totalPayout > 0) {
        this.pokerEngine.adjustHumanChips(finished.totalPayout);
        const colorEs =
          finished.winningColor === 'green'
            ? 'Verde'
            : finished.winningColor === 'red'
            ? 'Rojo'
            : 'Negro';
        this.bannerText = finished.hitStraight
          ? `¡PLENO ${finished.winningNumber} (${colorEs})! Ganas +${finished.totalPayout.toLocaleString('es-ES')}`
          : `Sale ${finished.winningNumber} (${colorEs}) — ¡Cobras +${finished.totalPayout.toLocaleString('es-ES')}!`;
        this.bannerTier = 'win';
      } else {
        const colorEs =
          finished.winningColor === 'green'
            ? 'Verde'
            : finished.winningColor === 'red'
            ? 'Rojo'
            : 'Negro';
        this.bannerText = `Sale ${finished.winningNumber} (${colorEs}) — Sin premio`;
        this.bannerTier = 'lose';
      }

      this.rouletteEngine.completeSpin();
      this.callbacks.onSyncBets3D([]);
      this.render();
    });
  }

  private handleStandUp(): void {
    if (this.rouletteEngine.isSpinning()) return;
    // Refund any unspun chips currently sitting on the felt
    const refund = this.rouletteEngine.clearAll();
    if (refund > 0) {
      this.pokerEngine.adjustHumanChips(refund);
      this.callbacks.onSyncBets3D([]);
    }
    this.callbacks.onStandUp();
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
        } else {
          this.handleStandUp();
        }
        return;
      }

      if (this.showRules || this.showNpcModal) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.triggerSpin();
      } else if (e.key.toLowerCase() === 'v' && !e.repeat) {
        this.cameraFocus = this.callbacks.onToggleCameraFocus();
        this.render();
      } else if (
        !this.rouletteEngine.isSpinning() &&
        /^[1-9]$/.test(e.key)
      ) {
        const chipIdx = Number(e.key) - 1;
        if (chipIdx >= 0 && chipIdx < ROULETTE_CHIP_VALUES.length) {
          this.rouletteEngine.setSelectedChip(ROULETTE_CHIP_VALUES[chipIdx]);
          this.render();
        }
      } else if ((e.key.toLowerCase() === 'z' || e.key === 'Backspace') && !this.rouletteEngine.isSpinning()) {
        const refund = this.rouletteEngine.undoLastChip();
        if (refund > 0) {
          this.pokerEngine.adjustHumanChips(refund);
          this.sound.playChipRemove();
          this.callbacks.onSyncBets3D(this.rouletteEngine.getBets());
          this.render();
        }
      }
    });
  }

  private renderRulesModal(): string {
    if (!this.showRules) return '';
    return `
      <div class="modal-backdrop" data-rl-action="close-rules">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Reglas de Glacial Roulette">
          <div class="modal-header">
            <h2>Glacial Roulette — Ruleta Europea (0–36)</h2>
            <button class="icon-btn" data-rl-action="close-rules" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <p>Ruleta europea de <strong>un solo cero (0–36)</strong>. Haz clic directamente sobre las casillas, líneas o intersecciones del tapete 3D para apilar fichas.</p>
            <div class="hand-ladder">
              <div><strong>Pleno (1 número):</strong> Paga <code>35:1</code></div>
              <div><strong>Caballo (2 números, borde):</strong> Paga <code>17:1</code></div>
              <div><strong>Cuadro (4 números, esquina):</strong> Paga <code>8:1</code></div>
              <div><strong>Docenas / Columnas (12 números):</strong> Paga <code>2:1</code></div>
              <div><strong>Rojo / Negro / Par / Impar / 1-18 / 19-36:</strong> Paga <code>1:1</code></div>
            </div>
            <p class="shortcuts-hint"><strong>Controles:</strong> Clic izq. poner ficha · Clic der. quitar ficha · <code>1–${ROULETTE_CHIP_VALUES.length}</code> Elegir ficha · <code>Z</code> Deshacer · <code>V</code> Vista rueda/tapete · <code>Espacio</code> Girar · <code>Esc</code> Levantarse</p>
          </div>
        </div>
      </div>
    `;
  }

  public render(): void {
    const chips = this.pokerEngine.getHumanChips();
    const totalBet = this.rouletteEngine.getTotalBet();
    const selectedChip = this.rouletteEngine.getSelectedChip();
    const spinning = this.rouletteEngine.isSpinning();
    const isMuted = this.sound.isMuted();
    const recent = this.rouletteEngine.getRecentNumbers();
    const needsRebuy = chips === 0 && totalBet === 0 && !spinning;

    const historyHtml =
      recent.length > 0
        ? `<div class="rl-history">
            ${recent
              .slice(0, 8)
              .map((n) => `<span class="rl-hist-dot color-${getPocketColor(n)}">${n}</span>`)
              .join('')}
          </div>`
        : '';

    const bannerClass =
      this.bannerTier === 'win'
        ? 'tier-jackpot'
        : this.bannerTier === 'spinning'
        ? 'tier-small'
        : 'tier-idle';

    const npcSeats: NpcSeatInfo[] = this.rouletteEngine.getNpcSeats().map((npc) => ({
      game: 'roulette',
      seatIndex: npc.seatIndex,
      seatLabel: npc.seatLabel,
      npcName: npc.name,
      occupied: npc.occupied,
      extraInfo:
        npc.lastStaked > 0
          ? npc.lastPayout > 0
            ? `Última ronda: +${npc.lastPayout}`
            : 'Última ronda: sin premio'
          : 'Apuesta junto a ti en cada giro',
    }));

    this.root.innerHTML = `
      <div class="slots-hud-shell">
        <header class="top-hud fp-top-hud">
          <div class="bj-score-cluster">
            <div class="rl-top-row">
              <div class="slots-status-banner ${bannerClass}">${this.bannerText}</div>
              <div class="rl-hover-pill" ${this.hoveredSpot ? '' : 'hidden'}>${this.hoveredSpot?.label ?? ''}</div>
            </div>
            ${historyHtml}
          </div>

          <div class="hud-actions">
            ${renderUtilityGroup(`
              ${renderNpcSeatsButton(npcSeats, this.showNpcModal)}
              <button class="standup-btn" data-rl-action="toggle-view" title="Alternar vista entre tapete y rueda (V)">
                <span>${this.cameraFocus === 'table' ? '🎡 Vista Rueda' : '🎯 Vista Tapete'}</span>
                <kbd>V</kbd>
              </button>
              <button class="icon-btn" data-rl-action="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
                ${isMuted ? '🔇' : '🔊'}
              </button>
              <button class="icon-btn" data-rl-action="open-rules" title="Reglas y pagos" aria-label="Reglas">
                ?
              </button>
            `)}
            <button class="standup-btn" data-rl-action="stand-up" ${spinning ? 'disabled' : ''} title="Volver al salón 3D (Esc)">
              <span>← <span class="pg-hide-mobile">Levantarse</span></span>
              <kbd>Esc</kbd>
            </button>
          </div>
        </header>

        <footer class="betting-dock fp-betting-dock">
          <div class="dock-inner rl-dock-inner">
            <div class="rl-stats">
              <div class="slots-balance">
                ${FISH_CHIP_SVG}
                <strong>${chips.toLocaleString('es-ES')}</strong>
              </div>
              <div class="rl-bet-total">
                <span class="slots-label">Apuesta</span>
                <strong>${totalBet.toLocaleString('es-ES')}</strong>
              </div>
            </div>

            <div class="rl-chip-selector" role="group" aria-label="Denominación de ficha">
              ${ROULETTE_CHIP_VALUES.map(
                (val, idx) => `
                <button
                  class="rl-chip-btn chip-v${val} ${selectedChip === val ? 'is-selected' : ''}"
                  data-rl-chip="${val}"
                  title="Ficha de ${val} (tecla ${idx + 1})"
                  ${spinning ? 'disabled' : ''}
                >${val}</button>`
              ).join('')}
            </div>

            <div class="rl-utility-btns">
              <button class="btn-chip-preset rl-util ${this.removeMode ? 'is-active' : ''}" data-rl-action="toggle-remove" ${spinning || totalBet === 0 ? 'disabled' : ''} title="Toca una casilla del tapete para quitar fichas">${this.removeMode ? '✓ Quitar' : '− Quitar'}</button>
              <button class="btn-chip-preset rl-util" data-rl-action="undo" ${!this.rouletteEngine.canUndo() ? 'disabled' : ''} title="Deshacer última ficha (Z)">Deshacer</button>
              <button class="btn-chip-preset rl-util" data-rl-action="clear" ${spinning || totalBet === 0 ? 'disabled' : ''} title="Retirar todas las fichas">Limpiar</button>
              <button class="btn-chip-preset rl-util" data-rl-action="rebet" ${!this.rouletteEngine.canRebet() ? 'disabled' : ''} title="Repetir apuesta anterior">Repetir</button>
              <button class="btn-chip-preset rl-util" data-rl-action="double" ${spinning || totalBet === 0 || chips < totalBet ? 'disabled' : ''} title="Doblar apuestas en el tapete">×2</button>
            </div>

            ${
              needsRebuy
                ? `<button class="btn btn-gold" data-rl-action="rebuy">${FISH_CHIP_SVG} Recargar +${STARTING_CHIPS.toLocaleString('es-ES')}</button>`
                : `<button class="btn btn-gold slots-spin-btn" data-rl-action="spin" ${spinning || totalBet === 0 ? 'disabled' : ''}>
                    <span>${spinning ? 'Girando...' : 'Girar'}</span>
                    <kbd>Espacio</kbd>
                  </button>`
            }
          </div>
        </footer>

        ${renderNpcSeatsModal(
          'Glacial Roulette',
          npcSeats,
          this.showNpcModal,
          'Los pingüinos sentados apuestan contigo en cada giro y celebran sus aciertos.'
        )}
        ${this.renderRulesModal()}
      </div>
    `;

    this.bindDomEvents();
    bindUtilityGroup(this.root);
  }

  private bindDomEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-rl-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.unlock();
        this.rouletteEngine.setSelectedChip(Number(btn.dataset.rlChip));
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-rl-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (el.classList.contains('modal-backdrop') && e.target !== el) return;
        this.sound.unlock();
        const act = el.dataset.rlAction;

        switch (act) {
          case 'spin':
            this.triggerSpin();
            break;
          case 'toggle-remove':
            this.removeMode = !this.removeMode;
            this.bannerText = this.removeMode
              ? 'Modo Quitar activo: toca una casilla para retirar fichas'
              : 'Toca el tapete 3D para apostar';
            this.bannerTier = 'idle';
            this.render();
            break;
          case 'undo': {
            const refund = this.rouletteEngine.undoLastChip();
            if (refund > 0) {
              this.pokerEngine.adjustHumanChips(refund);
              this.sound.playChipRemove();
              this.callbacks.onSyncBets3D(this.rouletteEngine.getBets());
              this.render();
            }
            break;
          }
          case 'clear': {
            const refund = this.rouletteEngine.clearAll();
            this.removeMode = false;
            if (refund > 0) {
              this.pokerEngine.adjustHumanChips(refund);
              this.sound.playChipRemove();
              this.bannerText = 'Todas las fichas retiradas del tapete';
              this.bannerTier = 'idle';
              this.callbacks.onSyncBets3D([]);
              this.render();
            }
            break;
          }
          case 'rebet': {
            const spent = this.rouletteEngine.rebet(this.pokerEngine.getHumanChips());
            if (spent > 0) {
              this.pokerEngine.adjustHumanChips(-spent);
              this.sound.playChipBet();
              this.callbacks.onSyncBets3D(this.rouletteEngine.getBets());
              this.render();
            }
            break;
          }
          case 'double': {
            const spent = this.rouletteEngine.doubleBets(this.pokerEngine.getHumanChips());
            if (spent > 0) {
              this.pokerEngine.adjustHumanChips(-spent);
              this.sound.playChipBet();
              this.callbacks.onSyncBets3D(this.rouletteEngine.getBets());
              this.render();
            }
            break;
          }
          case 'rebuy':
            this.pokerEngine.rebuyHuman(STARTING_CHIPS);
            this.bannerText = `¡+${STARTING_CHIPS.toLocaleString('es-ES')} peces dorados recargados!`;
            this.bannerTier = 'win';
            this.render();
            break;
          case 'toggle-view':
            this.cameraFocus = this.callbacks.onToggleCameraFocus();
            this.render();
            break;
          case 'stand-up':
            this.handleStandUp();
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
        if (this.rouletteEngine.setNpcOccupied(seatIndex, occupied)) {
          this.callbacks.onSyncNpcSeats3D?.(this.rouletteEngine.getNpcSeats());
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
      onSetAll: (occupied) => {
        this.sound.unlock();
        let changed = false;
        for (const s of this.rouletteEngine.getNpcSeats()) {
          if (this.rouletteEngine.setNpcOccupied(s.seatIndex, occupied)) changed = true;
        }
        if (changed) {
          this.callbacks.onSyncNpcSeats3D?.(this.rouletteEngine.getNpcSeats());
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
    });
  }
}
