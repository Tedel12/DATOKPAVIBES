// Génération du marché (section 4 du cahier des charges). Pas de Three.js ici.
import { mulberry32, type Rng } from '../core/rng';
import { ITEMS, ZONES, type ExitId, type ZoneId } from './catalog';
import { Cell, DIRS, GRID, idx, inside, isWalkableCell, type Lane } from './grid';

export interface Stall {
  x: number;
  y: number;
  zone: ZoneId;
  /** Articles vendus (vide pour un étal de réserve, sans accès). */
  items: string[];
  /** Direction (index dans DIRS) vers l'allée qu'il regarde, -1 si aucune. */
  face: number;
}

export interface ExitPoint {
  id: ExitId;
  /** Case centrale de la sortie, sur le bord. */
  x: number;
  y: number;
  /** Direction (index DIRS) vers l'intérieur du marché. */
  inward: number;
  cells: number[];
}

export interface Artery {
  axis: 'x' | 'y';
  /** Première colonne (axis x = artère verticale) ou ligne de l'artère, largeur 3. */
  at: number;
}

export interface Market {
  seed: number;
  cells: Uint8Array;
  lane: Uint8Array;
  /** Index de zone (ordre de ZONES) par case. */
  zone: Uint8Array;
  stalls: Stall[];
  /** Index de l'étal par case, -1 sinon. */
  stallAt: Int32Array;
  exits: ExitPoint[];
  arteries: Artery[];
  /** Cases d'allée couvertes d'une bâche à 3 m. */
  overhead: number[];
  start: { x: number; y: number };
  /** Flaques (mètres) : centre et rayon. */
  puddles: { x: number; z: number; r: number }[];
  /** Étals des vendeuses insistantes. */
  pushy: number[];
  /** Trajets aller-retour des porteuses : paires de cases d'allée éloignées. */
  porteuseRoutes: [number, number][];
  attempts: number;
}

const N = GRID * GRID;

/** Génère un marché. Même graine = même marché. */
export function generateMarket(seed: number): Market {
  const rng = mulberry32(seed);
  for (let attempt = 1; attempt <= 20; attempt++) {
    const m = tryGenerate(rng, seed);
    if (m && isConnected(m.cells)) {
      m.attempts = attempt;
      return m;
    }
  }
  throw new Error(`Impossible de générer un marché relié (graine ${seed})`);
}

