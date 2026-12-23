// Météo de la soirée (d'après Benin3D, meteo.js) : averses tropicales tirées de la graine. Pas de Three.js.
import { mulberry32 } from '../core/rng';

export interface Shower {
  /** Début et fin (secondes de partie). */
  start: number;
  end: number;
  /** Force au plus fort (0-1). */
  peak: number;
}

/** Montée et descente d'une averse (s). */
const RAMP = 8;

/**
 * Averses de la soirée : une fois sur deux une averse, parfois deux. Jamais dans les 30 premières secondes
 * (le temps de sortir de chez soi) ni dans les 20 dernières.
 */
export function makeShowers(seed: number, length: number): Shower[] {
  const rng = mulberry32(seed ^ 0x9a1e);
  const out: Shower[] = [];
  const n = rng.chance(0.5) ? (rng.chance(0.3) ? 2 : 1) : 0;
  let from = 30;
  for (let i = 0; i < n; i++) {
    const dur = 35 + rng.next() * 30;
    const room = length - 20 - dur - from;
    if (room <= 0) break;
    const start = from + rng.next() * (n === 2 && i === 0 ? room / 2 : room);
    out.push({ start, end: start + dur, peak: 0.6 + rng.next() * 0.4 });
    from = start + dur + 25;
  }
  return out;
}

/** Force de la pluie à l'instant t (0 = sec, 1 = trombe). */
export function rainAt(showers: readonly Shower[], t: number): number {
  let r = 0;
  for (const s of showers) {
    if (t < s.start || t > s.end) continue;
    const k = Math.min(1, (t - s.start) / RAMP, (s.end - t) / RAMP);
    r = Math.max(r, k * s.peak);
  }
  return r;
}
