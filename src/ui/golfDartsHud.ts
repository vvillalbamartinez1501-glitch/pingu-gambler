import { SoundEngine } from '../audio/soundEngine';
import { PokerEngine, STARTING_CHIPS } from '../poker/engine';
import {
  PRECISION_RINGS,
  PrecisionMode,
  PrecisionTargetEngine,
  ShotResult,
  ShotsPerRound,
  formatDistanceCm,
} from '../precision/precisionTargetEngine';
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

export interface GolfDartsHudCallbacks {
  onStandUp: () => void;
  onSoundToggle: () => void;
  onModeChange3D: (mode: PrecisionMode) => void;
  onAimPreview3D: (aimX: number, aimY: number, power: number, isCharging: boolean) => void;
  onLaunchShot3D: (result: ShotResult, onImpact: () => void) => void;
  onClearRound3D: () => void;
  isShotInFlight: () => boolean;
  getNpcSeats?: () => NpcSeatInfo[];
  onSetNpcOccupied?: (seatIndex: number, occupied: boolean) => boolean;
}

type ChargePhase = 'aiming' | 'charging' | 'flight';

export class GolfDartsHud {
  private readonly root: HTMLElement;
  private readonly engine: PrecisionTargetEngine;
  private readonly pokerEngine: PokerEngine;
  private readonly sound: SoundEngine;
  private readonly callbacks: GolfDartsHudCallbacks;

  private active = false;
  private showRules = false;
  private showNpcModal = false;
  private phase: ChargePhase = 'aiming';

  // Oscillator state updated at 60fps when active
  private oscRafId = 0;
  private lastOscTime = 0;
  private aimPhase = 0;
  private powerPhase = 0;
  private currentAimX = 0;
  private currentAimY = 0;
  private lockedAimX = 0;
  private currentPower = 0.5;
  private chargeStartedAt = 0;
  private spaceHeld = false;

  private bannerText =
    'Elige Golf o Darts · Mantén y suelta Espacio (o clic) para fijar dirección y potencia';
  private bannerTone: 'idle' | 'small' | 'big' | 'jackpot' | 'danger' = 'idle';

  // Cached live DOM meter elements to avoid full re-renders every frame
  private aimNeedleEl: HTMLElement | null = null;
  private powerNeedleEl: HTMLElement | null = null;
  private powerFillEl: HTMLElement | null = null;