function tryGenerate(rng: Rng, seed: number): Market | null {
  const cells = new Uint8Array(N).fill(Cell.Stall);
  const lane = new Uint8Array(N);
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++)
      if (x === 0 || y === 0 || x === GRID - 1 || y === GRID - 1) cells[idx(x, y)] = Cell.Wall;

  const carve = (x: number, y: number, w: Lane): void => {
    if (x <= 0 || y <= 0 || x >= GRID - 1 || y >= GRID - 1) return;
    const i = idx(x, y);
    cells[i] = Cell.Alley;
    if (w > lane[i]) lane[i] = w;
  };
  const carveLine = (axis: 'x' | 'y', at: number, w: Lane): void => {
    for (let k = 0; k < w; k++)
      for (let t = 1; t < GRID - 1; t++) {
        if (axis === 'x') carve(at + k, t, w);
        else carve(t, at + k, w);
      }
  };

  // 1. Grandes artères (3 cases), les seules où passent les zems.
  const arteries: Artery[] = [
    { axis: 'x', at: rng.int(10, 26) },
    { axis: 'y', at: rng.int(10, 26) },
  ];
  if (rng.chance(0.6)) {
    const axis = rng.chance(0.5) ? 'x' : 'y';
    const other = arteries.find((a) => a.axis === axis)!.at;
    const options: number[] = [];
    for (let p = 4; p <= GRID - 8; p++) if (Math.abs(p - other) >= 10) options.push(p);
    if (options.length) arteries.push({ axis, at: rng.pick(options) });
  }
  for (const a of arteries) carveLine(a.axis, a.at, 3);

  // 2. Allées (2 cases) et ruelles (1 case) qui découpent le reste en blocs.
  const ruelles: { axis: 'x' | 'y'; at: number }[] = [];
  for (const axis of ['x', 'y'] as const) {
    const busy = arteries.filter((a) => a.axis === axis).map((a) => a.at);
    let p = 1;
    for (;;) {
      p += rng.int(3, 4);
      if (p >= GRID - 4) break;
      const w: Lane = rng.chance(0.45) ? 2 : 1;
      // Pas de voie collée à une artère : on la saute.
      if (busy.some((b) => p + w >= b - 1 && p <= b + 3)) {
        p = Math.max(p, ...busy.filter((b) => p + w >= b - 1 && p <= b + 3).map((b) => b + 3));
        continue;
      }
      carveLine(axis, p, w);
      if (w === 1) ruelles.push({ axis, at: p });
      p += w;
    }
  }

  // Bouche quelques tronçons de ruelles pour faire un vrai dédale, sans casser la connexion.
  for (let k = 0; k < 40 && ruelles.length; k++) {
    const r = rng.pick(ruelles);
    const t = rng.int(2, GRID - 3);
    const [x, y] = r.axis === 'x' ? [r.at, t] : [t, r.at];
    const i = idx(x, y);
    if (cells[i] !== Cell.Alley || lane[i] !== 1) continue;
    cells[i] = Cell.Stall;
    if (!isConnected(cells)) cells[i] = Cell.Alley;
    else lane[i] = 0;
  }

  // 3. Cinq zones contiguës (régions de Voronoï autour de cinq graines).
  const seeds = rng.shuffle([
    [10, 10],
    [29, 10],
    [10, 29],
    [29, 29],
    [20, 20],
  ]).map(([x, y]) => [x + rng.int(-3, 3), y + rng.int(-3, 3)]);
  const zone = new Uint8Array(N);
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      let best = 0;
      let bd = Infinity;
      seeds.forEach(([sx, sy], z) => {
        const d = (x - sx) ** 2 + (y - sy) ** 2;
        if (d < bd) {
          bd = d;
          best = z;
        }
      });
      zone[idx(x, y)] = best;
    }

  // 5. Sorties : aux bouts des artères, une par côté si possible.
  type End = { x: number; y: number; inward: number; side: number; cells: number[] };
  const ends: End[] = [];
  for (const a of arteries) {
    if (a.axis === 'x') {
      ends.push({ x: a.at + 1, y: 0, inward: 1, side: 0, cells: [0, 1, 2].map((k) => idx(a.at + k, 0)) });
      ends.push({ x: a.at + 1, y: GRID - 1, inward: 3, side: 1, cells: [0, 1, 2].map((k) => idx(a.at + k, GRID - 1)) });
    } else {
      ends.push({ x: 0, y: a.at + 1, inward: 0, side: 2, cells: [0, 1, 2].map((k) => idx(0, a.at + k)) });
      ends.push({ x: GRID - 1, y: a.at + 1, inward: 2, side: 3, cells: [0, 1, 2].map((k) => idx(GRID - 1, a.at + k)) });
    }
  }
  rng.shuffle(ends);
  const chosen: End[] = [];
  for (const e of ends) if (!chosen.some((c) => c.side === e.side)) chosen.push(e);
  for (const e of ends) if (chosen.length < 4 && !chosen.includes(e)) chosen.push(e);
  const ids = rng.shuffle<ExitId>(['taxis', 'parking', 'lagune', 'rue']);
  const exits: ExitPoint[] = chosen.slice(0, 4).map((e, k) => {
    for (const c of e.cells) {
      cells[c] = Cell.Exit;
      lane[c] = 3;
    }
    return { id: ids[k], x: e.x, y: e.y, inward: e.inward, cells: e.cells };
  });

  // 4. Étals le long des allées, avec les articles de leur zone.
  const stalls: Stall[] = [];
  const stallAt = new Int32Array(N).fill(-1);
  for (let y = 1; y < GRID - 1; y++)
    for (let x = 1; x < GRID - 1; x++) {
      const i = idx(x, y);
      if (cells[i] !== Cell.Stall) continue;
      let face = -1;
      let bestLane = 0;
      DIRS.forEach(([dx, dy], d) => {
        const j = idx(x + dx, y + dy);
        if (isWalkableCell(cells[j]) && lane[j] > bestLane) {
          bestLane = lane[j];
          face = d;
        }
      });
      stallAt[i] = stalls.length;
      stalls.push({ x, y, zone: ZONES[zone[i]].id, items: [], face });
    }
  for (const z of ZONES) {
    const zoneItems = ITEMS.filter((it) => it.zone === z.id).map((it) => it.id);
    const front = rng.shuffle(stalls.filter((s) => s.zone === z.id && s.face >= 0));
    if (front.length < zoneItems.length * 3) return null;
    let k = 0;
    for (const s of front) {
      const n = rng.chance(0.4) ? 2 : 1;
      for (let j = 0; j < n; j++) {
        const it = zoneItems[k++ % zoneItems.length];
        if (!s.items.includes(it)) s.items.push(it);
      }
    }
  }

  // Bâches au-dessus des allées et ruelles, par plaques (pas sur les artères).
  const overhead: number[] = [];
  const patch = new Uint8Array(100).map(() => (rng.chance(0.45) ? 1 : 0));
  for (let y = 1; y < GRID - 1; y++)
    for (let x = 1; x < GRID - 1; x++) {
      const i = idx(x, y);
      if (cells[i] === Cell.Alley && lane[i] < 3 && patch[Math.floor(y / 4) * 10 + Math.floor(x / 4)])
        overhead.push(i);
    }

  // Départ : l'entrée principale (première sortie), deux cases vers l'intérieur.
  const e0 = exits[0];
  const [dx, dy] = DIRS[e0.inward];
  const start = { x: e0.x + dx * 2, y: e0.y + dy * 2 };

  // 7. Flaques (plus nombreuses dans deux « coins humides »), vendeuses insistantes, porteuses.
  const alleyCells: number[] = [];
  for (let i = 0; i < N; i++) if (cells[i] === Cell.Alley) alleyCells.push(i);
  const startIdx = idx(start.x, start.y);
  const wet = [rng.pick(alleyCells), rng.pick(alleyCells)];
  const puddles: Market['puddles'] = [];
  for (let k = 0; k < 60 && puddles.length < 16; k++) {
    const c = rng.pick(alleyCells);
    const cx = c % GRID;
    const cy = (c / GRID) | 0;
    const nearWet = wet.some((w) => Math.abs((w % GRID) - cx) + Math.abs(((w / GRID) | 0) - cy) < 7);
    if (!nearWet && !rng.chance(0.35)) continue;
    if (Math.abs(cx - start.x) + Math.abs(cy - start.y) < 4) continue;
    const x = (cx - GRID / 2 + 0.5) * 2 + (rng.next() - 0.5) * 0.8;
    const z = (cy - GRID / 2 + 0.5) * 2 + (rng.next() - 0.5) * 0.8;
    if (puddles.some((p) => Math.hypot(p.x - x, p.z - z) < 3)) continue;
    puddles.push({ x, z, r: 0.6 + rng.next() * 0.5 });
  }
  const pushy: number[] = [];
  const fronts = rng.shuffle(stalls.map((_, k) => k).filter((k) => stalls[k].face >= 0 && stalls[k].items.length));
  for (const k of fronts) {
    if (pushy.length >= 8) break;
    const s = stalls[k];
    if (Math.abs(s.x - start.x) + Math.abs(s.y - start.y) < 6) continue;
    if (pushy.some((j) => Math.abs(stalls[j].x - s.x) + Math.abs(stalls[j].y - s.y) < 8)) continue;
    pushy.push(k);
  }
  const porteuseRoutes: [number, number][] = [];
  for (let k = 0; k < 40 && porteuseRoutes.length < 6; k++) {
    const a = rng.pick(alleyCells);
    const b = rng.pick(alleyCells);
    if (a === startIdx || Math.abs((a % GRID) - (b % GRID)) + Math.abs(((a / GRID) | 0) - ((b / GRID) | 0)) < 14) continue;
    porteuseRoutes.push([a, b]);
  }

  return { seed, cells, lane, zone, stalls, stallAt, exits, arteries, overhead, start, puddles, pushy, porteuseRoutes, attempts: 0 };
}

/** Parcours en largeur : toutes les cases praticables sont-elles reliées ? */
export function isConnected(cells: Uint8Array): boolean {
  let first = -1;
  let total = 0;
  for (let i = 0; i < N; i++)
    if (isWalkableCell(cells[i])) {
      total++;
      if (first < 0) first = i;
    }
  if (first < 0) return false;
  const seen = new Uint8Array(N);
  const queue = [first];
  seen[first] = 1;
  let count = 0;
  while (queue.length) {
    const i = queue.pop()!;
    count++;
    const x = i % GRID;
    const y = (i / GRID) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inside(nx, ny)) continue;
      const j = idx(nx, ny);
      if (!seen[j] && isWalkableCell(cells[j])) {
        seen[j] = 1;
        queue.push(j);
      }
    }
  }
  return count === total;
}
