import { SoundEngine } from '../audio/soundEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { bindUtilityGroup, renderUtilityGroup } from './clubMenu';
import {
  SCRATCH_SYMBOL_MAP,
  SCRATCH_SYMBOLS,
  SCRATCH_TIER_MAP,
  SCRATCH_TIERS,
  ScratchEngine,
  ScratchTicket,
  ScratchTierId,
  ScratchWinTier,
} from '../scratch/scratchEngine';

const AUTO_REVEAL_THRESHOLD = 0.65;

const FISH_CHIP_SVG = `
  <svg class="fish-chip-icon" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" fill="#132c3d" stroke="#f5b841" stroke-width="1.8"/>
    <circle cx="12" cy="12" r="7.5" fill="none" stroke="#f5b841" stroke-width="0.9" stroke-dasharray="2.5 2"/>
    <path d="M7.5 12 C9.5 9.2 13.5 9.2 15.8 12 C13.5 14.8 9.5 14.8 7.5 12 Z" fill="#fbbf24"/>
    <polygon points="15.2,12 18.2,9.8 18.2,14.2" fill="#f59e0b"/>
    <circle cx="10.3" cy="11.5" r="0.85" fill="#081521"/>
  </svg>
`;

export interface ScratchHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onSelectTierPreview: (tierId: ScratchTierId) => void;
  onTicketPurchased: (ticket: ScratchTicket) => void;
  onTriggerAutoReveal: () => void;
  onTicketRevealed: (winTier: ScratchWinTier) => void;
}

export class ScratchHud {
  private readonly root: HTMLElement;
  private readonly scratchEngine: ScratchEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: ScratchHudCallbacks;

  private active = false;
  private showRules = false;
  private scratchProgress = 0;
  private ticketRevealed = false;
  private bannerText = 'Elige un boleto y ráscalo con el ratón o el dedo';
  private bannerTier: 'idle' | 'small' | 'big' | 'jackpot' | 'lose' = 'idle';

