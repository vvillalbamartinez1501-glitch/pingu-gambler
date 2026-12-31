import { SoundEngine } from '../audio/soundEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { SLOT_SYMBOLS, SlotsEngine, SpinOutcome } from '../slots/slotsEngine';
import { NpcSeatInfo } from '../world3d/types';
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

export interface SlotsHudCallbacks {
  onExit: () => void;
  onSoundToggle: () => void;
  onStartSpin3D: (outcome: SpinOutcome, onFinished: (outcome: SpinOutcome) => void) => void;
  getNpcSeats?: () => NpcSeatInfo[];
  onSetNpcOccupied?: (seatIndex: number, occupied: boolean) => boolean;
}

export class SlotsHud {
  private readonly root: HTMLElement;
  private readonly slotsEngine: SlotsEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: SlotsHudCallbacks;

  private active = false;
  private showPaytable = false;
  private showNpcModal = false;
  private bannerText =
    typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0
      ? 'Pulsa Tirar o desliza la palanca 3D'
      : 'Pulsa Espacio o tira de la palanca 3D';
  private bannerTier: 'idle' | 'spinning' | 'none' | 'small' | 'big' | 'jackpot' = 'idle';

  constructor(
    root: HTMLElement,
    slotsEngine: SlotsEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: SlotsHudCallbacks
  ) {
    this.root = root;
    this.slotsEngine = slotsEngine;
    this.pokerEngine = pokerEngine;
    this.sound = sound;
    this.callbacks = callbacks;

    this.bindShortcuts();
    this.render();
  }

  public setActive(isActive: boolean): void {
    this.active = isActive;
    if (!isActive) {
      this.showPaytable = false;
      this.showNpcModal = false;
    } else {
      this.render();
    }
  }

  public refresh(): void {
    this.render();
  }

  /** Triggered by Spacebar, 3D lever click/drag, or bottom spin button */
  public triggerSpin(): void {
    if (!this.active || this.showPaytable || this.slotsEngine.isSpinning()) return;
    this.sound.unlock();

    const chips = this.pokerEngine.getHumanChips();
    const bet = this.slotsEngine.getBet();
    if (chips < bet) {
      this.bannerText = 'Sin peces suficientes — baja la apuesta o recarga';
      this.bannerTier = 'none';
      this.render();
      return;
    }

    const outcome = this.slotsEngine.startSpin(chips);
    if (!outcome) return;

    // Deduct bet immediately from shared bankroll
    this.pokerEngine.adjustHumanChips(-outcome.bet);
    this.bannerText = 'Girando rodillos...';
    this.bannerTier = 'spinning';
    this.render();

    this.callbacks.onStartSpin3D(outcome, (finished) => {
      if (finished.payout > 0) {
        this.pokerEngine.adjustHumanChips(finished.payout);
        this.bannerText = `${finished.label}  +${finished.payout.toLocaleString('es-ES')}`;
        this.bannerTier = finished.tier;
      } else {
        this.bannerText = finished.label;
        this.bannerTier = 'none';
      }
      this.slotsEngine.completeSpin();
      this.render();
    });
  }

  private bindShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (e.key === 'Escape') {
        if (this.showNpcModal) {
          this.showNpcModal = false;
          this.render();
        } else if (this.showPaytable) {
          this.showPaytable = false;
          this.render();
        } else if (!this.slotsEngine.isSpinning()) {
          this.callbacks.onExit();
        }
        return;
      }

