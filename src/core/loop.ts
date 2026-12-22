// Boucle de jeu à pas fixe (60 Hz), séparée du rendu (une fois par image).
export const STEP = 1 / 60;

export function startLoop(update: (dt: number) => void, render: (alpha: number, frameDt: number) => void): () => void {
  let last = performance.now();
  let acc = 0;
  let raf = 0;
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 6) {
      update(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps === 6) acc = 0;
    render(acc / STEP, dt);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
