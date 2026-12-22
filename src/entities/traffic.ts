// Circulation en ville : voitures qui suivent le milieu des chaussées (conduite à droite),
// freinent devant Koffi et la voiture de devant, et obéissent aux policiers des carrefours.
// Pas de Three.js.
import type { Rng } from '../core/rng';
import { CELL, DIRS, GRID, cellCenter, idx, inside } from '../world/grid';

export const CAR_SPEED = 8.5;
/** Décalage de la voie à droite du milieu de la chaussée (m). */
export const LANE_OFFSET = 1.25;
/** Durée d'une phase de feu (s) : un axe passe, l'autre attend. */
export const PHASE = 9;
const ACCEL = 4;
const BRAKE = 16;

export interface Car {
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** Case quittée et case visée (réseau des milieux de chaussée). */
  from: number;
  to: number;
  /** Vers quel axe roule-t-il : 0 = x, 1 = z. */
  axis: 0 | 1;
  color: number;
  /** Klaxon déjà donné pour cet arrêt. */
  honked: boolean;
  /** Arrêtée devant Koffi. */
  blockedByKoffi: boolean;
}

export interface Signal {
  cell: number;
  x: number;
  z: number;
}

export class Traffic {
  readonly cars: Car[] = [];
  readonly signals: Signal[];
  private degree: Uint8Array;
  private crossing: Uint8Array;
  t = 0;

