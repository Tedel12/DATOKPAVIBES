// Porteuses avec bassine : font l'aller-retour lentement dans les allées. Pas de Three.js.
import type { Market } from '../world/generator';
import { GRID, cellCenter } from '../world/grid';
import { findPath } from '../world/pathfinding';

export const PORTEUSE_SPEED = 0.9;
export const PORTEUSE_RADIUS = 0.4;

export interface Porteuse {
  x: number;
  z: number;
  heading: number;
  path: number[];
  /** Index courant dans le chemin, sens de parcours. */
  i: number;
  dir: 1 | -1;
  /** Délai avant de pouvoir de nouveau bousculer Koffi. */
  cooldown: number;
  /** La bassine est tombée (collision en véhicule). */
  dropped: number;
}

export class PorteuseSystem {
  readonly list: Porteuse[] = [];
  constructor(m: Market) {
    for (const [a, b] of m.porteuseRoutes) {
      const p = findPath(m.cells, m.lane, a, b);
      if (!p || p.cells.length < 4) continue;
      const start = Math.floor(p.cells.length / 3);
      const c = p.cells[start];
      this.list.push({ x: cellCenter(c % GRID), z: cellCenter(Math.floor(c / GRID)), heading: 0, path: p.cells, i: start, dir: 1, cooldown: 0, dropped: 0 });
    }
  }

  update(dt: number): void {
    for (const p of this.list) {
      p.cooldown = Math.max(0, p.cooldown - dt);
      if (p.dropped > 0) {
        p.dropped -= dt;
        continue;
      }
      const next = p.i + p.dir;
      if (next < 0 || next >= p.path.length) {
        p.dir = p.dir === 1 ? -1 : 1;
        continue;
      }
      const c = p.path[next];
      // Elles marchent un peu à droite de la voie.
      const tx = cellCenter(c % GRID) + Math.cos(p.heading) * 0.4;
      const tz = cellCenter(Math.floor(c / GRID)) - Math.sin(p.heading) * 0.4;
      const dx = tx - p.x;
      const dz = tz - p.z;
      const d = Math.hypot(dx, dz);
      const step = PORTEUSE_SPEED * dt;
      if (d <= step + 0.05) p.i = next;
      else {
        p.x += (dx / d) * step;
        p.z += (dz / d) * step;
        let dh = Math.atan2(dx, dz) - p.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        p.heading += dh * Math.min(1, dt * 4);
      }
    }
  }

  /** Porteuse touchée par Koffi (et prête à réagir), ou null. */
  hit(px: number, pz: number, radius: number): Porteuse | null {
    for (const p of this.list) {
      if (p.cooldown > 0) continue;
      if (Math.hypot(px - p.x, pz - p.z) < radius + PORTEUSE_RADIUS) return p;
    }
    return null;
  }
}
