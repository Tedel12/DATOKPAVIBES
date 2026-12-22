// Passants qui flânent dans les allées autour de Koffi. Pas de Three.js.
import type { Rng } from '../core/rng';
import { Cell, GRID, cellCenter, idx, toCell } from '../world/grid';
import { findPath } from '../world/pathfinding';

export interface Walker {
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** Vitesse de croisière propre au passant. */
  pace: number;
  path: number[];
  /** Décalage latéral constant pour ne pas tous marcher au milieu. */
  ox: number;
  oz: number;
  wait: number;
  variant: number;
  look: number;
}

const RADIUS = 0.3;

export class Crowd {
  walkers: Walker[] = [];
  private alleys: number[] = [];

  constructor(
    private cells: Uint8Array,
    private lane: Uint8Array,
    private rng: Rng,
    count: number,
    variants: number,
    looks: number,
    kx: number,
    kz: number,
  ) {
    // Les passants flânent dans les allées du marché et sur les trottoirs de la ville.
    for (let i = 0; i < cells.length; i++) if (cells[i] === Cell.Alley || cells[i] === Cell.Sidewalk) this.alleys.push(i);
    for (let k = 0; k < count; k++) {
      const w: Walker = {
        x: 0,
        z: 0,
        heading: 0,
        speed: 0,
        pace: 1.1 + rng.next() * 0.5,
        path: [],
        ox: (rng.next() - 0.5) * 0.9,
        oz: (rng.next() - 0.5) * 0.9,
        wait: 0,
        variant: k % variants,
        look: rng.int(0, looks - 1),
      };
      this.respawn(w, kx, kz, 4, 22);
      this.walkers.push(w);
    }
  }

  /** Place le passant sur une allée à une distance donnée de Koffi. */
  private respawn(w: Walker, kx: number, kz: number, dMin: number, dMax: number): void {
    for (let tries = 0; tries < 60; tries++) {
      const c = this.rng.pick(this.alleys);
      const x = cellCenter(c % GRID);
      const z = cellCenter(Math.floor(c / GRID));
      const d = Math.hypot(x - kx, z - kz);
      if (d >= dMin && d <= dMax) {
        w.x = x + w.ox;
        w.z = z + w.oz;
        w.path = [];
        return;
      }
    }
  }

  private newDestination(w: Walker): void {
    const from = idx(toCell(w.x), toCell(w.z));
    for (let tries = 0; tries < 8; tries++) {
      const c = this.rng.pick(this.alleys);
      const dx = (c % GRID) - (from % GRID);
      const dy = Math.floor(c / GRID) - Math.floor(from / GRID);
      if (Math.abs(dx) + Math.abs(dy) > 16) continue;
      const p = findPath(this.cells, this.lane, from, c);
      if (p && p.cells.length > 2) {
        w.path = p.cells.slice(1);
        return;
      }
    }
  }

  update(dt: number, kx: number, kz: number): void {
    for (const w of this.walkers) {
      if (Math.hypot(w.x - kx, w.z - kz) > 34) this.respawn(w, kx, kz, 14, 28);
      if (w.wait > 0) {
        w.wait -= dt;
        w.speed = Math.max(0, w.speed - dt * 4);
        continue;
      }
      if (!w.path.length) {
        if (this.rng.chance(0.35)) w.wait = 1 + this.rng.next() * 3;
        this.newDestination(w);
        continue;
      }
      const c = w.path[0];
      const tx = cellCenter(c % GRID) + w.ox;
      const tz = cellCenter(Math.floor(c / GRID)) + w.oz;
      const dx = tx - w.x;
      const dz = tz - w.z;
      const d = Math.hypot(dx, dz);
      w.speed += (w.pace - w.speed) * Math.min(1, dt * 3);
      const step = w.speed * dt;
      if (d < Math.max(step, 0.15)) w.path.shift();
      else {
        w.x += (dx / d) * step;
        w.z += (dz / d) * step;
        let dh = Math.atan2(dx, dz) - w.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        w.heading += dh * Math.min(1, dt * 6);
      }
    }
  }

  /** Repousse Koffi hors des passants (cercle contre cercle). Renvoie vrai s'il y a eu contact. */
  pushOut(p: { x: number; z: number; radius: number }): boolean {
    let hit = false;
    for (const w of this.walkers) {
      const dx = p.x - w.x;
      const dz = p.z - w.z;
      const min = p.radius + RADIUS;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      const push = min - d;
      p.x += (dx / d) * push * 0.7;
      p.z += (dz / d) * push * 0.7;
      w.x -= (dx / d) * push * 0.3;
      w.z -= (dz / d) * push * 0.3;
      hit = true;
    }
    return hit;
  }
}


/** Zones de foule dense (à partir de 20h) : ralentissent de 25 %. */
export interface DenseZone {
  x: number;
  z: number;
  r: number;
}

export function makeDenseZones(cells: Uint8Array, lane: Uint8Array, rng: Rng, n: number, avoid: { x: number; z: number }): DenseZone[] {
  const spots: number[] = [];
  for (let i = 0; i < cells.length; i++) if (cells[i] === Cell.Alley && lane[i] >= 2) spots.push(i);
  const out: DenseZone[] = [];
  for (let k = 0; k < 80 && out.length < n; k++) {
    const c = rng.pick(spots);
    const x = cellCenter(c % GRID);
    const z = cellCenter(Math.floor(c / GRID));
    if (Math.hypot(x - avoid.x, z - avoid.z) < 8) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 14)) continue;
    out.push({ x, z, r: 3.2 });
  }
  return out;
}
