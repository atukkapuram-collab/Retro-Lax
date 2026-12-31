import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { FixedStepper } from '../src/core/loop';

describe('Rng', () => {
  it('same seed gives the same sequence', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it('different seeds diverge', () => {
    const a = new Rng(1);
    const b = new Rng(2);
    expect(a.next()).not.toBe(b.next());
  });

  it('stays in [0, 1) and pointInCircle stays inside the radius', () => {
    const r = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const p = r.pointInCircle(2);
      expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(2);
    }
  });
});

describe('FixedStepper', () => {
  it('runs one step per 1/60 s and caps catch-up', () => {
    const s = new FixedStepper(1 / 60, 5);
    expect(s.advance(1 / 60 + 1e-9)).toBe(1);
    expect(s.advance(0.004)).toBe(0);
    expect(s.advance(1)).toBe(5);
    expect(s.advance(0)).toBe(0); // backlog dropped
  });
});