  constructor(
    root: HTMLElement,
    scratchEngine: ScratchEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: ScratchHudCallbacks
  ) {
    this.root = root;
    this.scratchEngine = scratchEngine;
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
    } else {
      const activeTicket = this.scratchEngine.getActiveTicket();
      if (!activeTicket) {
        this.callbacks.onSelectTierPreview(this.scratchEngine.getSelectedTier());
      }
      this.render();
    }
  }

  public refresh(): void {
    this.render();
  }

  /** Called by CasinoWorld as the player scratches the 3D ticket card */
  public handleScratchProgress(progress: number): void {
    if (!this.active || this.ticketRevealed) return;
    const ticket = this.scratchEngine.getActiveTicket();
    if (!ticket) return;

    this.scratchProgress = Math.max(this.scratchProgress, Math.min(1, progress));

    // Update lightweight progress bar DOM without full re-render on every pointermove
    const pct = Math.round(this.scratchProgress * 100);
    const fill = this.root.querySelector<HTMLElement>('#scratch-progress-fill');
    const label = this.root.querySelector<HTMLElement>('#scratch-progress-pct');
    if (fill) fill.style.width = `${pct}%`;
    if (label) label.textContent = `${pct}%`;

    if (this.scratchProgress >= AUTO_REVEAL_THRESHOLD) {
      this.revealActiveTicket();
    }
  }

  public buyTicket(tierId: ScratchTierId): void {
    if (!this.active) return;
    this.sound.unlock();

    const chips = this.pokerEngine.getHumanChips();
    const ticket = this.scratchEngine.buyTicket(tierId, chips);
    if (!ticket) {
      this.bannerText = 'Saldo insuficiente — elige un boleto más económico o recarga';
      this.bannerTier = 'lose';
      this.render();
      return;
    }

    this.pokerEngine.adjustHumanChips(-ticket.price);
    this.sound.playTicketBuy();
    this.scratchProgress = 0;
    this.ticketRevealed = false;
    this.bannerText = 'Arrastra la moneda sobre la escarcha para descubrir tus premios';
    this.bannerTier = 'idle';

    this.callbacks.onTicketPurchased(ticket);
    this.render();
  }

  public revealActiveTicket(): void {
    const ticket = this.scratchEngine.getActiveTicket();
    if (!ticket || this.ticketRevealed) return;

    this.ticketRevealed = true;
    this.scratchProgress = 1;
    this.callbacks.onTriggerAutoReveal();

    const claim = this.scratchEngine.claimActiveTicket();
    if (!claim.alreadyClaimed && claim.payout > 0) {
      this.pokerEngine.adjustHumanChips(claim.payout);
    }

    if (claim.payout > 0 && ticket.winningSymbol) {
      const sym = SCRATCH_SYMBOL_MAP[ticket.winningSymbol];
      if (claim.winTier === 'jackpot') {
        this.bannerText = `¡JACKPOT 3× ${sym.emoji} ${sym.name.toUpperCase()}! +${claim.payout.toLocaleString('es-ES')}`;
        this.bannerTier = 'jackpot';
        this.sound.playScratchWin('jackpot');
      } else if (claim.winTier === 'big') {
        this.bannerText = `¡Gran Premio 3× ${sym.emoji} ${sym.name}! +${claim.payout.toLocaleString('es-ES')}`;
        this.bannerTier = 'big';
        this.sound.playScratchWin('big');
      } else {
        this.bannerText = `¡Premio 3× ${sym.emoji} ${sym.name}! +${claim.payout.toLocaleString('es-ES')}`;
        this.bannerTier = 'small';
        this.sound.playScratchWin('small');
      }
      this.callbacks.onTicketRevealed(claim.winTier);
    } else {
      this.bannerText = 'Sin combinación ganadora esta vez — ¡inténtalo con otro boleto!';
      this.bannerTier = 'lose';
      this.sound.playScratchLose();
      this.callbacks.onTicketRevealed('none');
    }

    this.render();
  }

  private bindShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (e.key === 'Escape') {
        if (this.showRules) {
          this.showRules = false;
          this.render();
        } else {
          this.callbacks.onStandUp();
        }
        return;
      }

      if (this.showRules) return;

      if (e.code === 'Space') {
        e.preventDefault();
        const activeTicket = this.scratchEngine.getActiveTicket();
        if (activeTicket && !this.ticketRevealed) {
          this.revealActiveTicket();
        } else {
          this.buyTicket(this.scratchEngine.getSelectedTier());
        }
      }
    });
  }

  private render(): void {
    const chips = this.pokerEngine.getHumanChips();
    const selectedTierId = this.scratchEngine.getSelectedTier();
    const selectedTier = SCRATCH_TIER_MAP[selectedTierId];
    const activeTicket = this.scratchEngine.getActiveTicket();
    const isScratching = Boolean(activeTicket && !this.ticketRevealed);
    const pct = Math.round(this.scratchProgress * 100);
    const canAffordSelected = chips >= selectedTier.price;
    const isBroke = !isScratching && chips < SCRATCH_TIERS[0].price;

    this.root.innerHTML = `
      <header class="top-hud">
        <div class="top-hud-left">
          <button class="stand-up-btn" id="scratch-stand-btn" type="button" title="Volver al salón (Esc)">
            <span>←</span>
            <span class="pg-hide-mobile">Levantarse</span>
          </button>
          <div class="brand-pill compact">
            <span class="brand-crest">❄</span>
            <div class="brand-text">
              <span class="brand-title">GLACIAL SCRATCH</span>
              <span class="brand-sub">Rasca y Gana 3D · 3 iguales ganan</span>
            </div>
          </div>
        </div>

        <div class="hud-actions">
          <div class="wins-pill" title="Tu saldo de fichas">
            ${FISH_CHIP_SVG}
            <span>${chips.toLocaleString('es-ES')}</span>
          </div>
          ${renderUtilityGroup(`
            <button class="icon-btn" id="scratch-rules-btn" type="button" title="Tabla de premios" aria-label="Tabla de premios">?</button>
            <button class="icon-btn" id="scratch-mute-btn" type="button" title="Sonido" aria-label="Sonido">
              ${this.sound.isMuted() ? '🔇' : '🔊'}
            </button>
          `)}
        </div>
      </header>

      <div class="scratch-banner-wrap">
        <div class="scratch-banner tier-${this.bannerTier}">
          ${this.bannerText}
        </div>
      </div>

      <div class="scratch-bottom-dock">
        ${
          isScratching
            ? `
          <div class="scratch-active-bar">
            <div class="scratch-progress-group">
              <span class="scratch-progress-label">Escarcha rascada</span>
              <div class="scratch-progress-track">
                <div class="scratch-progress-fill" id="scratch-progress-fill" style="width: ${pct}%"></div>
              </div>
              <span class="scratch-progress-pct" id="scratch-progress-pct">${pct}%</span>
            </div>
            <button class="btn btn-gold scratch-reveal-btn" id="scratch-reveal-all-btn" type="button">
              ✨ Rascar todo <kbd>Espacio</kbd>
            </button>
          </div>
        `
            : `
          <div class="scratch-shop-panel">
            <div class="scratch-tier-row">
              ${SCRATCH_TIERS.map((tier) => {
                const isSelected = tier.id === selectedTierId;
                const affordable = chips >= tier.price;
                return `
                  <button
                    class="scratch-tier-card tier-${tier.id} ${isSelected ? 'is-selected' : ''} ${!affordable ? 'is-disabled' : ''}"
                    data-tier="${tier.id}"
                    type="button"
                  >
                    <span class="scratch-tier-head">
                      <span class="scratch-tier-name">${tier.id === 'copo' ? '❄️' : tier.id === 'iceberg' ? '💎' : '👑'} ${tier.shortName}</span>
                      <span class="scratch-tier-price">🐟 ${tier.price.toLocaleString('es-ES')}</span>
                    </span>
                    <span class="scratch-tier-sub">${tier.subtitle}</span>
                  </button>
                `;
              }).join('')}
            </div>

            <div class="scratch-buy-actions">
              ${
                isBroke
                  ? `<button class="btn btn-gold" id="scratch-rebuy-btn" type="button">Recargar ${STARTING_CHIPS.toLocaleString('es-ES')} fichas</button>`
                  : `<button class="btn btn-gold scratch-buy-btn" id="scratch-buy-btn" type="button" ${!canAffordSelected ? 'disabled' : ''}>
                      ${
                        activeTicket && this.ticketRevealed && activeTicket.tierId === selectedTierId
                          ? `🎫 Comprar otro ${selectedTier.shortName} (${selectedTier.price})`
                          : `🎫 Comprar ${selectedTier.name} (${selectedTier.price})`
                      }
                    </button>`
              }
            </div>
          </div>
        `
        }
      </div>

      ${this.showRules ? this.renderRulesModal() : ''}
    `;

    this.bindEvents();
    bindUtilityGroup(this.root);
  }

  private renderRulesModal(): string {
    return `
      <div class="rules-modal-backdrop" id="scratch-rules-backdrop">
        <div class="rules-modal scratch-rules-modal" role="dialog" aria-label="Tabla de premios Glacial Scratch">
          <div class="rules-header">
            <h2>❄ Glacial Scratch — Premios</h2>
            <button class="icon-btn" id="scratch-close-rules" type="button">✕</button>
          </div>
          <p class="rules-intro">
            Compra uno de los 3 boletos del kiosko y rasca la capa metálica arrastrando el ratón o el dedo.
            Si descubres <strong>3 símbolos iguales</strong> en la cuadrícula 3×3, ganas el premio al instante.
          </p>
          <table class="scratch-payout-table">
            <thead>
              <tr>
                <th>3× Símbolo</th>
                <th>Copo (10)</th>
                <th>Iceberg (50)</th>
                <th>Rey (200)</th>
              </tr>
            </thead>
            <tbody>
              ${SCRATCH_SYMBOLS.slice()
                .reverse()
                .map(
                  (sym) => `
                <tr>
                  <td>${sym.emoji} ${sym.name}</td>
                  <td>${SCRATCH_TIER_MAP.copo.payouts[sym.id].toLocaleString('es-ES')}</td>
                  <td>${SCRATCH_TIER_MAP.iceberg.payouts[sym.id].toLocaleString('es-ES')}</td>
                  <td class="is-jackpot-col">${SCRATCH_TIER_MAP.rey.payouts[sym.id].toLocaleString('es-ES')}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
          <p class="rules-note">
            Al rascar más del 65% de la escarcha (o pulsar <strong>Rascar todo</strong>), el boleto se revela automáticamente.
          </p>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.root.querySelector('#scratch-stand-btn')?.addEventListener('click', () => {
      this.callbacks.onStandUp();
    });

    this.root.querySelector('#scratch-mute-btn')?.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.toggleMute();
      this.callbacks.onSoundToggle();
    });

    this.root.querySelector('#scratch-rules-btn')?.addEventListener('click', () => {
      this.showRules = true;
      this.render();
    });

    this.root.querySelector('#scratch-close-rules')?.addEventListener('click', () => {
      this.showRules = false;
      this.render();
    });

    this.root.querySelector('#scratch-rules-backdrop')?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).id === 'scratch-rules-backdrop') {
        this.showRules = false;
        this.render();
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>('.scratch-tier-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tierId = btn.dataset.tier as ScratchTierId | undefined;
        if (!tierId) return;
        this.sound.unlock();
        this.scratchEngine.setSelectedTier(tierId);
        // If previous ticket was revealed, clear it so the preview updates cleanly
        if (this.ticketRevealed) {
          this.scratchEngine.clearActiveTicket();
          this.ticketRevealed = false;
          this.bannerText = `${SCRATCH_TIER_MAP[tierId].name} seleccionado — pulsa Comprar`;
          this.bannerTier = 'idle';
        }
        this.callbacks.onSelectTierPreview(tierId);
        this.render();
      });
    });

    this.root.querySelector('#scratch-buy-btn')?.addEventListener('click', () => {
      this.buyTicket(this.scratchEngine.getSelectedTier());
    });

    this.root.querySelector('#scratch-reveal-all-btn')?.addEventListener('click', () => {
      this.revealActiveTicket();
    });

    this.root.querySelector('#scratch-rebuy-btn')?.addEventListener('click', () => {
      this.pokerEngine.adjustHumanChips(STARTING_CHIPS);
      this.sound.playChipBet();
      this.bannerText = `¡Saldo recargado! +${STARTING_CHIPS.toLocaleString('es-ES')} fichas`;
      this.bannerTier = 'small';
      this.render();
    });
  }
}
