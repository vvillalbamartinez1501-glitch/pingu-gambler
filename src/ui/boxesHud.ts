import { SoundEngine } from '../audio/soundEngine';
import {
  BOX_COUNT_OPTIONS,
  BOXES_MAX_BET,
  BOXES_MIN_BET,
  BoxCountOption,
  BoxPrizeType,
  BoxTrapType,
  BoxesEngine,
  BoxesState,
  getTrapLimits,
} from '../boxes/boxesEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { Boxes3DSyncEvent } from '../world3d/boxesTable3D';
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

const PRIZE_LABELS: Record<BoxPrizeType, string> = {
  gold_fish: '🐟 Pez Dorado',
  ice_gem: '💎 Gema Glacial',
  multiplier_star: '⭐ Estrella Multiplicadora',
};

const TRAP_LABELS: Record<BoxTrapType, string> = {
  boot: '🥾 Bota Congelada',
  urchin: '🟣 Erizo de Mar',
  frost_bomb: '💣 Bomba de Escarcha',
};

export interface BoxesHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onSync3D: (state: BoxesState, event?: Boxes3DSyncEvent) => void;
  getNpcSeats?: () => NpcSeatInfo[];
  onSetNpcOccupied?: (seatIndex: number, occupied: boolean) => boolean;
}

export class BoxesHud {
  private readonly root: HTMLElement;
  private readonly engine: BoxesEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: BoxesHudCallbacks;

  private active = false;
  private showRules = false;
  private showNpcModal = false;
  private bannerText = 'Configura tu lote de cajas, ajusta tu apuesta y pulsa Abrir ronda';
  private bannerTier: 'idle' | 'small' | 'big' | 'jackpot' | 'danger' = 'idle';

