import { SoundEngine } from '../audio/soundEngine';
import {
  POLAR_TOWER_DIFFICULTIES,
  POLAR_TOWER_MIN_BET,
  PolarTowerDifficulty,
  PolarTowerEngine,
  PolarTowerEngineState,
} from '../polartower/polarTowerEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import { PolarTower3DEvent } from '../world3d/polarTower3D';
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

export interface PolarTowerHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onSyncTower3D: (state: PolarTowerEngineState, event?: PolarTower3DEvent) => void;
  getNpcSeats?: () => NpcSeatInfo[];
  onSetNpcOccupied?: (seatIndex: number, occupied: boolean) => boolean;
}

export class PolarTowerHud {
  private readonly root: HTMLElement;
  private readonly engine: PolarTowerEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: PolarTowerHudCallbacks;

  private active = false;
  private showRules = false;
  private showNpcModal = false;
  private bannerText =
    'Elige apuesta y dificultad, pulsa «Iniciar ascenso» y haz clic en una de las 4 losas iluminadas';
  private bannerTone: 'idle' | 'safe' | 'win' | 'lose' | 'warn' = 'idle';

  constructor(
    root: HTMLElement,
    engine: PolarTowerEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: PolarTowerHudCallbacks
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
      this.callbacks.onSyncTower3D(this.engine.getState());
      this.render();
    }
  }

  public refresh(): void {
    this.render();
  }

  public handleTileClick(floor: number, col: number): void {
    if (!this.active || this.showRules || this.showNpcModal) return;
    if (!this.engine.isRoundActive()) return;

    const currentState = this.engine.getState();
    if (floor !== currentState.currentFloor) {
      this.bannerText = `Elige una de las 4 losas iluminadas del Piso ${currentState.currentFloor + 1}`;
      this.bannerTone = 'warn';
      this.render();
      return;
    }

    this.sound.unlock();
    this.sound.playTowerIceStep();

    const result = this.engine.selectTile(floor, col);
    if (!result) return;

    const nextState = this.engine.getState();

    if (result.outcome === 'trap') {
      this.sound.playTowerBearRoar();
      this.bannerText = `🐻‍❄️ ¡Zarpazo del Oso Polar en el Piso ${floor + 1}! Pierdes ${nextState.bet.toLocaleString('es-ES')} fichas`;
      this.bannerTone = 'lose';
      this.callbacks.onSyncTower3D(nextState, 'trap');
      this.render();
      return;
    }

    this.sound.playTowerFloorDing(result.climbedFloors, nextState.floors);

    if (result.reachedSummit) {
      this.pokerEngine.adjustHumanChips(result.payout);
      this.sound.playTowerCashOut(result.multiplier, true);
      this.bannerText = `👑 ¡CIMA CONQUISTADA ×${result.multiplier.toFixed(2)}! Premio máximo +${result.payout.toLocaleString('es-ES')}`;
      this.bannerTone = 'win';
      this.callbacks.onSyncTower3D(nextState, 'summit');
    } else {
      const nextStr = result.nextMultiplier
        ? ` · Piso ${result.climbedFloors + 1}: ×${result.nextMultiplier.toFixed(2)}`
        : '';
      this.bannerText = `❄ ¡Piso ${result.climbedFloors} superado! ×${result.multiplier.toFixed(2)}${nextStr}`;
      this.bannerTone = 'safe';
      this.callbacks.onSyncTower3D(nextState, 'safe');
    }

    this.render();
  }

  private handleStartRound(): void {
    if (!this.active || this.engine.isRoundActive()) return;
    this.sound.unlock();

    const chips = this.pokerEngine.getHumanChips();
    const res = this.engine.startRound(chips);
    if (!res) {
      this.bannerText = 'Saldo insuficiente — ajusta tu apuesta o recarga fichas';
      this.bannerTone = 'warn';
      this.render();
      return;
    }

    this.pokerEngine.adjustHumanChips(-res.cost);
    this.sound.playChipBet();
    const state = this.engine.getState();
    const diffCfg = POLAR_TOWER_DIFFICULTIES[state.difficulty];
    this.bannerText = `Ascenso iniciado (${diffCfg.label} · ${diffCfg.shortLabel}) — elige una losa del Piso 1`;
    this.bannerTone = 'idle';
    this.callbacks.onSyncTower3D(state, 'start');
    this.render();
  }

  private handleCashOut(): void {
    if (!this.active || !this.engine.canCashOut()) return;
    this.sound.unlock();

    const res = this.engine.cashOut();
    if (!res) return;

    this.pokerEngine.adjustHumanChips(res.payout);
    this.sound.playTowerCashOut(res.multiplier, false);
    this.bannerText = `💰 ¡Cash Out en Piso ${res.climbedFloors} (×${res.multiplier.toFixed(2)})! Cobras ${res.payout.toLocaleString('es-ES')} fichas`;
    this.bannerTone = 'win';
    this.callbacks.onSyncTower3D(this.engine.getState(), 'cashout');
    this.render();
  }

  private tryStandUp(): void {
    if (this.engine.isRoundActive()) {
      if (this.engine.hasAccumulatedWinnings()) {
        this.bannerText =
          '⚠ Tienes ganancias acumuladas en la torre: pulsa Cash Out o termina el ascenso antes de levantarte';
      } else {
        this.bannerText =
          '⚠ Tienes un ascenso activo: elige una losa o resuelve la ronda antes de salir';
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
        if (this.engine.isRoundActive()) {
          if (this.engine.canCashOut()) {
            this.handleCashOut();
          }
        } else {
          this.handleStartRound();
        }
      } else if (this.engine.isRoundActive() && !e.repeat) {
        const num = Number(e.key);
        if (num >= 1 && num <= 4) {
          const st = this.engine.getState();
          this.handleTileClick(st.currentFloor, num - 1);
        }
      }
    });
  }

  private renderRulesModal(): string {
    if (!this.showRules) return '';
    return `
      <div class="modal-backdrop" data-pt-action="close-rules">
        <div class="modal-card" role="dialog" aria-modal="true" aria-label="Reglas de La Torre del Oso Polar">
          <div class="modal-header">
            <h2>La Torre del Oso Polar — Iceberg Lounge</h2>
            <button class="icon-btn" data-pt-action="close-rules" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <p>Escala los <strong>9 pisos de hielo</strong> de la torre. Cada piso tiene <strong>4 casillas</strong>; elige una losa segura para subir y multiplicar tu premio.</p>
            <div class="hand-ladder">
              <div><strong>❄ Tranquilo:</strong> 3 losas seguras y 1 trampa por piso (multiplicadores suaves).</div>
              <div><strong>⚖ Normal:</strong> 2 losas seguras y 2 trampas por piso (riesgo y premio equilibrados).</div>
              <div><strong>🔥 Extremo:</strong> 1 losa segura y 3 trampas por piso (multiplicadores enormes).</div>
              <div><strong>💰 Cash Out:</strong> Disponible tras superar al menos el Piso 1. Cobra <code>apuesta × multiplicador</code> cuando quieras.</div>
              <div><strong>🐻‍❄️ Oso Polar:</strong> Si pisas una trampa, la losa se agrieta, pierdes la apuesta y lo acumulado, y se revela toda la torre.</div>
            </div>
            <p class="shortcuts-hint"><strong>Controles:</strong> Clic en losas 3D o teclas <code>1–4</code> · <code>Espacio</code> Iniciar / Cash Out · <code>Esc</code> Levantarse</p>
          </div>
        </div>
      </div>
    `;
  }

  public render(): void {
    const chips = this.pokerEngine.getHumanChips();
    const state = this.engine.getState();
    const isPlaying = state.phase === 'playing';
    const canCashOut = this.engine.canCashOut();
    const isMuted = this.sound.isMuted();
    const history = this.engine.getHistory();
    const needsRebuy = !isPlaying && chips < POLAR_TOWER_MIN_BET;
    const npcSeats = this.callbacks.getNpcSeats?.() ?? [];

    const historyHtml =
      history.length > 0
        ? `<div class="mines-history">${history
            .slice(0, 6)
            .map((h) =>
              h.outcome === 'lost'
                ? `<span class="mines-hist-pill is-lose">🐻‍❄️ P${h.climbedFloors + 1}</span>`
                : `<span class="mines-hist-pill is-win">${h.outcome === 'summit' ? '👑 ' : ''}×${h.multiplier.toFixed(2)}</span>`
            )
            .join('')}</div>`
        : '';

    const diffOrder: PolarTowerDifficulty[] = ['calm', 'normal', 'extreme'];

    this.root.innerHTML = `
      <header class="top-hud">
        <div class="brand-pill">
          <span class="brand-crest">🐻‍❄️</span>
          <div class="brand-text">
            <span class="brand-title">TORRE DEL OSO POLAR</span>
            <span class="brand-sub">9 Pisos · 4 Casillas · Cash Out</span>
          </div>
        </div>

        <div class="hud-actions">
          <div class="wins-pill" title="Tu saldo actual">
            ${FISH_CHIP_SVG}
            <span>${chips.toLocaleString('es-ES')}</span>
          </div>
          ${renderUtilityGroup(`
            ${renderNpcSeatsButton(npcSeats, this.showNpcModal)}
            <button class="icon-btn" data-pt-action="rules" title="Reglas" aria-label="Reglas">?</button>
            <button class="icon-btn" data-pt-action="mute" title="Sonido" aria-label="Sonido">${isMuted ? '🔇' : '🔊'}</button>
          `)}
          <button class="standup-btn" data-pt-action="standup" title="Volver al salón (Esc)">← <span class="pg-hide-mobile">Levantarse</span></button>
        </div>
      </header>

      <div class="mines-top-strip">
        <div class="mines-banner tone-${this.bannerTone}">${this.bannerText}</div>
        ${historyHtml}
      </div>

      <section class="mines-dock pt-dock" aria-label="Controles de La Torre del Oso Polar">
        ${
          !isPlaying
            ? `
          <div class="mines-config-row">
            <div class="mines-group">
              <span class="mines-label">Apuesta</span>
              <div class="mines-bet-controls">
                <button class="btn-chip-sm" data-pt-action="bet-min">Min</button>
                <button class="btn-chip-sm" data-pt-action="bet-half">1/2</button>
                <span class="mines-bet-val">${state.bet.toLocaleString('es-ES')}</span>
                <button class="btn-chip-sm" data-pt-action="bet-double">2×</button>
                <button class="btn-chip-sm" data-pt-action="bet-max">Max</button>
              </div>
            </div>

            <div class="mines-group">
              <span class="mines-label">Dificultad <small>(4 casillas/piso)</small></span>
              <div class="pt-diff-controls">
                ${diffOrder
                  .map((d) => {
                    const cfg = POLAR_TOWER_DIFFICULTIES[d];
                    return `<button class="btn-chip-sm pt-diff-btn ${state.difficulty === d ? 'is-active' : ''}" data-pt-diff="${d}" title="${cfg.description}">
                      <span>${cfg.label}</span>
                      <small>${cfg.safePerFloor}/${state.columns}</small>
                    </button>`;
                  })
                  .join('')}
              </div>
            </div>

            <div class="mines-cta-group">
              ${
                needsRebuy
                  ? `<button class="btn-gold mines-primary-btn" data-pt-action="rebuy">Recargar ${STARTING_CHIPS.toLocaleString('es-ES')}</button>`
                  : `<button class="btn-gold mines-primary-btn" data-pt-action="start" ${chips < state.bet ? 'disabled' : ''}>
                      🏔 Iniciar ascenso · ${state.bet.toLocaleString('es-ES')}
                    </button>`
              }
            </div>
          </div>
        `
            : `
          <div class="mines-playing-row">
            <div class="mines-live-stats">
              <div class="mines-stat">
                <span class="mines-label">Piso</span>
                <span class="mines-stat-val">🏔 ${state.currentFloor} / ${state.floors}</span>
              </div>
              <div class="mines-stat">
                <span class="mines-label">Multiplicador</span>
                <span class="mines-stat-val is-gold">×${state.currentMultiplier.toFixed(2)}</span>
              </div>
              <div class="mines-stat">
                <span class="mines-label">Siguiente</span>
                <span class="mines-stat-val">${state.nextMultiplier ? `×${state.nextMultiplier.toFixed(2)}` : 'CIMA'}</span>
              </div>
            </div>

            <div class="pt-quick-cols" aria-label="Elegir casilla del piso actual">
              ${[0, 1, 2, 3]
                .map(
                  (col) =>
                    `<button class="btn-chip-sm pt-col-btn" data-pt-col="${col}" title="Elegir losa ${col + 1} del Piso ${state.currentFloor + 1}">Losa ${col + 1}</button>`
                )
                .join('')}
            </div>

            <div class="mines-play-actions">
              <button class="btn-gold mines-cashout-btn" data-pt-action="cashout" ${canCashOut ? '' : 'disabled'}>
                💰 Cash Out ${canCashOut ? state.potentialPayout.toLocaleString('es-ES') : '—'}
              </button>
            </div>
          </div>
        `
        }
      </section>

      ${this.renderRulesModal()}
      ${renderNpcSeatsModal('Torre del Oso Polar', npcSeats, this.showNpcModal)}
    `;

    this.bindEvents();
    bindUtilityGroup(this.root);
  }

  private bindEvents(): void {
    const chips = this.pokerEngine.getHumanChips();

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
        const changed = this.callbacks.onSetNpcOccupied?.(seatIndex, occupied) ?? false;
        if (changed) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
      onSetAll: (occupied) => {
        const seats = this.callbacks.getNpcSeats?.() ?? [];
        let anyChanged = false;
        for (const s of seats) {
          if (this.callbacks.onSetNpcOccupied?.(s.seatIndex, occupied)) {
            anyChanged = true;
          }
        }
        if (anyChanged) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
          this.render();
        }
      },
    });

    this.root.querySelectorAll<HTMLElement>('[data-pt-action]').forEach((el) => {
      el.addEventListener('click', (ev) => {
        const action = el.dataset.ptAction;
        if (action === 'close-rules') {
          if (ev.target === el || el.tagName === 'BUTTON') {
            this.showRules = false;
            this.render();
          }
          return;
        }
        ev.stopPropagation();

        if (action === 'rules') {
          this.showRules = true;
          this.render();
        } else if (action === 'mute') {
          this.sound.toggleMute();
          this.callbacks.onSoundToggle();
        } else if (action === 'standup') {
          this.tryStandUp();
        } else if (action === 'bet-min') {
          this.engine.setMinBet();
          this.sound.playChipBet();
          this.render();
        } else if (action === 'bet-half') {
          this.engine.halveBet(chips);
          this.sound.playChipBet();
          this.render();
        } else if (action === 'bet-double') {
          this.engine.doubleBet(chips);
          this.sound.playChipBet();
          this.render();
        } else if (action === 'bet-max') {
          this.engine.setMaxBet(chips);
          this.sound.playChipBet();
          this.render();
        } else if (action === 'rebuy') {
          this.pokerEngine.adjustHumanChips(STARTING_CHIPS);
          this.sound.playWin();
          this.render();
        } else if (action === 'start') {
          this.handleStartRound();
        } else if (action === 'cashout') {
          this.handleCashOut();
        }
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pt-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const diff = btn.dataset.ptDiff as PolarTowerDifficulty | undefined;
        if (!diff) return;
        this.engine.setDifficulty(diff);
        this.sound.playChipBet();
        this.callbacks.onSyncTower3D(this.engine.getState());
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pt-col]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const col = Number(btn.dataset.ptCol);
        if (!Number.isFinite(col)) return;
        const st = this.engine.getState();
        this.handleTileClick(st.currentFloor, col);
      });
    });
  }
}