  constructor(
    private center: Uint8Array,
    crossings: number[],
    private rng: Rng,
    count: number,
    avoid: { x: number; z: number },
    colors: number,
  ) {
    this.degree = new Uint8Array(center.length);
    this.crossing = new Uint8Array(center.length);
    for (let i = 0; i < center.length; i++) if (center[i]) this.degree[i] = this.neighbors(i).length;
    for (const c of crossings) this.crossing[c] = 1;
    this.signals = crossings.map((c) => ({ cell: c, x: cellCenter(c % GRID), z: cellCenter(Math.floor(c / GRID)) }));

    // Départs : cases de chaussée loin de Koffi et espacées entre elles.
    const spots: number[] = [];
    for (let i = 0; i < center.length; i++) if (this.degree[i] === 2 && !this.nearCrossing(i)) spots.push(i);
    rng.shuffle(spots);
    for (const s of spots) {
      if (this.cars.length >= count) break;
      const x = cellCenter(s % GRID);
      const z = cellCenter(Math.floor(s / GRID));
      if (Math.hypot(x - avoid.x, z - avoid.z) < 20) continue;
      if (this.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 14)) continue;
      const to = rng.pick(this.neighbors(s));
      const car: Car = { x, z, heading: 0, speed: CAR_SPEED * 0.6, from: s, to, axis: 0, color: rng.int(0, colors - 1), honked: false, blockedByKoffi: false };
      this.orient(car);
      car.heading = Math.atan2((to % GRID) - (s % GRID), Math.floor(to / GRID) - Math.floor(s / GRID));
      const [lx, lz] = this.lanePoint(car.from, car.from, car.to);
      car.x = lx;
      car.z = lz;
      this.cars.push(car);
    }
  }

  /** Axe qui a le passage en ce moment (0 = les voitures qui roulent selon x). */
  get green(): 0 | 1 {
    return (Math.floor(this.t / PHASE) % 2) as 0 | 1;
  }

  /** Les dernières secondes d'une phase : le policier change de geste. */
  get changing(): boolean {
    return this.t % PHASE > PHASE - 2;
  }

  private neighbors(i: number): number[] {
    const x = i % GRID;
    const y = Math.floor(i / GRID);
    const out: number[] = [];
    for (const [dx, dy] of DIRS) if (inside(x + dx, y + dy) && this.center[idx(x + dx, y + dy)]) out.push(idx(x + dx, y + dy));
    return out;
  }

  private nearCrossing(i: number): boolean {
    for (const n of this.neighbors(i)) if (this.crossing[n]) return true;
    return this.crossing[i] === 1;
  }

  private orient(c: Car): void {
    const dx = (c.to % GRID) - (c.from % GRID);
    c.axis = dx !== 0 ? 0 : 1;
  }

  /** Point de la voie de droite au centre de la case `at`, pour un trajet a -> b. */
  private lanePoint(at: number, a: number, b: number): [number, number] {
    const dx = (b % GRID) - (a % GRID);
    const dz = Math.floor(b / GRID) - Math.floor(a / GRID);
    // À droite du sens de marche : (-dz, dx) en (x, z).
    return [cellCenter(at % GRID) - dz * LANE_OFFSET, cellCenter(Math.floor(at / GRID)) + dx * LANE_OFFSET];
  }

  /** Choisit la case suivante en arrivant sur `c.to` : jamais de demi-tour ni de cul-de-sac si possible. */
  private advance(c: Car): void {
    const opts = this.neighbors(c.to).filter((n) => n !== c.from && this.degree[n] >= 2);
    const next = opts.length ? this.rng.pick(opts) : c.from;
    c.from = c.to;
    c.to = next;
    this.orient(c);
  }

  /**
   * Avance les voitures. Renvoie la voiture qui touche Koffi (s'il y en a une)
   * et celles qui klaxonnent à ce pas.
   */
  update(dt: number, koffi: { x: number; z: number; radius: number }): { hit: Car | null; honks: Car[] } {
    this.t += dt;
    const honks: Car[] = [];
    let hit: Car | null = null;
    const green = this.green;
    for (const c of this.cars) {
      const [tx, tz] = this.lanePoint(c.to, c.from, c.to);
      const vx = tx - c.x;
      const vz = tz - c.z;
      const d = Math.hypot(vx, vz);
      const fx = Math.sin(c.heading);
      const fz = Math.cos(c.heading);

      // Vitesse voulue : feu rouge, voiture de devant, Koffi devant.
      let want = CAR_SPEED;
      // Carrefour sur la case visée ou juste après : on s'arrête avant (la chaussée fait 3 cases).
      const ahead = 2 * c.to - c.from;
      const toCross = this.crossing[c.to] ? d : ahead >= 0 && ahead < this.crossing.length && this.crossing[ahead] ? d + CELL : -1;
      if (toCross >= 0 && c.axis !== green) {
        const stopAt = toCross - CELL * 1.8;
        if (stopAt > -0.5) want = Math.min(want, Math.max(0, stopAt) * 1.6);
      }
      for (const o of this.cars) {
        if (o === c) continue;
        const ox = o.x - c.x;
        const oz = o.z - c.z;
        const along = ox * fx + oz * fz;
        const side = Math.abs(ox * fz - oz * fx);
        if (along > 0 && along < 9 && side < 1.3) want = Math.min(want, Math.max(0, along - 4.5) * 1.5);
      }
      const kx = koffi.x - c.x;
      const kz = koffi.z - c.z;
      const kAlong = kx * fx + kz * fz;
      const kSide = Math.abs(kx * fz - kz * fx);
      const before = c.blockedByKoffi;
      c.blockedByKoffi = kAlong > 0 && kAlong < 8 && kSide < 1.5;
      if (c.blockedByKoffi) {
        want = Math.min(want, Math.max(0, kAlong - 2.6) * 1.4);
        if (!before && !c.honked && c.speed > 2) {
          c.honked = true;
          honks.push(c);
        }
      } else if (c.speed > 4) c.honked = false;

      c.speed = want < c.speed ? Math.max(want, c.speed - BRAKE * dt) : Math.min(want, c.speed + ACCEL * dt);
      const step = c.speed * dt;
      if (d <= Math.max(step, 0.25)) {
        this.advance(c);
      } else {
        c.x += (vx / d) * step;
        c.z += (vz / d) * step;
        // Le cap suit doucement la direction (virages arrondis).
        const h = Math.atan2(vx, vz);
        let dh = h - c.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        c.heading += dh * Math.min(1, dt * 6);
      }

      // Contact : la carrosserie (2 m x 4 m environ) touche Koffi.
      if (!hit && c.speed > 1.5) {
        const a = kx * fx + kz * fz;
        const s = kx * fz - kz * fx;
        if (Math.abs(a) < 2.1 + koffi.radius && Math.abs(s) < 0.95 + koffi.radius) hit = c;
      }
    }
    if (hit) hit.speed = 0;
    return { hit, honks };
  }
}