  constructor(
    root: HTMLElement,
    engine: BoxesEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: BoxesHudCallbacks
  ) {
    this.root = root;
    this.engine = engine;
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

  private tryStandUp(): void {
    if (this.engine.isRoundActive()) {
      const st = this.engine.getState();
      this.bannerText = st.canCashOut
        ? 'Ronda activa con bote acumulado: cobra (C) o resuelve la ronda antes de levantarte'
        : 'Ronda activa: abre una caja o termina la ronda antes de levantarte';
      this.bannerTier = 'danger';
      this.sound.playFold();
      this.render();
      return;
    }
    this.callbacks.onStandUp();
  }

  public handleBoxClick(boxIndex: number): void {
    if (!this.active || this.showRules || this.showNpcModal) return;
    if (!this.engine.isRoundActive()) return;
    this.sound.unlock();

    const res = this.engine.openBox(boxIndex);
    if (!res) return;
    this.applyOpenResult(res);
  }

  private handleRandomBox(): void {
    if (!this.active || !this.engine.isRoundActive()) return;
    this.sound.unlock();
    const res = this.engine.openRandomBox();
    if (!res) return;
    this.applyOpenResult(res);
  }

  private applyOpenResult(res: NonNullable<ReturnType<BoxesEngine['openBox']>>): void {
    const st = this.engine.getState();

    if (res.outcome === 'trap') {
      const label = TRAP_LABELS[res.box.trapType ?? 'frost_bomb'];
      this.bannerText = `¡TRAMPA! ${label} — Fin de ronda, bote perdido`;
      this.bannerTier = 'danger';
      this.callbacks.onSync3D(st, {
        type: 'open_trap',
        boxIndex: res.box.index,
      });
      this.render();
      return;
    }

    const prizeLabel = PRIZE_LABELS[res.box.prizeType ?? 'gold_fish'];
    if (res.outcome === 'cleared') {
      this.pokerEngine.adjustHumanChips(res.payout);
      this.bannerText = `¡LOTE PERFECTO! ${prizeLabel} · ×${res.currentMultiplier.toFixed(2)} (+${res.payout.toLocaleString('es-ES')} 🐟)`;
      this.bannerTier = 'jackpot';
      this.callbacks.onSync3D(st, {
        type: 'open_cleared',
        boxIndex: res.box.index,
        openedCount: res.openedSafeCount,
        multiplier: res.currentMultiplier,
      });
      this.render();
      return;
    }

    this.bannerText = `${prizeLabel} · Bote: ${res.currentPot.toLocaleString('es-ES')} 🐟 (×${res.currentMultiplier.toFixed(2)}) — ¿Cobrar o abrir otra?`;
    this.bannerTier = res.currentMultiplier >= 2.5 ? 'big' : 'small';
    this.callbacks.onSync3D(st, {
      type: 'open_prize',
      boxIndex: res.box.index,
      openedCount: res.openedSafeCount,
      multiplier: res.currentMultiplier,
    });
    this.render();
  }

  private handleStartRound(): void {
    if (!this.active || this.engine.isRoundActive()) return;
    this.sound.unlock();

    const chips = this.pokerEngine.getHumanChips();
    const started = this.engine.startRound(chips);
    if (!started) {
      this.bannerText = 'Saldo insuficiente — reduce tu apuesta o recarga peces dorados';
      this.bannerTier = 'danger';
      this.render();
      return;
    }

    this.pokerEngine.adjustHumanChips(-started.cost);
    this.sound.playChipBet();
    const st = this.engine.getState();
    this.bannerText = `¡Cajas selladas! Haz clic en una caja 3D o pulsa Abrir al azar (${st.trapCount} trampas ocultas)`;
    this.bannerTier = 'idle';
    this.callbacks.onSync3D(st, { type: 'start' });
    this.render();
  }

  private handleCashOut(): void {
    if (!this.active) return;
    this.sound.unlock();
    const res = this.engine.cashOut();
    if (!res) return;

    this.pokerEngine.adjustHumanChips(res.payout);
    const st = this.engine.getState();
    this.bannerText = `¡COBRO ASEGURADO! +${res.payout.toLocaleString('es-ES')} 🐟 (×${res.multiplier.toFixed(2)})`;
    this.bannerTier = res.multiplier >= 3.0 ? 'jackpot' : 'big';
    this.callbacks.onSync3D(st, {
      type: 'cashout',
      multiplier: res.multiplier,
    });
    this.render();
  }

  private bindShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (this.showRules) {
          this.showRules = false;
          this.render();
        } else if (this.showNpcModal) {
          this.showNpcModal = false;
          this.render();
        } else {
          this.tryStandUp();
        }
        return;
      }
      if (this.showRules || this.showNpcModal) return;
      if (e.code === 'KeyC' && this.engine.getState().canCashOut) {
        e.preventDefault();
        this.handleCashOut();
      } else if (e.code === 'KeyR' && this.engine.isRoundActive()) {
        e.preventDefault();
        this.handleRandomBox();
      } else if (e.code === 'Space' && !this.engine.isRoundActive()) {
        e.preventDefault();
        this.handleStartRound();
      }
    });
  }

  private render(): void {
    const st = this.engine.getState();
    const chips = this.pokerEngine.getHumanChips();
    const limits = getTrapLimits(st.boxCount);
    const canRebuy = !st.canCashOut && !this.engine.isRoundActive() && chips < BOXES_MIN_BET;
    const npcSeats = this.callbacks.getNpcSeats?.() ?? [];

    const historyHtml = st.history
      .slice(0, 5)
      .map((h) => {
        const cls =
          h.outcome === 'bust'
            ? 'is-bust'
            : h.outcome === 'cleared'
            ? 'is-jackpot'
            : 'is-win';
        const txt =
          h.outcome === 'bust'
            ? '💥 Bust'
            : `×${h.multiplier.toFixed(2)}`;
        return `<span class="boxes-hist-chip ${cls}">${txt}</span>`;
      })
      .join('');

    this.root.innerHTML = `
      <header class="top-hud">
        <div class="brand-pill">
          <span class="brand-crest">🎁</span>
          <div class="brand-text">
            <span class="brand-title">GLACIAL BOXES · 3D</span>
            <span class="brand-sub">${st.boxCount} cajas · ${st.trapCount} trampas · ${st.safeTotal} premios</span>
          </div>
        </div>

        <div class="hud-actions">
          <div class="wins-pill" title="Saldo compartido">
            ${FISH_CHIP_SVG}
            <span>${chips.toLocaleString('es-ES')}</span>
          </div>
          ${
            canRebuy
              ? `<button class="btn btn-gold btn-sm" id="boxes-rebuy-btn" type="button">+${STARTING_CHIPS.toLocaleString('es-ES')} 🐟</button>`
              : ''
          }
          ${renderUtilityGroup(`
            ${npcSeats.length > 0 ? renderNpcSeatsButton(npcSeats, this.showNpcModal) : ''}
            <button class="icon-btn" id="boxes-rules-btn" type="button" title="Reglas de Glacial Boxes">?</button>
            <button class="icon-btn" id="boxes-mute-btn" type="button" title="Sonido">${this.sound.isMuted() ? '🔇' : '🔊'}</button>
          `)}
          <button class="stand-up-btn" id="boxes-standup-btn" type="button" title="Volver al salón (Esc)">
            <span>← <span class="pg-hide-mobile">Levantarse</span></span>
            <kbd>Esc</kbd>
          </button>
        </div>
      </header>

      <div class="boxes-banner is-${this.bannerTier}">
        <span>${this.bannerText}</span>
        ${historyHtml ? `<div class="boxes-hist-row">${historyHtml}</div>` : ''}
      </div>

      <div class="boxes-dock">
        ${
          st.phase === 'playing'
            ? `
          <div class="boxes-live-stats">
            <div class="boxes-stat">
              <span class="boxes-stat-label">PREMIOS</span>
              <span class="boxes-stat-val">${st.openedSafeCount} / ${st.safeTotal}</span>
            </div>
            <div class="boxes-stat">
              <span class="boxes-stat-label">MULTIPLICADOR</span>
              <span class="boxes-stat-val is-gold">×${st.currentMultiplier.toFixed(2)}</span>
            </div>
            <div class="boxes-stat">
              <span class="boxes-stat-label">SIGUIENTE</span>
              <span class="boxes-stat-val is-cyan">${st.nextMultiplier ? `×${st.nextMultiplier.toFixed(2)}` : 'MAX'}</span>
            </div>
            <div class="boxes-stat">
              <span class="boxes-stat-label">BOTE ACUMULADO</span>
              <span class="boxes-stat-val is-green">${st.currentPot.toLocaleString('es-ES')} 🐟</span>
            </div>
          </div>

          <div class="boxes-live-actions">
            <button class="btn btn-secondary" id="boxes-random-btn" type="button">
              🎲 Abrir al azar <kbd>R</kbd>
            </button>
            <button class="btn btn-gold boxes-cashout-btn" id="boxes-cashout-btn" type="button" ${
              st.canCashOut ? '' : 'disabled'
            }>
              💰 Cobrar ${st.canCashOut ? `${st.currentPot.toLocaleString('es-ES')} 🐟` : '(abre 1 caja)'} <kbd>C</kbd>
            </button>
          </div>
        `
            : `
          <div class="boxes-setup-row">
            <div class="boxes-control-group">
              <span class="boxes-group-label">APUESTA (${BOXES_MIN_BET}–${BOXES_MAX_BET})</span>
              <div class="boxes-bet-row">
                <button class="btn btn-xs" id="boxes-bet-min" type="button">Min</button>
                <button class="btn btn-xs" id="boxes-bet-half" type="button">1/2</button>
                <span class="boxes-bet-value">${st.bet.toLocaleString('es-ES')} 🐟</span>
                <button class="btn btn-xs" id="boxes-bet-double" type="button">2x</button>
                <button class="btn btn-xs" id="boxes-bet-max" type="button">Max</button>
              </div>
            </div>

            <div class="boxes-control-group">
              <span class="boxes-group-label">CAJAS</span>
              <div class="boxes-pill-row">
                ${BOX_COUNT_OPTIONS.map(
                  (cnt) => `
                  <button
                    class="boxes-pill-btn ${st.boxCount === cnt ? 'is-active' : ''}"
                    data-box-count="${cnt}"
                    type="button"
                  >${cnt}</button>
                `
                ).join('')}
              </div>
            </div>

            <div class="boxes-control-group">
              <span class="boxes-group-label">TRAMPAS (${limits.min}–${limits.max})</span>
              <div class="boxes-trap-row">
                <button class="btn btn-xs" id="boxes-trap-dec" type="button" ${
                  st.trapCount <= limits.min ? 'disabled' : ''
                }>−</button>
                <span class="boxes-trap-val">💣 ${st.trapCount}</span>
                <button class="btn btn-xs" id="boxes-trap-inc" type="button" ${
                  st.trapCount >= limits.max ? 'disabled' : ''
                }>+</button>
              </div>
            </div>

            <button class="btn btn-gold boxes-start-btn" id="boxes-start-btn" type="button" ${
              chips < st.bet ? 'disabled' : ''
            }>
              🎁 Abrir ronda
            </button>
          </div>
        `
        }
      </div>

      ${
        this.showRules
          ? `
        <div class="rules-modal-backdrop" id="boxes-rules-backdrop">
          <div class="rules-modal">
            <div class="rules-modal-header">
              <h3>🎁 Reglas de Glacial Boxes</h3>
              <button class="icon-btn" id="boxes-rules-close" type="button">✕</button>
            </div>
            <div class="rules-modal-body">
              <p><strong>Objetivo:</strong> Elige entre 6, 9 o 12 cajas árticas y configura cuántas esconden trampas. Al pulsar <em>Abrir ronda</em>, todas las cajas se sellan al azar sin cambios reactivos.</p>
              <ul>
                <li><strong>Cajas premiadas:</strong> Revelan un Pez Dorado, Gema Glacial o Estrella Multiplicadora que hace crecer el bote acumulado.</li>
                <li><strong>Cajas trampa:</strong> Revelan una Bota Congelada, Erizo de Mar o Bomba de Escarcha; terminan la ronda al instante, pierdes el bote y se muestran en semitransparencia el resto de cajas.</li>
                <li><strong>Cobrar (Cash Out):</strong> Disponible tras abrir al menos 1 caja premiada. Asegura tus ganancias al instante.</li>
                <li><strong>Controles:</strong> Haz clic en cualquier caja 3D, pulsa <kbd>R</kbd> para abrir al azar, <kbd>C</kbd> para cobrar y <kbd>Esc</kbd> para levantarte.</li>
              </ul>
            </div>
          </div>
        </div>
      `
          : ''
      }

      ${npcSeats.length > 0 ? renderNpcSeatsModal('Glacial Boxes', npcSeats, this.showNpcModal) : ''}
    `;

    this.bindDomEvents();
    bindUtilityGroup(this.root);
  }

  private bindDomEvents(): void {
    const chips = this.pokerEngine.getHumanChips();

    this.root.querySelector('#boxes-standup-btn')?.addEventListener('click', () => this.tryStandUp());
    this.root.querySelector('#boxes-mute-btn')?.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.toggleMute();
      this.callbacks.onSoundToggle();
    });
    this.root.querySelector('#boxes-rules-btn')?.addEventListener('click', () => {
      this.showRules = !this.showRules;
      this.showNpcModal = false;
      this.render();
    });
    this.root.querySelector('#boxes-rules-close')?.addEventListener('click', () => {
      this.showRules = false;
      this.render();
    });
    this.root.querySelector('#boxes-rules-backdrop')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) {
        this.showRules = false;
        this.render();
      }
    });

    this.root.querySelector('#boxes-rebuy-btn')?.addEventListener('click', () => {
      this.pokerEngine.adjustHumanChips(STARTING_CHIPS);
      this.sound.playChipBet();
      this.bannerText = `¡Recargados +${STARTING_CHIPS.toLocaleString('es-ES')} peces dorados!`;
      this.bannerTier = 'small';
      this.render();
    });

    // Setup controls
    this.root.querySelector('#boxes-bet-min')?.addEventListener('click', () => {
      this.engine.setBetMin();
      this.sound.playCheck();
      this.render();
    });
    this.root.querySelector('#boxes-bet-half')?.addEventListener('click', () => {
      this.engine.adjustBetHalf(chips);
      this.sound.playCheck();
      this.render();
    });
    this.root.querySelector('#boxes-bet-double')?.addEventListener('click', () => {
      this.engine.adjustBetDouble(chips);
      this.sound.playCheck();
      this.render();
    });
    this.root.querySelector('#boxes-bet-max')?.addEventListener('click', () => {
      this.engine.setBetMax(chips);
      this.sound.playCheck();
      this.render();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-box-count]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const count = Number(btn.dataset.boxCount) as BoxCountOption;
        if (this.engine.setBoxCount(count)) {
          this.sound.playCheck();
          this.callbacks.onSync3D(this.engine.getState(), { type: 'config' });
          this.render();
        }
      });
    });

    this.root.querySelector('#boxes-trap-dec')?.addEventListener('click', () => {
      const st = this.engine.getState();
      if (this.engine.setTrapCount(st.trapCount - 1)) {
        this.sound.playCheck();
        this.callbacks.onSync3D(this.engine.getState(), { type: 'config' });
        this.render();
      }
    });

    this.root.querySelector('#boxes-trap-inc')?.addEventListener('click', () => {
      const st = this.engine.getState();
      if (this.engine.setTrapCount(st.trapCount + 1)) {
        this.sound.playCheck();
        this.callbacks.onSync3D(this.engine.getState(), { type: 'config' });
        this.render();
      }
    });

    this.root.querySelector('#boxes-start-btn')?.addEventListener('click', () => {
      this.handleStartRound();
    });

    // Live round controls
    this.root.querySelector('#boxes-random-btn')?.addEventListener('click', () => {
      this.handleRandomBox();
    });
    this.root.querySelector('#boxes-cashout-btn')?.addEventListener('click', () => {
      this.handleCashOut();
    });

    // NPC seat modal events
    bindNpcSeatsEvents(this.root, {
      onToggleOpen: () => {
        this.showNpcModal = !this.showNpcModal;
        this.showRules = false;
        this.render();
      },
      onClose: () => {
        this.showNpcModal = false;
        this.render();
      },
      onSetSeat: (seatIndex, occupied) => {
        if (this.callbacks.onSetNpcOccupied?.(seatIndex, occupied)) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
      onSetAll: (occupied) => {
        const seats = this.callbacks.getNpcSeats?.() ?? [];
        for (const s of seats) {
          if (s.occupied !== occupied) {
            this.callbacks.onSetNpcOccupied?.(s.seatIndex, occupied);
          }
        }
        this.render();
      },
    });
  }
}
