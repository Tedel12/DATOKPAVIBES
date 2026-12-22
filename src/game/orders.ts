// Commandes : génération, chrono calculé par le plus court chemin (section 2). Pas de Three.js.
import type { Rng } from '../core/rng';
import { ITEMS, type ExitId } from '../world/catalog';
import type { Market, Stall } from '../world/generator';
import { CELL, DIRS, HALF, idx } from '../world/grid';
import { distanceField, type PathOptions } from '../world/pathfinding';

export const CLIENTS = [
  'Afiavi', 'Rosine', 'Gisèle', 'Nadège', 'Pélagie', 'Edwige', 'Fifamè', 'Sènami', 'Mahougnon',
  'Ayaba', 'Dossi', 'Romaine', 'Bénédicte', 'Euphrasie', 'Clémence', 'Houéfa', 'Mireille', 'Aïcha',
];

export interface OrderItem {
  id: string;
  picked: boolean;
}

export interface Order {
  id: number;
  client: string;
  items: OrderItem[];
  exit: ExitId;
  limit: number;
  left: number;
}

/** Case d'allée devant un étal (là où Koffi se tient pour acheter). */
export function accessCell(s: Stall): number {
  const [dx, dy] = DIRS[s.face];
  return idx(s.x + dx, s.y + dy);
}

/** Point de ramassage (mètres) : bord de l'étal côté allée, un peu dans l'allée. */
export function pickupPoint(s: Stall): { x: number; z: number } {
  const [dx, dy] = DIRS[s.face];
  return {
    x: s.x * CELL - HALF + CELL / 2 + dx * (CELL / 2 + 0.55),
    z: s.y * CELL - HALF + CELL / 2 + dy * (CELL / 2 + 0.55),
  };
}

/** Case de livraison d'une sortie : la case centrale, une case vers l'intérieur. */
export function exitCell(m: Market, id: ExitId): number {
  const e = m.exits.find((x) => x.id === id)!;
  const [dx, dy] = DIRS[e.inward];
  return idx(e.x + dx, e.y + dy);
}

/** Cache de champs de distances pour un marché. */
export class DistanceCache {
  private cache = new Map<number, Float32Array>();
  constructor(
    private m: Market,
    private opts: PathOptions = {},
  ) {}
  from(cell: number): Float32Array {
    let f = this.cache.get(cell);
    if (!f) {
      f = distanceField(this.m.cells, this.m.lane, cell, this.opts);
      if (this.cache.size > 64) this.cache.clear();
      this.cache.set(cell, f);
    }
    return f;
  }
}

function permutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr];
  return arr.flatMap((x, i) => permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).map((p) => [x, ...p]));
}

/**
 * Longueur (m) du plus court trajet trouvé qui passe par un étal de chaque article puis la sortie.
 * Pour chaque ordre des articles, on prend l'étal le plus proche à chaque étape ; on garde le meilleur.
 */
export function orderPathLength(m: Market, dc: DistanceCache, from: number, items: string[], exit: ExitId): number {
  const target = exitCell(m, exit);
  let best = Infinity;
  for (const perm of permutations(items)) {
    let cur = from;
    let total = 0;
    for (const it of perm) {
      const f = dc.from(cur);
      let bd = Infinity;
      let bc = -1;
      for (const s of m.stalls) {
        if (s.face < 0 || !s.items.includes(it)) continue;
        const a = accessCell(s);
        if (f[a] < bd) {
          bd = f[a];
          bc = a;
        }
      }
      total += bd;
      cur = bc;
      if (!isFinite(total)) break;
    }
    total += dc.from(cur)[target];
    best = Math.min(best, total);
  }
  return best;
}

/** Multiplicateur de chrono : 1,6 en début de soirée → 1,25 à la fin. */
export const timeMultiplier = (evening: number): number => 1.6 - 0.35 * evening;

export function orderTimeLimit(pathLength: number, speed: number, evening: number): number {
  return (pathLength / speed) * timeMultiplier(evening) + 8;
}

/** Tire une nouvelle commande. */
export function makeOrder(id: number, rng: Rng, m: Market, dc: DistanceCache, from: number, evening: number, capacity: number, speed: number): Order {
  const maxN = Math.min(capacity, evening < 0.25 ? 2 : evening < 0.6 ? 3 : 4);
  const n = rng.int(1, maxN);
  const items = rng.shuffle(ITEMS.map((i) => i.id)).slice(0, n);
  const exit = rng.pick(m.exits).id;
  const len = orderPathLength(m, dc, from, items, exit);
  const limit = Math.round(orderTimeLimit(len, speed, evening));
  return { id, client: rng.pick(CLIENTS), items: items.map((i) => ({ id: i, picked: false })), exit, limit, left: limit };
}
