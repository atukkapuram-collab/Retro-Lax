import { TIME } from './data/balance';
import { Input } from './core/input';
import { startLoop } from './core/loop';
import { Renderer } from './core/renderer';
import { SceneManager } from './core/scene';
import { MatchScene } from './match/MatchScene';

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvas) throw new Error('missing #game canvas');

const renderer = new Renderer(canvas);
const input = new Input(canvas, (cx, cy) => renderer.clientToCanvas(cx, cy));
const scenes = new SceneManager();
const matchScene = new MatchScene(renderer, input);
scenes.set(matchScene);

// Dev-only console hook for tuning/debugging: __retroLax.match, __retroLax.advance(seconds).
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__retroLax = {
    scene: matchScene,
    match: () => matchScene.match,
    advance(seconds: number) {
      const steps = Math.round(seconds * TIME.FIXED_HZ);
      for (let i = 0; i < steps; i++) scenes.update(1 / TIME.FIXED_HZ);
      scenes.render(TIME.FIXED_HZ);
    },
  };
}

let fps = 60;
startLoop({
  hz: TIME.FIXED_HZ,
  maxSteps: TIME.MAX_STEPS_PER_FRAME,
  update: (dt) => scenes.update(dt),
  render: (frameDt) => {
    if (frameDt > 0) fps = fps * 0.95 + (1 / frameDt) * 0.05;
    scenes.render(fps);
  },
});
