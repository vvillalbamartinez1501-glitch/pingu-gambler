import * as THREE from 'three';
import {
  SCRATCH_SYMBOL_MAP,
  SCRATCH_TIER_MAP,
  ScratchTicket,
  ScratchTierConfig,
  ScratchTierId,
} from '../scratch/scratchEngine';

const CANVAS_W = 768;
const CANVAS_H = 576;

const SCRATCH_RECT = {
  x: 48,
  y: 124,
  w: 672,
  h: 404,
};

const COV_COLS = 36;
const COV_ROWS = 22;
const BRUSH_RADIUS = 38;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export interface ScratchStrokeResult {
  inScratchZone: boolean;
  scratchedNewCells: number;
  progress: number;
}

/**
 * High-resolution 2D canvas manager for a Glacial Scratch ticket,
 * bound to a Three.js CanvasTexture with a realistic destination-out metallic frost foil layer.
 */
export class ScratchCardCanvas {
  public readonly texture: THREE.CanvasTexture;

  private readonly compositeCanvas: HTMLCanvasElement;
  private readonly compositeCtx: CanvasRenderingContext2D;
  private readonly baseCanvas: HTMLCanvasElement;
  private readonly baseCtx: CanvasRenderingContext2D;
  private readonly foilCanvas: HTMLCanvasElement;
  private readonly foilCtx: CanvasRenderingContext2D;

  private readonly coverage = new Uint8Array(COV_COLS * COV_ROWS);
  private uncoveredCount = 0;

  private activeTicket: ScratchTicket | null = null;
  private foilOpacity = 1;
  private revealing = false;
  private revealed = false;
  private winGlowPhase = 0;
  private lastPx: number | null = null;
  private lastPy: number | null = null;
  private dirty = false;

  constructor() {
    this.compositeCanvas = document.createElement('canvas');
    this.compositeCanvas.width = CANVAS_W;
    this.compositeCanvas.height = CANVAS_H;
    this.compositeCtx = this.compositeCanvas.getContext('2d')!;

    this.baseCanvas = document.createElement('canvas');
    this.baseCanvas.width = CANVAS_W;
    this.baseCanvas.height = CANVAS_H;
    this.baseCtx = this.baseCanvas.getContext('2d')!;

    this.foilCanvas = document.createElement('canvas');
    this.foilCanvas.width = CANVAS_W;
    this.foilCanvas.height = CANVAS_H;
    this.foilCtx = this.foilCanvas.getContext('2d')!;

    this.texture = new THREE.CanvasTexture(this.compositeCanvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;

    this.showPreview('copo');
  }

  public getProgress(): number {
    return this.uncoveredCount / (COV_COLS * COV_ROWS);
  }

  public isRevealed(): boolean {
    return this.revealed;
  }

  public hasActiveTicket(): boolean {
    return this.activeTicket !== null;
  }

  /** Shows an inviting preview card for the currently selected ticket tier before purchase */
  public showPreview(tierId: ScratchTierId): void {
    const tier = SCRATCH_TIER_MAP[tierId];
    this.activeTicket = null;
    this.revealing = false;
    this.revealed = false;
    this.foilOpacity = 0;
    this.coverage.fill(0);
    this.uncoveredCount = 0;
    this.lastPx = null;
    this.lastPy = null;

    this.drawCardFrame(this.baseCtx, tier, null);

    // Preview inner panel
    const ctx = this.baseCtx;
    const { x, y, w, h } = SCRATCH_RECT;
    drawRoundedRect(ctx, x, y, w, h, 20);
    const panelGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    panelGrad.addColorStop(0, 'rgba(9, 27, 42, 0.94)');
    panelGrad.addColorStop(1, 'rgba(15, 42, 62, 0.92)');
    ctx.fillStyle = panelGrad;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = tier.accentColor;
    ctx.stroke();

    // Big emblem & prize highlight
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '72px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
    ctx.fillText(tierId === 'rey' ? '👑' : tierId === 'iceberg' ? '💎' : '❄️', x + w / 2, y + 96);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 34px "Cinzel", Georgia, serif';
    ctx.fillText(tier.name.toUpperCase(), x + w / 2, y + 178);

    ctx.fillStyle = tier.accentColor;
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(
      `PREMIO MAYOR: ${tier.payouts.king_penguin.toLocaleString('es-ES')} FICHAS`,
      x + w / 2,
      y + 228
    );

    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.font = '500 20px "Inter", system-ui, sans-serif';
    ctx.fillText('Descubre 3 símbolos iguales en la cuadrícula 3×3', x + w / 2, y + 286);

    // Mini payout strip
    const stripY = y + 344;
    const items: Array<[string, number]> = [
      ['❄️', tier.payouts.snowflake],
      ['🔔', tier.payouts.bell],
      ['🐟', tier.payouts.goldfish],
      ['💎', tier.payouts.diamond],
      ['👑', tier.payouts.crown],
      ['🐧', tier.payouts.king_penguin],
    ];
    const step = w / items.length;
    ctx.font = '600 18px "JetBrains Mono", monospace';
    items.forEach(([emoji, val], idx) => {
      const cx = x + step * (idx + 0.5);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`${emoji} ${val.toLocaleString('es-ES')}`, cx, stripY);
    });

    this.composite();
  }

