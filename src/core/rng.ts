import type { Vec } from './vec';

/** Seeded RNG (mulberry32). All gameplay rolls go through this so bugs can be reproduced. */
export class Rng {
  private s: number;

  constructor(seed: number) {
    this.s = seed >>> 0;
  }

  /** 0 (inclusive) to 1 (exclusive). */
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }

  /** Integer from a to b, inclusive. */
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  /** Uniform random point inside a circle of radius r. */
  pointInCircle(r: number): Vec {
    const a = this.next() * Math.PI * 2;
    const rr = r * Math.sqrt(this.next());
    return { x: Math.cos(a) * rr, y: Math.sin(a) * rr };
  }
}
