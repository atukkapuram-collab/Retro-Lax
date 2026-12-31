/** Accumulates real time and says how many fixed steps to run. */
export class FixedStepper {
  private acc = 0;

  constructor(
    readonly step: number,
    readonly maxSteps: number,
  ) {}

  advance(dt: number): number {
    this.acc += Math.min(Math.max(dt, 0), 0.25);
    let n = 0;
    while (this.acc >= this.step && n < this.maxSteps) {
      this.acc -= this.step;
      n++;
    }
    // Too far behind (tab was in the background): drop the backlog instead of spiraling.
    if (n >= this.maxSteps) this.acc = 0;
    return n;
  }
}

export interface LoopOptions {
  hz: number;
  maxSteps: number;
  update(dt: number): void;
  render(frameDt: number): void;
}

/** Fixed-timestep update, render on requestAnimationFrame. */
export function startLoop(o: LoopOptions): void {
  const stepper = new FixedStepper(1 / o.hz, o.maxSteps);
  let last = performance.now();
  const frame = (now: number) => {
    const dt = (now - last) / 1000;
    last = now;
    const n = stepper.advance(dt);
    for (let i = 0; i < n; i++) o.update(stepper.step);
    o.render(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
