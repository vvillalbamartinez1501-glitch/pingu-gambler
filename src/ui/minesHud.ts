import { SoundEngine } from '../audio/soundEngine';
import {
  MINES_MAX_COUNT,
  MINES_MIN_BET,
  MINES_MIN_COUNT,
  MinesEngine,
  MinesEngineState,
} from '../mines/minesEngine';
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

export interface MinesHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onSyncBoard3D: (
    state: MinesEngineState,
    event?: 'start' | 'safe' | 'mine' | 'cashout' | 'reset',
    changedIndex?: number
  ) => void;
  getNpcSeats?: () => NpcSeatInfo[];
  onSetNpcOccupied?: (seatIndex: number, occupied: boolean) => boolean;
}

export class MinesHud {
  private readonly root: HTMLElement;
  private readonly minesEngine: MinesEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: MinesHudCallbacks;

  private active = false;
  private showRules = false;
  private showNpcModal = false;
  private bannerText = 'Elige apuesta y minas, inicia la ronda y haz clic en los bloques de hielo';
  private bannerTone: 'idle' | 'safe' | 'win' | 'lose' | 'warn' = 'idle';

  constructor(
    root: HTMLElement,
    minesEngine: MinesEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: MinesHudCallbacks
  ) {
    this.root = root;
    this.minesEngine = minesEngine;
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
      this.callbacks.onSyncBoard3D(this.minesEngine.getState());
      this.render();
    }
  }

  public refresh(): void {
    this.render();
  }

  public handleTileClick(tileIndex: number): void {
    if (!this.active || this.showRules || this.showNpcModal) return;
    if (!this.minesEngine.isRoundActive()) return;

    this.sound.unlock();
    this.sound.playMinesIceClick();

    const result = this.minesEngine.revealTile(tileIndex);
    if (!result) return;

    const state = this.minesEngine.getState();

    if (result.outcome === 'mine') {
      this.sound.playMinesExplosion();
      this.bannerText = `💣 ¡Mina detonada! Pierdes ${state.bet.toLocaleString('es-ES')} fichas`;
      this.bannerTone = 'lose';
      this.callbacks.onSyncBoard3D(state, 'mine', result.index);
      this.render();
      return;
    }

    // Safe gem!
    this.sound.playMinesSafeDing(result.revealedCount);

    if (result.autoCashOut) {
      this.pokerEngine.adjustHumanChips(result.payout);
      this.sound.playMinesCashOut();
      this.bannerText = `✨ ¡Tablero despejado ×${result.multiplier.toFixed(2)}! Cobras +${result.payout.toLocaleString('es-ES')}`;
      this.bannerTone = 'win';
      this.callbacks.onSyncBoard3D(state, 'cashout', result.index);
    } else {
      const nextStr = result.nextMultiplier ? ` · Siguiente ×${result.nextMultiplier.toFixed(2)}` : '';
      this.bannerText = `💎 Gema #${result.revealedCount} · ×${result.multiplier.toFixed(2)}${nextStr}`;
      this.bannerTone = 'safe';
      this.callbacks.onSyncBoard3D(state, 'safe', result.index);
    }
    this.render();
  }

  private handleStartRound(): void {
    if (!this.active || this.minesEngine.isRoundActive()) return;
    this.sound.unlock();

    const chips = this.pokerEngine.getHumanChips();
    const res = this.minesEngine.startRound(chips);
    if (!res) {
      this.bannerText = 'Saldo insuficiente — ajusta tu apuesta o recarga fichas';
      this.bannerTone = 'warn';
      this.render();
      return;
    }

    this.pokerEngine.adjustHumanChips(-res.cost);
    this.sound.playChipBet();
    const state = this.minesEngine.getState();
    this.bannerText = `Ronda activa (${state.minesCount} ${state.minesCount === 1 ? 'mina' : 'minas'}) — descubre una casilla en el tablero 3D`;
    this.bannerTone = 'idle';
    this.callbacks.onSyncBoard3D(state, 'start');
    this.render();
  }

  private handlePickRandom(): void {
    if (!this.active || !this.minesEngine.isRoundActive()) return;
    this.sound.unlock();
    this.sound.playMinesIceClick();

    const result = this.minesEngine.pickRandomTile();
    if (!result) return;
    const state = this.minesEngine.getState();

    if (result.outcome === 'mine') {
      this.sound.playMinesExplosion();
      this.bannerText = `💣 ¡Casilla aleatoria detonó una mina! Pierdes ${state.bet.toLocaleString('es-ES')}`;
      this.bannerTone = 'lose';
      this.callbacks.onSyncBoard3D(state, 'mine', result.index);
      this.render();
      return;
    }

    this.sound.playMinesSafeDing(result.revealedCount);
    if (result.autoCashOut) {
      this.pokerEngine.adjustHumanChips(result.payout);
      this.sound.playMinesCashOut();
      this.bannerText = `✨ ¡Tablero despejado ×${result.multiplier.toFixed(2)}! Cobras +${result.payout.toLocaleString('es-ES')}`;
      this.bannerTone = 'win';
      this.callbacks.onSyncBoard3D(state, 'cashout', result.index);
    } else {
      const nextStr = result.nextMultiplier ? ` · Siguiente ×${result.nextMultiplier.toFixed(2)}` : '';
      this.bannerText = `💎 Gema #${result.revealedCount} · ×${result.multiplier.toFixed(2)}${nextStr}`;
      this.bannerTone = 'safe';
      this.callbacks.onSyncBoard3D(state, 'safe', result.index);
    }
    this.render();
  }

  private handleCashOut(): void {
    if (!this.active || !this.minesEngine.canCashOut()) return;
    this.sound.unlock();

    const res = this.minesEngine.cashOut();
    if (!res) return;

    this.pokerEngine.adjustHumanChips(res.payout);
    this.sound.playMinesCashOut();
    this.bannerText = `💰 ¡Cash Out ×${res.multiplier.toFixed(2)}! Cobras ${res.payout.toLocaleString('es-ES')} fichas`;
    this.bannerTone = 'win';
    this.callbacks.onSyncBoard3D(this.minesEngine.getState(), 'cashout');
    this.render();
  }

  private tryStandUp(): void {
    if (this.minesEngine.isRoundActive()) {
      if (this.minesEngine.hasActiveReveals()) {
        this.bannerText = '⚠ Ronda activa con gemas descubiertas: haz Cash Out o termina la ronda antes de levantarte';
      } else {
        this.bannerText = '⚠ Tienes una apuesta en juego: descubre una casilla o resuelve la ronda antes de salir';
      }
      this.bannerTone = 'warn';
      this.render();
      return;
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
          this.tryStandUp();
        }
        return;
      }

      if (this.showRules || this.showNpcModal) return;

      if ((e.code === 'Space' || e.key === 'Enter') && !e.repeat) {
        e.preventDefault();
        if (this.minesEngine.isRoundActive()) {
          if (this.minesEngine.canCashOut()) {
            this.handleCashOut();
          }
        } else {
          this.handleStartRound();
        }
      } else if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
        if (this.minesEngine.isRoundActive()) {
          this.handlePickRandom();
        }
      }
    });
  }

  private renderRulesModal(): string {
    if (!this.showRules) return '';
    return `
      <div class="modal-backdrop" data-mn-action="close-rules">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Reglas de Glacial Mines">
          <div class="modal-header">
            <h2>Glacial Mines — Iceberg Lounge</h2>
            <button class="icon-btn" data-mn-action="close-rules" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <p>Elige tu apuesta y cuántas <strong>minas ocultas (1–24)</strong> esconder en el tablero de hielo <strong>5×5</strong>. Al iniciar la ronda, el tablero se genera de forma justa e inmutable.</p>
            <div class="hand-ladder">
              <div><strong>💎 Casilla segura:</strong> Revela una gema dorada 3D y aumenta el multiplicador acumulado.</div>
              <div><strong>💰 Cash Out:</strong> Disponible tras abrir al menos 1 gema. Cobra <code>apuesta × multiplicador</code> al instante.</div>
              <div><strong>💣 Mina oculta:</strong> Detona en 3D, pierdes la apuesta de la ronda y revela el resto del tablero.</div>
              <div><strong>🎲 Pick Random:</strong> Abre al azar una casilla restante del tablero.</div>
            </div>
            <p class="shortcuts-hint"><strong>Controles:</strong> Clic en casillas 3D · <code>R</code> Pick Random · <code>Espacio</code> Iniciar / Cash Out · <code>Esc</code> Levantarse</p>
          </div>
        </div>
      </div>
    `;
  }

  public render(): void {
    const chips = this.pokerEngine.getHumanChips();
    const state = this.minesEngine.getState();
    const isPlaying = state.phase === 'playing';
    const canCashOut = this.minesEngine.canCashOut();
    const isMuted = this.sound.isMuted();
    const history = this.minesEngine.getHistory();
    const needsRebuy = !isPlaying && chips < MINES_MIN_BET;

    const historyHtml =
      history.length > 0
        ? `<div class="mines-history">${history
            .slice(0, 6)
            .map((h) =>
              h.won
                ? `<span class="mines-hist-pill is-win">×${h.multiplier.toFixed(2)}</span>`
                : `<span class="mines-hist-pill is-lose">💣</span>`
            )
            .join('')}</div>`
        : '';

    const minePresets = [1, 3, 5, 10, 15, 24];

    const npcSeats = this.callbacks.getNpcSeats?.() ?? [];

    this.root.innerHTML = `
      <header class="top-hud">
        <div class="brand-pill">
          <span class="brand-crest">💎</span>
          <div class="brand-text">
            <span class="brand-title">GLACIAL MINES</span>
            <span class="brand-sub">5×5 Buscaminas 3D · Cash Out</span>
          </div>
        </div>

        <div class="hud-actions">
          <div class="wins-pill" title="Tu saldo global">
            ${FISH_CHIP_SVG}
            <span>${chips.toLocaleString('es-ES')}</span>
          </div>
          ${renderUtilityGroup(`
            ${renderNpcSeatsButton(npcSeats, this.showNpcModal)}
            <button class="icon-btn" data-mn-action="rules" title="Reglas" aria-label="Reglas">?</button>
            <button class="icon-btn" data-mn-action="mute" title="Sonido" aria-label="Sonido">${isMuted ? '🔇' : '🔊'}</button>
          `)}
          <button class="standup-btn" data-mn-action="standup" title="Volver al salón (Esc)">← <span class="pg-hide-mobile">Levantarse</span></button>
        </div>
      </header>

      <div class="mines-top-strip">
        <div class="mines-banner tone-${this.bannerTone}">${this.bannerText}</div>
        ${historyHtml}
      </div>

      <section class="mines-dock" aria-label="Controles de Glacial Mines">
        ${
          !isPlaying
            ? `
          <div class="mines-config-row">
            <div class="mines-group">
              <span class="mines-label">Apuesta</span>
              <div class="mines-bet-controls">
                <button class="btn-chip-sm" data-mn-action="bet-min">Min</button>
                <button class="btn-chip-sm" data-mn-action="bet-half">1/2</button>
                <span class="mines-bet-val">${state.bet.toLocaleString('es-ES')}</span>
                <button class="btn-chip-sm" data-mn-action="bet-double">2×</button>
                <button class="btn-chip-sm" data-mn-action="bet-max">Max</button>
              </div>
            </div>

            <div class="mines-group">
              <span class="mines-label">Minas: <strong>${state.minesCount}</strong> <small>(1–${MINES_MAX_COUNT})</small></span>
              <div class="mines-count-controls">
                <button class="btn-chip-sm" data-mn-action="mines-dec" ${state.minesCount <= MINES_MIN_COUNT ? 'disabled' : ''}>−</button>
                ${minePresets
                  .map(
                    (m) =>
                      `<button class="btn-chip-sm ${state.minesCount === m ? 'is-active' : ''}" data-mn-mines="${m}">${m}</button>`
                  )
                  .join('')}
                <button class="btn-chip-sm" data-mn-action="mines-inc" ${state.minesCount >= MINES_MAX_COUNT ? 'disabled' : ''}>+</button>
              </div>
            </div>

            <div class="mines-cta-group">
              ${
                needsRebuy
                  ? `<button class="btn-gold mines-primary-btn" data-mn-action="rebuy">Recargar ${STARTING_CHIPS.toLocaleString('es-ES')}</button>`
                  : `<button class="btn-gold mines-primary-btn" data-mn-action="start" ${chips < state.bet ? 'disabled' : ''}>
                      Iniciar ronda · ${state.bet.toLocaleString('es-ES')}
                    </button>`
              }
            </div>
          </div>
        `
            : `
          <div class="mines-playing-row">
            <div class="mines-live-stats">
              <div class="mines-stat">
                <span class="mines-label">Gemas</span>
                <span class="mines-stat-val">💎 ${state.revealedCount} / ${state.safeTotal}</span>
              </div>
              <div class="mines-stat">
                <span class="mines-label">Multiplicador</span>
                <span class="mines-stat-val is-gold">×${state.currentMultiplier.toFixed(2)}</span>
              </div>
              <div class="mines-stat">
                <span class="mines-label">Siguiente</span>
                <span class="mines-stat-val">${state.nextMultiplier ? `×${state.nextMultiplier.toFixed(2)}` : 'MAX'}</span>
              </div>
            </div>

            <div class="mines-play-actions">
              <button class="btn-secondary mines-random-btn" data-mn-action="random" title="Abrir casilla aleatoria (R)">
                🎲 Pick Random
              </button>
              <button class="btn-gold mines-cashout-btn" data-mn-action="cashout" ${canCashOut ? '' : 'disabled'}>
                💰 Cash Out ${canCashOut ? state.potentialPayout.toLocaleString('es-ES') : '—'}
              </button>
            </div>
          </div>
        `
        }
      </section>

      ${this.renderRulesModal()}
      ${renderNpcSeatsModal('Glacial Mines', npcSeats, this.showNpcModal)}
    `;

    this.bindEvents();
    bindUtilityGroup(this.root);
  }

  private bindEvents(): void {
    const chips = this.pokerEngine.getHumanChips();

    this.root.querySelectorAll<HTMLElement>('[data-mn-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const action = el.dataset.mnAction;
        if (action === 'close-rules' && e.target !== el && el.classList.contains('modal-backdrop')) {
          return;
        }
        switch (action) {
          case 'standup':
            this.tryStandUp();
            break;
          case 'mute':
            this.sound.toggleMute();
            this.callbacks.onSoundToggle();
            this.render();
            break;
          case 'rules':
            this.showRules = true;
            this.render();
            break;
          case 'close-rules':
            this.showRules = false;
            this.render();
            break;
          case 'bet-min':
            this.minesEngine.setMinBet();
            this.render();
            break;
          case 'bet-half':
            this.minesEngine.halveBet(chips);
            this.render();
            break;
          case 'bet-double':
            this.minesEngine.doubleBet(chips);
            this.render();
            break;
          case 'bet-max':
            this.minesEngine.setMaxBet(chips);
            this.render();
            break;
          case 'mines-dec':
            this.minesEngine.setMinesCount(this.minesEngine.getMinesCount() - 1);
            this.render();
            break;
          case 'mines-inc':
            this.minesEngine.setMinesCount(this.minesEngine.getMinesCount() + 1);
            this.render();
            break;
          case 'start':
            this.handleStartRound();
            break;
          case 'random':
            this.handlePickRandom();
            break;
          case 'cashout':
            this.handleCashOut();
            break;
          case 'rebuy':
            this.pokerEngine.rebuyHuman();
            this.sound.playChipBet();
            this.bannerText = `Saldo recargado a ${STARTING_CHIPS.toLocaleString('es-ES')} fichas`;
            this.bannerTone = 'safe';
            this.render();
            break;
        }
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-mn-mines]').forEach((el) => {
      el.addEventListener('click', () => {
        const count = Number(el.dataset.mnMines);
        if (!Number.isNaN(count)) {
          this.minesEngine.setMinesCount(count);
          this.render();
        }
      });
    });

    bindNpcSeatsEvents(this.root, {
      onToggleOpen: () => {
        this.showNpcModal = !this.showNpcModal;
        this.render();
      },
      onClose: () => {
        this.showNpcModal = false;
        this.render();
      },
      onSetSeat: (seatIndex, occupied) => {
        this.callbacks.onSetNpcOccupied?.(seatIndex, occupied);
        this.render();
      },
      onSetAll: (occupied) => {
        for (const s of this.callbacks.getNpcSeats?.() ?? []) {
          this.callbacks.onSetNpcOccupied?.(s.seatIndex, occupied);
        }
        this.render();
      },
    });
  }
}
