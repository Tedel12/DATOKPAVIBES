// Commandes : génération, chrono calculé par le plus court chemin (section 2). Pas de Three.js.
import type { Rng } from '../core/rng';
import { ITEMS, ITEM_BY_ID } from '../world/catalog';
import { STREETS, type Market, type Stall } from '../world/generator';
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
  /** Index de la porte de la cliente (Market.doors). */
  door: number;
  /** Adresse affichée : « 12, Rue des Cocotiers ». */
  address: string;
  /** Commande reçue par téléphone (pourboire majoré). */
  phone: boolean;
  /** Prix des articles, avancé par Koffi et remboursé à la livraison. */
  cost: number;
  limit: number;
  left: number;
}

/** Majoration du pourboire des commandes acceptées au téléphone. */
export const PHONE_BONUS = 1.3;
/** Distance (m) à la porte pour livrer. */
export const DELIVER_RADIUS = 2.6;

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

/** Case de trottoir devant la porte d'une cliente. */
export function doorCell(m: Market, door: number): number {
  const d = m.doors[door];
  return idx(d.x, d.y);
}

/** Cases juste devant chaque portail, côté ville : on y est sorti du marché. */
export function exitCells(m: Market): number[] {
  return m.exits.map((e) => {
    const [dx, dy] = DIRS[e.inward];
    return idx(e.x - dx, e.y - dy);
  });
}

/** Point (m) où attend la cliente : sur le trottoir, contre sa porte. */
export function doorPoint(m: Market, door: number): { x: number; z: number } {
  const d = m.doors[door];
  const [dx, dy] = DIRS[d.face];
  return { x: d.x * CELL - HALF + CELL / 2 + dx * 0.45, z: d.y * CELL - HALF + CELL / 2 + dy * 0.45 };
}

export function addressOf(m: Market, door: number): string {
  const d = m.doors[door];
  return `${d.number}, ${d.street}`;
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
 * Longueur (m) du plus court trajet trouvé qui passe par un étal de chaque article puis la porte de la cliente.
 * Pour chaque ordre des articles, on prend l'étal le plus proche à chaque étape ; on garde le meilleur.
 */
export function orderPathLength(m: Market, dc: DistanceCache, from: number, items: string[], door: number): number {
  const target = doorCell(m, door);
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

/** Prix total d'une liste d'articles. */
export const itemsCost = (items: string[]): number => items.reduce((n, i) => n + ITEM_BY_ID[i].price, 0);

/**
 * Tire une nouvelle commande. Les articles tiennent dans le budget de Koffi (cash) ;
 * en début de soirée, les clientes habitent le boulevard qui borde le marché.
 */
export function makeOrder(
  id: number,
  rng: Rng,
  m: Market,
  dc: DistanceCache,
  from: number,
  evening: number,
  capacity: number,
  speed: number,
  cash = Infinity,
  phone = false,
): Order {
  const maxN = Math.min(capacity, evening < 0.25 ? 2 : evening < 0.6 ? 3 : 4);
  const n = rng.int(1, maxN);
  const pool = rng.shuffle(ITEMS.map((i) => i.id));
  const items: string[] = [];
  let cost = 0;
  for (const it of pool) {
    if (items.length >= n) break;
    if (cost + ITEM_BY_ID[it].price > cash) continue;
    items.push(it);
    cost += ITEM_BY_ID[it].price;
  }
  // Fauché : la cliente demande quand même l'article le moins cher (elle avancera l'argent).
  if (!items.length) {
    const cheap = [...ITEMS].sort((a, b) => a.price - b.price)[0].id;
    items.push(cheap);
    cost = ITEM_BY_ID[cheap].price;
  }
  const near = m.doors.map((_, k) => k).filter((k) => m.doors[k].street === STREETS[0] && k !== m.home);
  let door = evening < 0.3 && near.length ? rng.pick(near) : rng.int(0, m.doors.length - 1);
  // Jamais chez Koffi.
  if (door === m.home) door = (door + 1) % m.doors.length;
  const len = orderPathLength(m, dc, from, items, door);
  // Les commandes par téléphone laissent un peu plus de marge (on vient de l'appeler).
  const limit = Math.round(orderTimeLimit(len, speed, evening) + (phone ? 6 : 0));
  return { id, client: rng.pick(CLIENTS), items: items.map((i) => ({ id: i, picked: false })), door, address: addressOf(m, door), phone, cost, limit, left: limit };
}
