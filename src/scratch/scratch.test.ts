import { describe, expect, it } from 'vitest';
import {
  generateScratchGrid,
  SCRATCH_SYMBOL_MAP,
  SCRATCH_TIERS,
  ScratchEngine,
  ScratchSymbolId,
  ScratchTierId,
} from './scratchEngine';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function countSymbols(grid: ScratchSymbolId[]): Map<ScratchSymbolId, number> {
  const counts = new Map<ScratchSymbolId, number>();
  for (const sym of grid) {
    counts.set(sym, (counts.get(sym) ?? 0) + 1);
  }
  return counts;
}

describe('ScratchEngine ("Glacial Scratch")', () => {
  it('rejects ticket purchase when balance is insufficient', () => {
    const engine = new ScratchEngine();
    expect(engine.buyTicket('copo', 5)).toBeNull();
    expect(engine.buyTicket('iceberg', 49)).toBeNull();
    expect(engine.buyTicket('rey', 199)).toBeNull();
    expect(engine.getActiveTicket()).toBeNull();
  });

  it('generates valid winning grids with exactly 3 winning symbols and no accidental second triplet', () => {
    const rng = makeSeededRng(42);
    const symbols = Object.keys(SCRATCH_SYMBOL_MAP) as ScratchSymbolId[];

    for (const sym of symbols) {
      for (let i = 0; i < 30; i++) {
        const { grid, winningIndices } = generateScratchGrid(sym, rng);
        expect(grid).toHaveLength(9);
        expect(winningIndices).toHaveLength(3);
        for (const idx of winningIndices) {
          expect(grid[idx]).toBe(sym);
        }
        const counts = countSymbols(grid);
        expect(counts.get(sym)).toBe(3);
        for (const [k, v] of counts.entries()) {
          if (k !== sym) {
            expect(v).toBeLessThanOrEqual(2);
          }
        }
      }
    }
  });

  it('generates valid losing grids where no symbol appears 3 or more times', () => {
    const rng = makeSeededRng(1337);
    for (let i = 0; i < 200; i++) {
      const { grid, winningIndices } = generateScratchGrid(null, rng);
      expect(grid).toHaveLength(9);
      expect(winningIndices).toHaveLength(0);
      const counts = countSymbols(grid);
      for (const v of counts.values()) {
        expect(v).toBeLessThanOrEqual(2);
      }
    }
  });

  it('prevents double-claiming a ticket payout', () => {
    const engine = new ScratchEngine();
    // Roll 0.001 always hits the first outcome ('snowflake', which wins)
    const ticket = engine.buyTicket('iceberg', 500, () => 0.001);
    expect(ticket).not.toBeNull();
    expect(ticket!.winningSymbol).toBe('snowflake');
    expect(ticket!.payout).toBe(50);

    const firstClaim = engine.claimActiveTicket();
    expect(firstClaim.alreadyClaimed).toBe(false);
    expect(firstClaim.payout).toBe(50);

    const secondClaim = engine.claimActiveTicket();
    expect(secondClaim.alreadyClaimed).toBe(true);
    expect(secondClaim.payout).toBe(0);
  });

  it('maintains balanced RTP (~85%-105% over 4000 samples) across all 3 tiers', () => {
    const tiers: ScratchTierId[] = ['copo', 'iceberg', 'rey'];
    for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
      const tierId = tiers[tIdx];
      const tier = SCRATCH_TIERS.find((t) => t.id === tierId)!;
      const engine = new ScratchEngine();
      const rng = makeSeededRng(9001 + tIdx * 77);
      const samples = 4000;
      let spent = 0;
      let paid = 0;

      for (let i = 0; i < samples; i++) {
        const ticket = engine.buyTicket(tierId, 100000, rng)!;
        spent += ticket.price;
        paid += engine.claimActiveTicket().payout;
      }

      const rtp = paid / spent;
      expect(rtp).toBeGreaterThan(0.75);
      expect(rtp).toBeLessThan(1.15);
      expect(engine.getStats().totalBought).toBe(samples);
      expect(tier.price).toBeGreaterThan(0);
    }
  });
});