  constructor(
    root: HTMLElement,
    engine: PrecisionTargetEngine,
    pokerEngine: PokerEngine,
    sound: SoundEngine,
    callbacks: GolfDartsHudCallbacks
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
      this.spaceHeld = false;
      if (this.phase === 'charging') {
        this.phase = 'aiming';
      }
      this.stopOscillator();
    } else {
      this.callbacks.onModeChange3D(this.engine.getMode());
      this.render();
      this.startOscillator();
    }
  }

  public refresh(): void {
    this.render();
  }

  private startOscillator(): void {
    if (this.oscRafId !== 0) return;
    this.lastOscTime = performance.now();
    const tick = (now: number) => {
      if (!this.active) {
        this.oscRafId = 0;
        return;
      }
      const dt = Math.min((now - this.lastOscTime) / 1000, 0.05);
      this.lastOscTime = now;

      if (this.phase === 'aiming') {
        this.aimPhase += dt * 2.15;
        this.currentAimX = Math.sin(this.aimPhase) * 0.92;
        this.currentAimY = Math.cos(this.aimPhase * 0.7) * 0.12;
        this.currentPower = 0.5;
        this.callbacks.onAimPreview3D(this.currentAimX, this.currentAimY, this.currentPower, false);
      } else if (this.phase === 'charging') {
        this.powerPhase += dt * 3.1;
        // Triangle/sine wave in [0, 1] with smooth sweet-spot crossing at 0.5
        this.currentPower = 0.5 - 0.5 * Math.cos(this.powerPhase);
        this.callbacks.onAimPreview3D(this.lockedAimX, this.currentAimY, this.currentPower, true);
      }

      this.updateLiveMetersDom();
      this.oscRafId = requestAnimationFrame(tick);
    };
    this.oscRafId = requestAnimationFrame(tick);
  }

  private stopOscillator(): void {
    if (this.oscRafId !== 0) {
      cancelAnimationFrame(this.oscRafId);
      this.oscRafId = 0;
    }
  }

  private updateLiveMetersDom(): void {
    if (this.aimNeedleEl) {
      const x = this.phase === 'aiming' ? this.currentAimX : this.lockedAimX;
      const pct = ((x + 1) / 2) * 100;
      this.aimNeedleEl.style.left = `${pct.toFixed(1)}%`;
    }
    if (this.powerNeedleEl && this.powerFillEl) {
      const pct = this.currentPower * 100;
      this.powerNeedleEl.style.left = `${pct.toFixed(1)}%`;
      this.powerFillEl.style.width = `${pct.toFixed(1)}%`;
    }
  }

  private tryStandUp(): void {
    if (this.phase === 'flight' || this.callbacks.isShotInFlight()) {
      this.bannerText = 'Espera a que el proyectil se detenga antes de levantarte';
      this.bannerTone = 'danger';
      this.sound.playFold();
      this.render();
      return;
    }
    if (this.engine.isRoundActive()) {
      const rem = this.engine.getState().shotsRemaining;
      this.bannerText = `Ronda en curso: te quedan ${rem} tiro${rem === 1 ? '' : 's'} por lanzar`;
      this.bannerTone = 'danger';
      this.sound.playFold();
      this.render();
      return;
    }
    this.callbacks.onStandUp();
  }

  /** Begins charging power (locks aim) or fires if already charging (two-tap support) */
  public beginChargeOrFire(): void {
    if (!this.active || this.showRules || this.showNpcModal) return;
    if (this.phase === 'flight' || this.callbacks.isShotInFlight()) return;
    this.sound.unlock();

    if (this.phase === 'charging') {
      this.releaseAndFire();
      return;
    }

    // Start round upfront if not yet active
    if (!this.engine.isRoundActive()) {
      const chips = this.pokerEngine.getHumanChips();
      const started = this.engine.startRound(chips);
      if (!started) {
        this.bannerText = 'Saldo insuficiente — ajusta la apuesta o recarga peces dorados';
        this.bannerTone = 'danger';
        this.sound.playFold();
        this.render();
        return;
      }
      this.pokerEngine.adjustHumanChips(-started.totalCost);
      this.sound.playChipBet();
      this.callbacks.onClearRound3D();
    }

    this.lockedAimX = this.currentAimX;
    this.powerPhase = 0;
    this.currentPower = 0;
    this.chargeStartedAt = performance.now();
    this.phase = 'charging';
    this.bannerText = '¡Dirección fijada! Suelta en la zona dorada (50%) para acertar el centro';
    this.bannerTone = 'idle';
    this.render();
  }

  /** Fires the shot when releasing Space / button (or ignores ultra-short tap for two-tap mode) */
  public releaseAndFire(force = false): void {
    if (!this.active || this.phase !== 'charging') return;
    const heldMs = performance.now() - this.chargeStartedAt;
    if (!force && heldMs < 130) {
      // Quick click/tap -> keep power bar oscillating so a second tap releases it!
      return;
    }

    const result = this.engine.resolveShot({
      aimX: this.lockedAimX,
      aimY: this.currentAimY,
      power: this.currentPower,
      idealPower: 0.5,
    });
    if (!result) {
      this.phase = 'aiming';
      this.render();
      return;
    }

    this.phase = 'flight';
    this.bannerText =
      result.mode === 'golf'
        ? `Golpeo ejecutado (tiro ${result.shotNumber}/${result.shotsInRound})…`
        : `¡Dardo lanzado (tiro ${result.shotNumber}/${result.shotsInRound})…`;
    this.bannerTone = 'idle';
    this.render();

    this.callbacks.onLaunchShot3D(result, () => {
      if (result.payout > 0) {
        this.pokerEngine.adjustHumanChips(result.payout);
      }

      const distLabel = formatDistanceCm(result.normalizedDistance, result.mode);
      const ringName = result.mode === 'golf' ? result.ring.golfLabel : result.ring.dartsLabel;

      if (result.multiplier >= 15) {
        this.bannerTone = 'jackpot';
        this.bannerText = `🏆 ${ringName} · ${distLabel} · ×${result.multiplier} (+${result.payout.toLocaleString('es-ES')} fichas)`;
      } else if (result.multiplier >= 2.5) {
        this.bannerTone = 'big';
        this.bannerText = `✨ ${ringName} · ${distLabel} · ×${result.multiplier} (+${result.payout.toLocaleString('es-ES')} fichas)`;
      } else if (result.multiplier > 0) {
        this.bannerTone = 'small';
        this.bannerText = `${ringName} · ${distLabel} · ×${result.multiplier} (+${result.payout.toLocaleString('es-ES')} fichas)`;
      } else {
        this.bannerTone = 'danger';
        this.bannerText = `${ringName} · ${distLabel} · ×0`;
      }

      const st = this.engine.getState();
      if (!st.roundActive && st.shotsPerRound === 3) {
        this.bannerText += ` · Total ronda: ${st.roundTotalPayout.toLocaleString('es-ES')} fichas`;
      }

      this.phase = 'aiming';
      this.callbacks.onSoundToggle();
      if (this.active) {
        this.render();
      }
    });
  }

  private bindShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;

      if (e.key === 'Escape') {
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

      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        this.spaceHeld = true;
        this.beginChargeOrFire();
      } else if (e.key === '+' || e.key === '=') {
        this.engine.doubleBet(this.pokerEngine.getHumanChips());
        this.render();
      } else if (e.key === '-' || e.key === '_') {
        this.engine.halveBet(this.pokerEngine.getHumanChips());
        this.render();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (!this.active) return;
      if (e.code === 'Space' && this.spaceHeld) {
        e.preventDefault();
        this.spaceHeld = false;
        if (this.phase === 'charging') {
          this.releaseAndFire(false);
        }
      }
    });
  }

  private renderRulesModal(): string {
    if (!this.showRules) return '';
    return `
      <div class="modal-backdrop" data-gd-action="close-rules">
        <div class="modal-card gd-rules-modal" role="dialog" aria-modal="true" aria-label="Reglas de Glacial Golf & Darts">
          <div class="modal-header">
            <div>
              <h2>⛳🎯 Reglas — Glacial Golf &amp; Darts</h2>
              <p class="npc-modal-sub">Precisión ártica con multiplicadores por cercanía al centro</p>
            </div>
            <button class="icon-btn" data-gd-action="close-rules" aria-label="Cerrar">✕</button>
          </div>
          <div class="modal-body">
            <ul class="gd-rules-list">
              <li><strong>Alterna modo al instante:</strong> elige <strong>Golf (Putting)</strong> sobre el tapete helado o <strong>Darts (Diana 3D)</strong> antes de iniciar la ronda.</li>
              <li><strong>1 o 3 tiros por ronda:</strong> configura tu apuesta por tiro con <code>Min</code>, <code>1/2</code>, <code>2×</code> y <code>Max</code>.</li>
              <li><strong>Control rápido:</strong> mantén y suelta <kbd>Espacio</kbd> (o el botón <strong>Lanzar</strong>) — primero fijas la <em>Dirección</em> y luego sueltas en la zona dorada de <em>Potencia</em>. También puedes hacer dos toques rápidos.</li>
              <li><strong>Viento ártico opcional:</strong> añade una brisa polar ligera visible en pantalla (puedes activarlo o desactivarlo entre rondas).</li>
            </ul>
            <div class="gd-ring-table">
              ${PRECISION_RINGS.map(
                (r) => `
                <div class="gd-ring-row">
                  <span class="gd-ring-dot" style="background:${r.accentCss}"></span>
                  <span class="gd-ring-name">${r.label}</span>
                  <strong class="gd-ring-mult">×${r.multiplier}</strong>
                </div>
              `
              ).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private render(): void {
    const state = this.engine.getState();
    const chips = this.pokerEngine.getHumanChips();
    const isMuted = this.sound.isMuted();
    const npcSeats = this.callbacks.getNpcSeats?.() ?? [];
    const roundCost = this.engine.getRoundCost();
    const needsRebuy = !state.roundActive && chips < roundCost && chips < 10;
    const locked = state.roundActive || this.phase !== 'aiming';

    const modeTitle = state.mode === 'golf' ? 'Putting Ártico' : 'Diana 3D';
    const actionLabel =
      this.phase === 'flight'
        ? state.mode === 'golf'
          ? 'Rodando…'
          : 'En vuelo…'
        : this.phase === 'charging'
        ? '🎯 ¡Soltar ahora!'
        : state.roundActive
        ? `Lanzar tiro ${state.shotsTaken + 1}/${state.shotsPerRound}`
        : state.shotsPerRound === 3
        ? `Lanzar 3 tiros · ${roundCost.toLocaleString('es-ES')}`
        : `Lanzar · ${roundCost.toLocaleString('es-ES')}`;

    const historyHtml =
      state.history.length > 0
        ? `<div class="gd-history">
            ${state.history
              .slice(0, 6)
              .map(
                (h) => `
              <span class="gd-hist-pill ${h.multiplier >= 5 ? 'is-gold' : h.multiplier > 0 ? 'is-hit' : 'is-miss'}" title="${formatDistanceCm(h.normalizedDistance, h.mode)}">
                ${h.mode === 'golf' ? '⛳' : '🎯'} ×${h.multiplier}
              </span>
            `
              )
              .join('')}
          </div>`
        : '';

    this.root.innerHTML = `
      <header class="top-hud">
        <div class="brand-pill">
          <span class="brand-crest">${state.mode === 'golf' ? '⛳' : '🎯'}</span>
          <div class="brand-text">
            <span class="brand-title">GLACIAL GOLF &amp; DARTS</span>
            <span class="brand-sub">${modeTitle} · Hasta ×15</span>
          </div>
        </div>

        <div class="hud-actions">
          <div class="wins-pill" title="Tu saldo global compartido">
            ${FISH_CHIP_SVG}
            <span>${chips.toLocaleString('es-ES')}</span>
          </div>
          ${renderUtilityGroup(`
            ${npcSeats.length > 0 ? renderNpcSeatsButton(npcSeats, this.showNpcModal) : ''}
            <button class="icon-btn" data-gd-action="rules" title="Reglas y multiplicadores" aria-label="Reglas">?</button>
            <button class="icon-btn" data-gd-action="mute" title="Sonido" aria-label="Sonido">${isMuted ? '🔇' : '🔊'}</button>
          `)}
          <button class="standup-btn" data-gd-action="standup" title="Volver al salón (Esc)">← <span class="pg-hide-mobile">Levantarse</span></button>
        </div>
      </header>

      <div class="gd-top-strip">
        <div class="gd-banner tone-${this.bannerTone}">${this.bannerText}</div>
        <div class="gd-meta-row">
          <button class="gd-wind-pill ${state.windEnabled ? 'is-on' : ''}" data-gd-action="toggle-wind" ${locked ? 'disabled' : ''} title="Activar/desactivar brisa ártica">
            ❄️ Viento: ${state.currentWind.label}
          </button>
          ${historyHtml}
        </div>
      </div>

      <section class="gd-dock" aria-label="Controles de Glacial Golf y Darts">
        <div class="gd-meters-row">
          <div class="gd-meter">
            <div class="gd-meter-head">
              <span>Dirección</span>
              <span class="gd-meter-tag">${this.phase === 'aiming' ? 'Oscilando' : 'Fijada'}</span>
            </div>
            <div class="gd-bar gd-aim-bar">
              <div class="gd-sweet-zone"></div>
              <div class="gd-needle" id="gd-aim-needle"></div>
            </div>
          </div>

          <div class="gd-meter">
            <div class="gd-meter-head">
              <span>Potencia / Timing</span>
              <span class="gd-meter-tag">${this.phase === 'charging' ? '¡Suelta en oro!' : 'Zona ideal 50%'}</span>
            </div>
            <div class="gd-bar gd-power-bar">
              <div class="gd-power-fill" id="gd-power-fill"></div>
              <div class="gd-sweet-zone"></div>
              <div class="gd-needle" id="gd-power-needle"></div>
            </div>
          </div>
        </div>

        <div class="gd-controls-row">
          <div class="gd-group">
            <span class="gd-label">Modo</span>
            <div class="gd-seg-group">
              <button class="btn-chip-sm ${state.mode === 'golf' ? 'is-active' : ''}" data-gd-mode="golf" ${locked ? 'disabled' : ''}>⛳ Golf</button>
              <button class="btn-chip-sm ${state.mode === 'darts' ? 'is-active' : ''}" data-gd-mode="darts" ${locked ? 'disabled' : ''}>🎯 Darts</button>
            </div>
          </div>

          <div class="gd-group">
            <span class="gd-label">Tiros</span>
            <div class="gd-seg-group">
              <button class="btn-chip-sm ${state.shotsPerRound === 1 ? 'is-active' : ''}" data-gd-shots="1" ${locked ? 'disabled' : ''}>1 tiro</button>
              <button class="btn-chip-sm ${state.shotsPerRound === 3 ? 'is-active' : ''}" data-gd-shots="3" ${locked ? 'disabled' : ''}>3 tiros</button>
            </div>
          </div>

          <div class="gd-group">
            <span class="gd-label">Apuesta / tiro</span>
            <div class="gd-bet-controls">
              <button class="btn-chip-sm" data-gd-action="bet-min" ${locked ? 'disabled' : ''}>Min</button>
              <button class="btn-chip-sm" data-gd-action="bet-half" ${locked ? 'disabled' : ''}>1/2</button>
              <span class="gd-bet-val">${state.bet.toLocaleString('es-ES')}</span>
              <button class="btn-chip-sm" data-gd-action="bet-double" ${locked ? 'disabled' : ''}>2×</button>
              <button class="btn-chip-sm" data-gd-action="bet-max" ${locked ? 'disabled' : ''}>Max</button>
            </div>
          </div>

          <div class="gd-cta-group">
            ${
              needsRebuy
                ? `<button class="btn-gold gd-fire-btn" data-gd-action="rebuy">Recargar ${STARTING_CHIPS.toLocaleString('es-ES')}</button>`
                : `<button class="btn-gold gd-fire-btn ${this.phase === 'charging' ? 'is-charging' : ''}" id="gd-fire-btn" ${this.phase === 'flight' || (!state.roundActive && chips < roundCost) ? 'disabled' : ''}>
                    ${actionLabel}
                  </button>`
            }
          </div>
        </div>
      </section>

      ${this.renderRulesModal()}
      ${renderNpcSeatsModal('Glacial Golf & Darts', npcSeats, this.showNpcModal, 'Los pingüinos espectadores animan cada golpeo y celebran tus centros.')}
    `;

    this.aimNeedleEl = this.root.querySelector<HTMLElement>('#gd-aim-needle');
    this.powerNeedleEl = this.root.querySelector<HTMLElement>('#gd-power-needle');
    this.powerFillEl = this.root.querySelector<HTMLElement>('#gd-power-fill');
    this.updateLiveMetersDom();

    this.bindDomEvents();
    bindUtilityGroup(this.root);
  }

  private bindDomEvents(): void {
    const chips = this.pokerEngine.getHumanChips();

    this.root.querySelectorAll<HTMLElement>('[data-gd-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        const action = el.dataset.gdAction;
        if (action === 'close-rules' && e.target !== el && el.classList.contains('modal-backdrop')) {
          return;
        }
        switch (action) {
          case 'standup':
            this.tryStandUp();
            break;
          case 'mute':
            this.sound.unlock();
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
          case 'toggle-wind':
            this.engine.setWindEnabled(!this.engine.isWindEnabled());
            this.render();
            break;
          case 'bet-min':
            this.engine.setMinBet();
            this.render();
            break;
          case 'bet-half':
            this.engine.halveBet(chips);
            this.render();
            break;
          case 'bet-double':
            this.engine.doubleBet(chips);
            this.render();
            break;
          case 'bet-max':
            this.engine.setMaxBet(chips);
            this.render();
            break;
          case 'rebuy':
            this.pokerEngine.rebuyHuman();
            this.sound.playChipBet();
            this.bannerText = `Saldo recargado a ${STARTING_CHIPS.toLocaleString('es-ES')} fichas`;
            this.bannerTone = 'small';
            this.callbacks.onSoundToggle();
            this.render();
            break;
        }
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-gd-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        const mode = el.dataset.gdMode as PrecisionMode;
        if (this.engine.setMode(mode)) {
          this.sound.playChipBet();
          this.callbacks.onModeChange3D(mode);
          this.bannerText =
            mode === 'golf'
              ? 'Modo Golf (Putting) activo · Apunta al hoyo y controla la potencia'
              : 'Modo Darts (Diana 3D) activo · Clava el dardo en el centro (×15)';
          this.bannerTone = 'idle';
          this.render();
        }
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-gd-shots]').forEach((el) => {
      el.addEventListener('click', () => {
        const shots = Number(el.dataset.gdShots) as ShotsPerRound;
        if (shots === 1 || shots === 3) {
          if (this.engine.setShotsPerRound(shots)) {
            this.render();
          }
        }
      });
    });

    const fireBtn = this.root.querySelector<HTMLButtonElement>('#gd-fire-btn');
    if (fireBtn) {
      fireBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.beginChargeOrFire();
      });
      fireBtn.addEventListener('pointerup', (e) => {
        e.preventDefault();
        if (this.phase === 'charging') {
          this.releaseAndFire(false);
        }
      });
    }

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
        }
        this.render();
      },
      onSetAll: (occupied) => {
        const seats = this.callbacks.getNpcSeats?.() ?? [];
        let anyChanged = false;
        for (const s of seats) {
          if (s.occupied !== occupied) {
            if (this.callbacks.onSetNpcOccupied?.(s.seatIndex, occupied)) {
              anyChanged = true;
            }
          }
        }
        if (anyChanged) {
          if (occupied) this.sound.playChipBet();
          else this.sound.playFold();
        }
        this.render();
      },
    });
  }
}