  /** Loads a freshly purchased ticket with an intact metallic frost foil layer */
  public loadTicket(ticket: ScratchTicket): void {
    const tier = SCRATCH_TIER_MAP[ticket.tierId];
    this.activeTicket = ticket;
    this.revealing = false;
    this.revealed = false;
    this.foilOpacity = 1;
    this.winGlowPhase = 0;
    this.coverage.fill(0);
    this.uncoveredCount = 0;
    this.lastPx = null;
    this.lastPy = null;

    this.drawTicketBase(ticket, tier, 0);
    this.drawMetallicFoil(tier);
    this.composite();
  }

  public resetStroke(): void {
    this.lastPx = null;
    this.lastPy = null;
  }

  /**
   * Erases a circular stroke of metallic foil at the given 3D card UV coordinates.
   * Interpolates smoothly between consecutive pointer moves so fast drags leave no gaps.
   */
  public scratchAtUv(u: number, v: number, isDragContinue: boolean): ScratchStrokeResult {
    if (!this.activeTicket || this.revealed || this.revealing) {
      return { inScratchZone: false, scratchedNewCells: 0, progress: this.getProgress() };
    }

    const px = u * CANVAS_W;
    const py = (1 - v) * CANVAS_H;

    const margin = BRUSH_RADIUS * 0.55;
    const inZone =
      px >= SCRATCH_RECT.x - margin &&
      px <= SCRATCH_RECT.x + SCRATCH_RECT.w + margin &&
      py >= SCRATCH_RECT.y - margin &&
      py <= SCRATCH_RECT.y + SCRATCH_RECT.h + margin;

    if (!inZone) {
      this.lastPx = null;
      this.lastPy = null;
      return { inScratchZone: false, scratchedNewCells: 0, progress: this.getProgress() };
    }

    const startX = isDragContinue && this.lastPx !== null ? this.lastPx : px;
    const startY = isDragContinue && this.lastPy !== null ? this.lastPy : py;
    const dist = Math.hypot(px - startX, py - startY);
    const steps = Math.max(1, Math.ceil(dist / 10));

    this.foilCtx.save();
    this.foilCtx.globalCompositeOperation = 'destination-out';

    let newCells = 0;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = startX + (px - startX) * t;
      const cy = startY + (py - startY) * t;

      // Soft-feathered circular eraser stamp
      const grad = this.foilCtx.createRadialGradient(cx, cy, BRUSH_RADIUS * 0.45, cx, cy, BRUSH_RADIUS);
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.94)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      this.foilCtx.fillStyle = grad;
      this.foilCtx.beginPath();
      this.foilCtx.arc(cx, cy, BRUSH_RADIUS, 0, Math.PI * 2);
      this.foilCtx.fill();

