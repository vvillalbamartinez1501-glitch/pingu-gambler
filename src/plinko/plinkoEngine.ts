export type PlinkoRisk = 'low' | 'medium' | 'high';
export type PlinkoRows = 8 | 12 | 16;

export const PLINKO_BET_STEPS = [5, 10, 20, 50, 100, 250];
export const PLINKO_ROW_OPTIONS: PlinkoRows[] = [8, 12, 16];

export const PLINKO_MULTIPLIERS: Record<PlinkoRows, Record<PlinkoRisk, number[]>> = {
  8: {
    low: [4.0, 1.8, 1.2, 0.9, 0.6, 0.9, 1.2, 1.8, 4.0],
    medium: [10, 3.0, 1.5, 0.7, 0.4, 0.7, 1.5, 3.0, 10],
    high: [24, 5.0, 1.8, 0.5, 0.2, 0.5, 1.8, 5.0, 24],
  },
  12: {
    low: [5.6, 2.4, 1.6, 1.2, 1.0, 0.8, 0.6, 0.8, 1.0, 1.2, 1.6, 2.4, 5.6],
    medium: [15, 5.0, 2.2, 1.4, 0.9, 0.6, 0.4, 0.6, 0.9, 1.4, 2.2, 5.0, 15],
    high: [35, 10, 3.5, 1.5, 0.6, 0.3, 0.2, 0.3, 0.6, 1.5, 3.5, 10, 35],
  },
  16: {
    low: [8.0, 3.2, 2.0, 1.5, 1.2, 1.0, 0.9, 0.7, 0.6, 0.7, 0.9, 1.0, 1.2, 1.5, 2.0, 3.2, 8.0],
    medium: [25, 8.0, 3.5, 2.0, 1.3, 0.9, 0.6, 0.4, 0.3, 0.4, 0.6, 0.9, 1.3, 2.0, 3.5, 8.0, 25],
    high: [60, 18, 6.0, 2.5, 1.1, 0.5, 0.3, 0.2, 0.1, 0.2, 0.3, 0.5, 1.1, 2.5, 6.0, 18, 60],
  },
};

export interface PlinkoPeg {
  id: number;
  row: number;
  col: number;
  /** Normalized board coordinates: x in [-1, 1], y in [0, 1] (top=1, bottom=0) */
  x: number;
  y: number;
}

export interface PlinkoBall {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bet: number;
  landed: boolean;
  lastPegId: number;
  pegCooldown: number;
}

export interface PlinkoPegHitEvent {
  ballId: number;
  pegId: number;
  row: number;
  speed: number;
}

export interface PlinkoLandingResult {
  ballId: number;
  slotIndex: number;
  multiplier: number;
  bet: number;
  payout: number;
  risk: PlinkoRisk;
}

export interface PlinkoStepOutput {
  pegHits: PlinkoPegHitEvent[];
  landings: PlinkoLandingResult[];
}

export class PlinkoEngine {
  private betIndex = 2; // Default 20
  private risk: PlinkoRisk = 'medium';
  private rows: PlinkoRows = 12;
  private pegs: PlinkoPeg[] = [];
  private balls: PlinkoBall[] = [];
  private nextBallId = 1;
  private recentResults: PlinkoLandingResult[] = [];

  // Normalized physics constants (x in [-1, 1], y in [0, 1])
  private readonly topY = 0.92;
  private readonly bottomPegY = 0.14;
  private readonly slotFloorY = 0.04;
  private readonly gravity = 2.35;

  constructor() {
    this.rebuildPegs();
  }

  public getBet(): number {
    return PLINKO_BET_STEPS[this.betIndex];
  }

  public getRisk(): PlinkoRisk {
    return this.risk;
  }

  public getRows(): PlinkoRows {
    return this.rows;
  }

  public getMultipliers(): number[] {
    return PLINKO_MULTIPLIERS[this.rows][this.risk];
  }

  public getPegs(): PlinkoPeg[] {
    return this.pegs;
  }

  public getActiveBalls(): PlinkoBall[] {
    return this.balls;
  }

  public hasActiveBalls(): boolean {
    return this.balls.length > 0;
  }

  public getRecentResults(): PlinkoLandingResult[] {
    return [...this.recentResults];
  }

  public getPegRadius(): number {
    return this.rows === 8 ? 0.028 : this.rows === 12 ? 0.021 : 0.016;
  }

  public getBallRadius(): number {
    return this.rows === 8 ? 0.032 : this.rows === 12 ? 0.024 : 0.0185;
  }

  public increaseBet(): number {
    this.betIndex = Math.min(PLINKO_BET_STEPS.length - 1, this.betIndex + 1);
    return this.getBet();
  }

  public decreaseBet(): number {
    this.betIndex = Math.max(0, this.betIndex - 1);
    return this.getBet();
  }

  public setRisk(risk: PlinkoRisk): boolean {
    if (this.hasActiveBalls()) return false;
    this.risk = risk;
    return true;
  }

  public setRows(rows: PlinkoRows): boolean {
    if (this.hasActiveBalls()) return false;
    this.rows = rows;
    this.rebuildPegs();
    return true;
  }

