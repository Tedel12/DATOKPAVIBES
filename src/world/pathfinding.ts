// A* sur la grille (8 directions, sans couper les coins). Pas de Three.js.
import { CELL, GRID, idx, inside, isWalkableCell } from './grid';

export interface PathOptions {
  /** Interdit les ruelles d'une case (vélo, moto). */
  noRuelles?: boolean;
}

const STEPS: readonly [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

/** Petite file de priorité (tas binaire). */
class Heap {
  private items: number[] = [];
  private prio: number[] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: number, p: number): void {
    const a = this.items, q = this.prio;
    let i = a.length;
    a.push(item);
    q.push(p);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (q[parent] <= q[i]) break;
      [a[i], a[parent]] = [a[parent], a[i]];
      [q[i], q[parent]] = [q[parent], q[i]];
      i = parent;
    }
  }
  pop(): number {
    const a = this.items, q = this.prio;
    const top = a[0];
    const lastA = a.pop()!, lastQ = q.pop()!;
    if (a.length) {
      a[0] = lastA;
      q[0] = lastQ;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && q[l] < q[m]) m = l;
        if (r < a.length && q[r] < q[m]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        [q[i], q[m]] = [q[m], q[i]];
        i = m;
      }
    }
    return top;
  }
}

export interface PathResult {
  cells: number[];
  /** Longueur en mètres. */
  length: number;
}

export function findPath(
  cells: Uint8Array,
  lane: Uint8Array,
  from: number,
  to: number,
  opts: PathOptions = {},
): PathResult | null {
  const ok = (i: number): boolean =>
    isWalkableCell(cells[i]) && !(opts.noRuelles && lane[i] === 1) || i === to || i === from;
  const g = new Float32Array(GRID * GRID).fill(Infinity);
  const came = new Int32Array(GRID * GRID).fill(-1);
  const tx = to % GRID, ty = (to / GRID) | 0;
  const h = (i: number): number => {
    const dx = Math.abs((i % GRID) - tx), dy = Math.abs(((i / GRID) | 0) - ty);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  const open = new Heap();
  g[from] = 0;
  open.push(from, h(from));
  while (open.size) {
    const i = open.pop();
    if (i === to) break;
    const x = i % GRID, y = (i / GRID) | 0;
    for (const [dx, dy, cost] of STEPS) {
      const nx = x + dx, ny = y + dy;
      if (!inside(nx, ny)) continue;
      const j = idx(nx, ny);
      if (!ok(j)) continue;
      if (dx && dy && (!ok(idx(x + dx, y)) || !ok(idx(x, y + dy)))) continue;
      const ng = g[i] + cost;
      if (ng < g[j]) {
        g[j] = ng;
        came[j] = i;
        open.push(j, ng + h(j));
      }
    }
  }
  if (!isFinite(g[to])) return null;
  const path: number[] = [];
  for (let c = to; c !== -1; c = came[c]) path.push(c);
  path.reverse();
  return { cells: path, length: g[to] * CELL };
}

/**
 * Champ de distances (mètres) depuis une case vers toutes les autres (Dijkstra 8 directions).
 * Sert aux chronos des commandes et au choix de l'étal le plus proche.
 */
export function distanceField(cells: Uint8Array, lane: Uint8Array, from: number, opts: PathOptions = {}): Float32Array {
  const dist = new Float32Array(GRID * GRID).fill(Infinity);
  const ok = (i: number): boolean => isWalkableCell(cells[i]) && !(opts.noRuelles && lane[i] === 1);
  const open = new Heap();
  dist[from] = 0;
  open.push(from, 0);
  while (open.size) {
    const i = open.pop();
    const x = i % GRID, y = (i / GRID) | 0;
    for (const [dx, dy, cost] of STEPS) {
      const nx = x + dx, ny = y + dy;
      if (!inside(nx, ny)) continue;
      const j = idx(nx, ny);
      if (!ok(j)) continue;
      if (dx && dy && (!ok(idx(x + dx, y)) || !ok(idx(x, y + dy)))) continue;
      const nd = dist[i] + cost * CELL;
      if (nd < dist[j]) {
        dist[j] = nd;
        open.push(j, nd);
      }
    }
  }
  return dist;
}
