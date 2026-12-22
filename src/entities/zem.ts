// Zems (motos-taxis) : remontent une grande artère à 12 m/s, annoncés 1,5 s avant. Pas de Three.js.
import type { Rng } from '../core/rng';
import type { Artery } from '../world/generator';
import { MHALF, cellCenter } from '../world/grid';

export const ZEM_SPEED = 12;
export const ZEM_WARN = 1.5;

export interface Zem {
  artery: Artery;
  /** Coordonnée transversale (m) de la voie. */
  lane: number;
  /** Sens de marche le long de l'artère : +1 ou -1. */
  dir: 1 | -1;
  /** Position le long de l'artère (m). */
  s: number;
  state: 'idle' | 'warn' | 'ride';
  timer: number;
}

const START = MHALF - 4.5;

export class ZemSystem {
  readonly zems: Zem[];
  constructor(
    arteries: Artery[],
    private rng: Rng,
  ) {
    this.zems = arteries.map((a) => ({ artery: a, lane: 0, dir: 1, s: 0, state: 'idle', timer: 3 + rng.next() * 5 }));
  }

  /** Position monde (x, z) d'un zem. */
  static pos(z: Zem): { x: number; z: number } {
    return z.artery.axis === 'x' ? { x: z.lane, z: z.s } : { x: z.s, z: z.lane };
  }

  /** Renvoie la liste des zems qui commencent leur alerte à ce pas (pour le klaxon). */
  update(dt: number, rush: boolean): Zem[] {
    const warned: Zem[] = [];
    for (const z of this.zems) {
      z.timer -= dt;
      if (z.state === 'idle' && z.timer <= 0) {
        z.state = 'warn';
        z.timer = ZEM_WARN;
        z.dir = this.rng.chance(0.5) ? 1 : -1;
        z.lane = cellCenter(z.artery.at + this.rng.int(0, 2));
        z.s = -z.dir * START;
        warned.push(z);
      } else if (z.state === 'warn' && z.timer <= 0) {
        z.state = 'ride';
      } else if (z.state === 'ride') {
        z.s += z.dir * ZEM_SPEED * dt;
        if (Math.abs(z.s) > START + 1) {
          z.state = 'idle';
          z.timer = rush ? 2.5 + this.rng.next() * 3 : 5 + this.rng.next() * 6;
        }
      }
    }
    return warned;
  }

  /** Zem qui percute Koffi (cercle de 0,35 m), ou null. */
  hit(px: number, pz: number, radius: number): Zem | null {
    for (const z of this.zems) {
      if (z.state !== 'ride') continue;
      const p = ZemSystem.pos(z);
      const along = z.artery.axis === 'x' ? pz - p.z : px - p.x;
      const across = z.artery.axis === 'x' ? px - p.x : pz - p.z;
      if (Math.abs(across) < 0.5 + radius && Math.abs(along) < 1.0 + radius) return z;
    }
    return null;
  }
}