      if (this.showPaytable || this.showNpcModal) return;

      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.triggerSpin();
      } else if ((e.key === '+' || e.key === '=' || e.key === 'ArrowUp') && !this.slotsEngine.isSpinning()) {
        this.slotsEngine.increaseBet();
        this.render();
      } else if ((e.key === '-' || e.key === 'ArrowDown') && !this.slotsEngine.isSpinning()) {
        this.slotsEngine.decreaseBet();
        this.render();
      }
    });
  }

  private renderPaytableModal(): string {
    if (!this.showPaytable) return '';
    return `
      <div class="modal-backdrop" data-slot-action="close-paytable">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Tabla de premios Glacial Slots">
          <div class="modal-header">
            <h2>Glacial Slots — Tabla de Premios</h2>
            <button class="icon-btn" data-slot-action="close-paytable" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <p>Alinea <strong>3 símbolos iguales</strong> en la línea central dorada para el premio mayor, o <strong>2 iguales</strong> para recuperar y multiplicar tu apuesta.</p>
            <div class="hand-ladder">
              ${SLOT_SYMBOLS.map(
                (s) =>
                  `<div><strong>${s.glyph} ${s.name}</strong> — 3×: <code>×${s.payout3}</code> · 2×: <code>×${s.payout2}</code></div>`
              ).join('')}
            </div>
            <p class="shortcuts-hint"><strong>Controles:</strong> <code>Espacio</code> o clic/arrastre en la <strong>palanca 3D</strong> para tirar · <code>+</code> / <code>-</code> Apuesta · <code>Esc</code> Salir</p>
          </div>
        </div>
      </div>
    `;
  }

  public render(): void {
    const chips = this.pokerEngine.getHumanChips();
    const bet = this.slotsEngine.getBet();
    const spinning = this.slotsEngine.isSpinning();
    const isMuted = this.sound.isMuted();
    const needsRebuy = chips < bet && !spinning;

    const npcSeats = this.callbacks.getNpcSeats?.() ?? [];

    this.root.innerHTML = `
      <div class="slots-hud-shell">
        <header class="top-hud fp-top-hud">
          <div class="slots-status-banner tier-${this.bannerTier}">
            ${this.bannerText}
          </div>

          <div class="hud-actions">
            ${npcSeats.length > 0 ? renderNpcSeatsButton(npcSeats, this.showNpcModal) : ''}
            <button class="standup-btn" data-slot-action="exit" ${spinning ? 'disabled' : ''} title="Volver al salón 3D (Esc)">
              <span>← Salir</span>
              <kbd>Esc</kbd>
            </button>
            <button class="icon-btn" data-slot-action="toggle-mute" title="${isMuted ? 'Activar sonido' : 'Silenciar'}" aria-label="Sonido">
              ${isMuted ? '🔇' : '🔊'}
            </button>
            <button class="icon-btn" data-slot-action="open-paytable" title="Tabla de premios" aria-label="Tabla de premios">
              ?
            </button>
          </div>
        </header>

        <footer class="betting-dock fp-betting-dock">
          <div class="dock-inner slots-dock-inner">
            <div class="slots-balance">
              ${FISH_CHIP_SVG}
              <span class="slots-label">Saldo</span>
              <strong>${chips.toLocaleString('es-ES')}</strong>
            </div>

            <div class="slots-bet-control">
              <button class="btn-bet-step" data-slot-action="bet-down" ${spinning ? 'disabled' : ''} aria-label="Reducir apuesta">−</button>
              <div class="slots-bet-readout">
                <span class="slots-label">Apuesta</span>
                <strong>${bet}</strong>
              </div>
              <button class="btn-bet-step" data-slot-action="bet-up" ${spinning ? 'disabled' : ''} aria-label="Subir apuesta">+</button>
            </div>

            ${
              needsRebuy
                ? `<button class="btn btn-gold" data-slot-action="rebuy">${FISH_CHIP_SVG} Recargar +${STARTING_CHIPS.toLocaleString('es-ES')}</button>`
                : `<button class="btn btn-gold slots-spin-btn" data-slot-action="spin" ${spinning ? 'disabled' : ''}>
                    <span>${spinning ? 'Girando...' : 'Tirar'}</span>
                    <kbd>Espacio</kbd>
                  </button>`
            }
          </div>
        </footer>

        ${renderNpcSeatsModal(
          'Glacial Slots',
          npcSeats,
          this.showNpcModal,
          'Los pingüinos sentados en las máquinas vecinas juegan a la vez cuando tiras de la palanca.'
        )}
        ${this.renderPaytableModal()}
      </div>
    `;

    this.bindDomEvents();
  }

  private bindDomEvents(): void {
    this.root.querySelectorAll<HTMLElement>('[data-slot-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (el.classList.contains('modal-backdrop') && e.target !== el) return;
        this.sound.unlock();
        const act = el.dataset.slotAction;

        switch (act) {
          case 'spin':
            this.triggerSpin();
            break;
          case 'bet-up':
            this.slotsEngine.increaseBet();
            this.render();
            break;
          case 'bet-down':
            this.slotsEngine.decreaseBet();
            this.render();
            break;
          case 'rebuy':
            this.pokerEngine.rebuyHuman(STARTING_CHIPS);
            this.bannerText = `¡+${STARTING_CHIPS.toLocaleString('es-ES')} peces dorados recargados!`;
            this.bannerTier = 'small';
            this.render();
            break;
          case 'exit':
            if (!this.slotsEngine.isSpinning()) {
              this.callbacks.onExit();
            }
            break;
          case 'toggle-mute':
            this.sound.toggleMute();
            this.callbacks.onSoundToggle();
            this.render();
            break;
          case 'open-paytable':
            this.showPaytable = true;
            this.render();
            break;
          case 'close-paytable':
            this.showPaytable = false;
            this.render();
            break;
        }
      });
    });

    bindNpcSeatsEvents(this.root, {
      onToggleOpen: () => {
        this.sound.unlock();
        this.showPaytable = false;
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
