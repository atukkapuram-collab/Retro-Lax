export interface Scene {
  enter?(): void;
  exit?(): void;
  update(dt: number): void;
  render(fps: number): void;
}

export class SceneManager {
  private current: Scene | null = null;

  set(scene: Scene): void {
    this.current?.exit?.();
    this.current = scene;
    scene.enter?.();
  }

  update(dt: number): void {
    this.current?.update(dt);
  }

  render(fps: number): void {
    this.current?.render(fps);
  }
}