      newCells += this.markCoverageCircle(cx, cy, BRUSH_RADIUS * 0.85);
    }

    this.foilCtx.restore();
    this.lastPx = px;
    this.lastPy = py;

    if (newCells > 0 || steps >= 1) {
      this.dirty = true;
    }

    return {
      inScratchZone: true,
      scratchedNewCells: newCells,
      progress: this.getProgress(),
    };
  }

  /** Smoothly fades out remaining foil and highlights any winning combination */
  public startAutoReveal(): void {
    if (!this.activeTicket || this.revealed || this.revealing) return;
    this.revealing = true;
    this.coverage.fill(1);
    this.uncoveredCount = COV_COLS * COV_ROWS;
  }

  /** Updates fade-out animation, winning glow pulse, and GPU texture upload */
  public update(dt: number): void {
    if (this.revealing) {
      this.foilOpacity = Math.max(0, this.foilOpacity - dt * 2.4);
      this.dirty = true;
      if (this.foilOpacity <= 0) {
        this.revealing = false;
        this.revealed = true;
        if (this.activeTicket) {
          const tier = SCRATCH_TIER_MAP[this.activeTicket.tierId];
          this.drawTicketBase(this.activeTicket, tier, 1);
          this.dirty = true;
        }
      }
    } else if (this.revealed && this.activeTicket && this.activeTicket.winningIndices.length > 0) {
      this.winGlowPhase += dt * 4.2;
      const tier = SCRATCH_TIER_MAP[this.activeTicket.tierId];
      const pulse = 0.65 + 0.35 * Math.sin(this.winGlowPhase);
      this.drawTicketBase(this.activeTicket, tier, pulse);
      this.dirty = true;
    }

    if (this.dirty) {
      this.composite();
      this.dirty = false;
    }
  }

  private markCoverageCircle(cx: number, cy: number, radius: number): number {
    const cellW = SCRATCH_RECT.w / COV_COLS;
    const cellH = SCRATCH_RECT.h / COV_ROWS;

    const minCol = Math.max(0, Math.floor((cx - radius - SCRATCH_RECT.x) / cellW));
    const maxCol = Math.min(COV_COLS - 1, Math.floor((cx + radius - SCRATCH_RECT.x) / cellW));
    const minRow = Math.max(0, Math.floor((cy - radius - SCRATCH_RECT.y) / cellH));
    const maxRow = Math.min(COV_ROWS - 1, Math.floor((cy + radius - SCRATCH_RECT.y) / cellH));

    let newlyUncovered = 0;
    const rSq = radius * radius;
    for (let r = minRow; r <= maxRow; r++) {
      const cellCy = SCRATCH_RECT.y + (r + 0.5) * cellH;
      const dy = cellCy - cy;
      for (let c = minCol; c <= maxCol; c++) {
        const idx = r * COV_COLS + c;
        if (this.coverage[idx]) continue;
        const cellCx = SCRATCH_RECT.x + (c + 0.5) * cellW;
        const dx = cellCx - cx;
        if (dx * dx + dy * dy <= rSq) {
          this.coverage[idx] = 1;
          this.uncoveredCount++;
          newlyUncovered++;
        }
      }
    }
    return newlyUncovered;
  }

  private drawCardFrame(
    ctx: CanvasRenderingContext2D,
    tier: ScratchTierConfig,
    ticketId: number | null
  ): void {
    // Rich arctic card background
    const bgGrad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
    if (tier.id === 'rey') {
      bgGrad.addColorStop(0, '#1e1608');
      bgGrad.addColorStop(0.5, '#121926');
      bgGrad.addColorStop(1, '#241807');
    } else if (tier.id === 'iceberg') {
      bgGrad.addColorStop(0, '#07222b');
      bgGrad.addColorStop(0.5, '#0b1e2e');
      bgGrad.addColorStop(1, '#082a2c');
    } else {
      bgGrad.addColorStop(0, '#071c2f');
      bgGrad.addColorStop(0.5, '#0c2740');
      bgGrad.addColorStop(1, '#071a2b');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Outer luxury metallic border
    drawRoundedRect(ctx, 14, 14, CANVAS_W - 28, CANVAS_H - 28, 26);
    ctx.lineWidth = 5;
    ctx.strokeStyle = tier.accentColor;
    ctx.stroke();

    drawRoundedRect(ctx, 24, 24, CANVAS_W - 48, CANVAS_H - 48, 20);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();

    // Header
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = tier.accentColor;
    ctx.font = '700 17px "Inter", system-ui, sans-serif';
    ctx.fillText('❄ ICEBERG LOUNGE · GLACIAL SCRATCH', 48, 54);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 30px "Cinzel", Georgia, serif';
    ctx.fillText(tier.name.toUpperCase(), 48, 90);

    // Price & Rule pill on top-right
    drawRoundedRect(ctx, CANVAS_W - 246, 38, 198, 66, 14);
    ctx.fillStyle = 'rgba(6, 18, 30, 0.78)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = tier.accentColor;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5b841';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.fillText(`🐟 ${tier.price.toLocaleString('es-ES')}`, CANVAS_W - 147, 62);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.font = '600 13px "Inter", system-ui, sans-serif';
    ctx.fillText('3 IGUALES = PREMIO', CANVAS_W - 147, 88);

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.65)';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    const serial = ticketId !== null ? `BOLETO #${String(ticketId).padStart(4, '0')}` : 'EXPOSITOR OFICIAL';
    ctx.fillText(`${serial}  ·  ARRASTRA LA MONEDA PARA RASCAR`, CANVAS_W / 2, CANVAS_H - 28);
  }

  private drawTicketBase(
    ticket: ScratchTicket,
    tier: ScratchTierConfig,
    winGlowStrength: number
  ): void {
    const ctx = this.baseCtx;
    this.drawCardFrame(ctx, tier, ticket.id);

    const { x, y, w, h } = SCRATCH_RECT;
    drawRoundedRect(ctx, x, y, w, h, 18);
    ctx.fillStyle = '#071522';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.stroke();

    const pad = 14;
    const gap = 12;
    const cellW = (w - pad * 2 - gap * 2) / 3;
    const cellH = (h - pad * 2 - gap * 2) / 3;

    const winSet = new Set(ticket.winningIndices);

    for (let i = 0; i < 9; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const cx = x + pad + col * (cellW + gap);
      const cy = y + pad + row * (cellH + gap);
      const sym = SCRATCH_SYMBOL_MAP[ticket.grid[i]];
      const payout = tier.payouts[sym.id];
      const isWinnerCell = winGlowStrength > 0 && winSet.has(i);

      drawRoundedRect(ctx, cx, cy, cellW, cellH, 14);
      if (isWinnerCell) {
        const g = ctx.createRadialGradient(
          cx + cellW / 2,
          cy + cellH / 2,
          8,
          cx + cellW / 2,
          cy + cellH / 2,
          cellW * 0.65
        );
        g.addColorStop(0, `rgba(245, 184, 65, ${0.32 * winGlowStrength})`);
        g.addColorStop(1, 'rgba(18, 42, 62, 0.96)');
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = 'rgba(15, 36, 54, 0.95)';
      }
      ctx.fill();

      ctx.lineWidth = isWinnerCell ? 3.5 : 1.5;
      ctx.strokeStyle = isWinnerCell
        ? `rgba(253, 224, 71, ${0.65 + 0.35 * winGlowStrength})`
        : 'rgba(148, 197, 232, 0.25)';
      ctx.stroke();

      // Symbol emoji
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '48px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      ctx.fillText(sym.emoji, cx + cellW / 2, cy + cellH * 0.41);

      // Symbol name
      ctx.fillStyle = isWinnerCell ? '#fef08a' : '#e2e8f0';
      ctx.font = '700 15px "Inter", system-ui, sans-serif';
      ctx.fillText(sym.name.toUpperCase(), cx + cellW / 2, cy + cellH * 0.72);

      // Payout under symbol
      ctx.fillStyle = isWinnerCell ? '#fbbf24' : sym.accent;
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.fillText(`+${payout.toLocaleString('es-ES')}`, cx + cellW / 2, cy + cellH * 0.88);
    }
  }

  private drawMetallicFoil(tier: ScratchTierConfig): void {
    const ctx = this.foilCtx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    const { x, y, w, h } = SCRATCH_RECT;
    ctx.save();
    drawRoundedRect(ctx, x, y, w, h, 18);
    ctx.clip();

    // Brushed metallic silver/ice gradient
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, tier.foilSecondary);
    grad.addColorStop(0.25, '#f1f5f9');
    grad.addColorStop(0.5, tier.foilPrimary);
    grad.addColorStop(0.75, '#e2e8f0');
    grad.addColorStop(1, tier.foilSecondary);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // Subtle diagonal metallic sheen bands
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 10;
    for (let d = -h; d < w + h; d += 44) {
      ctx.beginPath();
      ctx.moveTo(x + d, y);
      ctx.lineTo(x + d - h * 0.65, y + h);
      ctx.stroke();
    }

    // Fine brushed frost grain
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
    ctx.lineWidth = 1.5;
    for (let row = y + 8; row < y + h; row += 10) {
      ctx.beginPath();
      ctx.moveTo(x, row);
      ctx.lineTo(x + w, row);
      ctx.stroke();
    }

    // 3x3 embossed cell dividers & snowflake marks
    const pad = 14;
    const gap = 12;
    const cellW = (w - pad * 2 - gap * 2) / 3;
    const cellH = (h - pad * 2 - gap * 2) / 3;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 9; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const cx = x + pad + col * (cellW + gap);
      const cy = y + pad + row * (cellH + gap);

      drawRoundedRect(ctx, cx, cy, cellW, cellH, 14);
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.24)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
      ctx.font = '700 32px "Segoe UI Emoji", sans-serif';
      ctx.fillText('❄', cx + cellW / 2, cy + cellH / 2 - 12);

      ctx.font = '700 13px "Inter", system-ui, sans-serif';
      ctx.fillText('RASCA AQUÍ', cx + cellW / 2, cy + cellH / 2 + 24);
    }

    ctx.restore();
  }

  private composite(): void {
    const ctx = this.compositeCtx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.drawImage(this.baseCanvas, 0, 0);
    if (this.foilOpacity > 0.005) {
      ctx.save();
      ctx.globalAlpha = this.foilOpacity;
      ctx.drawImage(this.foilCanvas, 0, 0);
      ctx.restore();
    }
    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}