  private rebuildPegs(): void {
    this.pegs = [];
    let id = 0;
    const rowSpanY = this.topY - this.bottomPegY;
    const maxCols = this.rows + 2; // bottom row has rows + 2 pegs -> rows + 1 slots between them
    const colSpacing = 1.76 / (maxCols - 1);

    for (let r = 0; r < this.rows; r++) {
      const count = r + 3; // Row 0 has 3 pegs, bottom row (rows-1) has rows + 2 pegs
      const y = this.topY - (r / (this.rows - 1)) * rowSpanY;
      const rowWidth = (count - 1) * colSpacing;
      for (let c = 0; c < count; c++) {
        const x = -rowWidth / 2 + c * colSpacing;
        this.pegs.push({ id: id++, row: r, col: c, x, y });
      }
    }
  }

  /**
   * Launches a new ball from the top drop zone.
   * dropXNorm in [-0.35, 0.35] lets the player pick a starting lane.
   * Returns the bet amount deducted (0 if insufficient chips).
   */
  public dropBall(availableChips: number, dropXNorm = 0): { ball: PlinkoBall; cost: number } | null {
    const bet = this.getBet();
    if (availableChips < bet) return null;

    const clampedX = Math.max(-0.22, Math.min(0.22, dropXNorm));
    // Tiny organic jitter so repeated center drops don't follow identical tracks
    const jitter = (Math.random() - 0.5) * 0.036;
    const ball: PlinkoBall = {
      id: this.nextBallId++,
      x: clampedX + jitter,
      y: 0.985,
      vx: (Math.random() - 0.5) * 0.04,
      vy: -0.05,
      bet,
      landed: false,
      lastPegId: -1,
      pegCooldown: 0,
    };

    this.balls.push(ball);
    return { ball, cost: bet };
  }

  /**
   * Advances sub-stepped physics for all active balls with zero tunneling.
   */
  public step(dt: number): PlinkoStepOutput {
    const pegHits: PlinkoPegHitEvent[] = [];
    const landings: PlinkoLandingResult[] = [];
    if (this.balls.length === 0) return { pegHits, landings };

    const clampedDt = Math.min(dt, 0.05);
    const substeps = 4;
    const subDt = clampedDt / substeps;
    const minDist = this.getPegRadius() + this.getBallRadius();
    const minDistSq = minDist * minDist;

    for (let s = 0; s < substeps; s++) {
      for (const ball of this.balls) {
        if (ball.landed) continue;

        ball.pegCooldown = Math.max(0, ball.pegCooldown - subDt);
        ball.vy -= this.gravity * subDt;
        ball.vx *= 1 - 0.35 * subDt; // gentle air damping
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        // Pyramid side-wall containment so balls never escape the frame
        const progress = Math.max(0, Math.min(1, (this.topY - ball.y) / (this.topY - this.bottomPegY)));
        const maxHalfW = 0.28 + progress * 0.64;
        if (ball.x < -maxHalfW) {
          ball.x = -maxHalfW;
          ball.vx = Math.abs(ball.vx) * 0.55 + 0.06;
        } else if (ball.x > maxHalfW) {
          ball.x = maxHalfW;
          ball.vx = -Math.abs(ball.vx) * 0.55 - 0.06;
        }

        // Peg collisions
        for (const peg of this.pegs) {
          const dx = ball.x - peg.x;
          const dy = ball.y - peg.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < minDistSq && distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;

            // Separate out of peg
            const overlap = minDist - dist;
            ball.x += nx * overlap;
            ball.y += ny * overlap;

            // Reflect velocity with controlled bounce + tiny random horizontal nudge if dead-center
            const dot = ball.vx * nx + ball.vy * ny;
            if (dot < 0) {
              const restitution = 0.54;
              ball.vx -= (1 + restitution) * dot * nx;
              ball.vy -= (1 + restitution) * dot * ny;

              if (Math.abs(nx) < 0.08) {
                ball.vx += (Math.random() < 0.5 ? -1 : 1) * 0.14;
              } else {
                ball.vx += (Math.random() - 0.5) * 0.05;
              }
              // Clamp horizontal speed for graceful Plinko arcs
              ball.vx = Math.max(-0.95, Math.min(0.95, ball.vx));
            }

            if (ball.lastPegId !== peg.id || ball.pegCooldown <= 0) {
              ball.lastPegId = peg.id;
              ball.pegCooldown = 0.07;
              pegHits.push({
                ballId: ball.id,
                pegId: peg.id,
                row: peg.row,
                speed: Math.hypot(ball.vx, ball.vy),
              });
            }
          }
        }

        // Check slot floor landing
        if (ball.y <= this.slotFloorY) {
          ball.landed = true;
          const multipliers = this.getMultipliers();
          const slotCount = multipliers.length; // rows + 1
          const norm = (ball.x + 0.92) / 1.84; // map [-0.92, 0.92] -> [0, 1]
          const slotIndex = Math.max(0, Math.min(slotCount - 1, Math.floor(norm * slotCount)));
          const multiplier = multipliers[slotIndex];
          const payout = Math.round(ball.bet * multiplier);

          const result: PlinkoLandingResult = {
            ballId: ball.id,
            slotIndex,
            multiplier,
            bet: ball.bet,
            payout,
            risk: this.risk,
          };
          landings.push(result);
          this.recentResults.unshift(result);
          if (this.recentResults.length > 8) {
            this.recentResults.pop();
          }
        }
      }
    }

    // Remove landed balls
    if (landings.length > 0) {
      this.balls = this.balls.filter((b) => !b.landed);
    }

    return { pegHits, landings };
  }
}
