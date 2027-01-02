import { describe, expect, it } from 'vitest';
import { breakdownChips, DENOMINATIONS } from './chipStack3D';

describe('breakdownChips', () => {
  it('returns empty array for zero or negative amounts', () => {
    expect(breakdownChips(0)).toEqual([]);
    expect(breakdownChips(-50)).toEqual([]);
  });

  it('preserves exact bet value across standard poker bet amounts', () => {
    for (const amount of [5, 10, 20, 35, 50, 75, 100, 150, 250, 500, 750, 1000]) {
      const chips = breakdownChips(amount, 36);
      const sum = chips.reduce((acc, c) => acc + c.value, 0);
      expect(sum).toBe(amount);
    }
  });

  it('scales visual chip count proportionally so larger bets never look smaller than tiny bets', () => {
    const bet10 = breakdownChips(10, 36).length;
    const bet20 = breakdownChips(20, 36).length;
    const bet50 = breakdownChips(50, 36).length;
    const bet100 = breakdownChips(100, 36).length;
    const bet250 = breakdownChips(250, 36).length;
    const bet500 = breakdownChips(500, 36).length;
    const bet1000 = breakdownChips(1000, 36).length;

    expect(bet20).toBeGreaterThanOrEqual(bet10);
    expect(bet50).toBeGreaterThanOrEqual(bet20);
    expect(bet100).toBeGreaterThanOrEqual(bet50);
    expect(bet250).toBeGreaterThanOrEqual(bet100);
    expect(bet500).toBeGreaterThanOrEqual(bet250);
    expect(bet1000).toBeGreaterThanOrEqual(bet500);
  });

  it('respects maxVisualChips cap', () => {
    expect(breakdownChips(5000, 10).length).toBeLessThanOrEqual(10);
    expect(breakdownChips(2000, 24).length).toBeLessThanOrEqual(24);
  });

  it('includes a distinct 50-value chip denomination and clean compact roulette stacks', () => {
    const c25 = DENOMINATIONS.find((d) => d.value === 25);
    const c50 = DENOMINATIONS.find((d) => d.value === 50);
    const c100 = DENOMINATIONS.find((d) => d.value === 100);
    expect(c50).toBeDefined();
    expect(c50!.label).toBe('50');
    expect(c50!.hex).not.toBe(c25!.hex);
    expect(c50!.hex).not.toBe(c100!.hex);

    expect(breakdownChips(50, 16, { compact: true }).map((c) => c.value)).toEqual([50]);
    expect(breakdownChips(75, 16, { compact: true }).map((c) => c.value)).toEqual([50, 25]);
    expect(breakdownChips(150, 16, { compact: true }).map((c) => c.value)).toEqual([100, 50]);
    expect(breakdownChips(176, 16, { compact: true }).map((c) => c.value)).toEqual([100, 50, 25, 1]);
  });
});
