// Génération du monde (section 4 du cahier des charges, étendue à la ville). Pas de Three.js.
// 1) le marché est généré sur une grille locale MARKET x MARKET, 2) il est posé au centre du monde,
// 3) la ville est tracée autour : boulevard, avenues, rues, trottoirs, immeubles, portes des clientes.
import { mulberry32, type Rng } from '../core/rng';
import { ITEMS, ZONES, type ExitId, type ZoneId } from './catalog';
import { CELL, Cell, DIRS, GRID, MARKET, MO, idx, inMarket, inside, isWalkableCell, type Lane } from './grid';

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
  /** Case centrale du portail, sur le bord extérieur du marché. */
  x: number;
  y: number;
  /** Direction (index DIRS) vers l'intérieur du marché. */
  inward: number;
  cells: number[];
}

export interface Artery {
  axis: 'x' | 'y';
  /** Première colonne (axis x = artère verticale) ou ligne de l'artère (monde), largeur 3. */
  at: number;
}

/** Porte d'une maison en ville, où attend une cliente. */
export interface Door {
  /** Case de trottoir devant la porte. */
  x: number;
  y: number;
  /** Direction (DIRS) du trottoir vers la façade. */
  face: number;
  street: string;
  number: number;
}

/** Immeuble posé le long d'une rue : centre (m), orientation (face vers la rue), taille en cases. */
export interface Building {
  x: number;
  z: number;
  rot: number;
  size: number;
  tall: boolean;
}

export interface Market {
  seed: number;
  cells: Uint8Array;
  lane: Uint8Array;
  /** Index de zone (ordre de ZONES) par case (marché seulement). */
  zone: Uint8Array;
  stalls: Stall[];
  stallAt: Int32Array;
  exits: ExitPoint[];
  arteries: Artery[];
  overhead: number[];
  start: { x: number; y: number };
  puddles: { x: number; z: number; r: number }[];
  pushy: number[];
  porteuseRoutes: [number, number][];
  // ---- Ville ----
  /** Cases au milieu des chaussées : le réseau suivi par les voitures. */
  roadCenter: Uint8Array;
  /** Carrefours (cases centrales) où se tient un policier. */
  crossings: number[];
  doors: Door[];
  /** Porte de la maison de Koffi (début de partie), jamais livrée. */
  home: number;
  buildings: Building[];
  /** Cases d'immeuble non couvertes par un immeuble : petits bâtiments de remplissage. */
  fillers: number[];
  /** Index du nom de rue (STREETS) par case de route, 255 sinon. */
  streetOf: Uint8Array;
  attempts: number;
}

export const STREETS = [
  'Boulevard du Marché',
  'Avenue des Palmiers',
  'Rue des Cocotiers',
  'Rue des Pêcheurs',
  'Rue de la Lagune',
  'Rue des Tisserands',
  'Rue des Manguiers',
  'Rue de la Gare',
];

const N = GRID * GRID;
const M = MARKET;

/** Génère le monde. Même graine = même monde. */
export function generateMarket(seed: number): Market {
  const rng = mulberry32(seed);
  for (let attempt = 1; attempt <= 20; attempt++) {
    const local = tryMarket(rng);
    if (!local) continue;
    const w = buildWorld(local, rng, seed);
    if (isConnected(w.cells)) {
      w.attempts = attempt;
      return w;
    }
  }
  throw new Error(`Impossible de générer un monde relié (graine ${seed})`);
}

// ---------------------------------------------------------------------------
// Marché (coordonnées locales 0..M-1)
// ---------------------------------------------------------------------------

interface LocalMarket {
  cells: Uint8Array;
  lane: Uint8Array;
  zone: Uint8Array;
  stalls: Stall[];
  exits: ExitPoint[];
  arteries: Artery[];
  overhead: number[];
  start: { x: number; y: number };
  puddles: { x: number; y: number; r: number }[];
  pushy: number[];
  porteuseRoutes: [number, number][];
}

const L = (x: number, y: number): number => y * M + x;

function tryMarket(rng: Rng): LocalMarket | null {
  const cells = new Uint8Array(M * M).fill(Cell.Stall);
  const lane = new Uint8Array(M * M);
  // Murs du marché sur 2 cases d'épaisseur : les façades y tiennent entières.
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++) if (x < 2 || y < 2 || x >= M - 2 || y >= M - 2) cells[L(x, y)] = Cell.Wall;

  const carve = (x: number, y: number, w: Lane): void => {
    if (x < 2 || y < 2 || x >= M - 2 || y >= M - 2) return;
    const i = L(x, y);
    cells[i] = Cell.Alley;
    if (w > lane[i]) lane[i] = w;
  };
  const carveLine = (axis: 'x' | 'y', at: number, w: Lane): void => {
    for (let k = 0; k < w; k++)
      for (let t = 2; t < M - 2; t++) {
        if (axis === 'x') carve(at + k, t, w);
        else carve(t, at + k, w);
      }
  };

  // 1. Grandes artères (3 cases), les seules où passent les zems.
  const arteries: Artery[] = [
    { axis: 'x', at: rng.int(14, 38) },
    { axis: 'y', at: rng.int(14, 38) },
  ];
  if (rng.chance(0.8)) {
    const axis = rng.chance(0.5) ? 'x' : 'y';
    const other = arteries.find((a) => a.axis === axis)!.at;
    const options: number[] = [];
    for (let p = 6; p <= M - 9; p++) if (Math.abs(p - other) >= 12) options.push(p);
    if (options.length) arteries.push({ axis, at: rng.pick(options) });
  }
  for (const a of arteries) carveLine(a.axis, a.at, 3);

  // 2. Allées (2 cases) et ruelles (1 case) qui découpent le reste en blocs.
  const ruelles: { axis: 'x' | 'y'; at: number }[] = [];
  for (const axis of ['x', 'y'] as const) {
    const busy = arteries.filter((a) => a.axis === axis).map((a) => a.at);
    let p = 2;
    for (;;) {
      p += rng.int(3, 4);
      if (p >= M - 5) break;
      const w: Lane = rng.chance(0.45) ? 2 : 1;
      if (busy.some((b) => p + w >= b - 1 && p <= b + 3)) {
        p = Math.max(p, ...busy.filter((b) => p + w >= b - 1 && p <= b + 3).map((b) => b + 3));
        continue;
      }
      carveLine(axis, p, w);
      if (w === 1) ruelles.push({ axis, at: p });
      p += w;
    }
  }

  // Bouche des tronçons de ruelles pour un vrai dédale, sans casser la connexion.
  for (let k = 0; k < 70 && ruelles.length; k++) {
    const r = rng.pick(ruelles);
    const t = rng.int(3, M - 4);
    const [x, y] = r.axis === 'x' ? [r.at, t] : [t, r.at];
    const i = L(x, y);
    if (cells[i] !== Cell.Alley || lane[i] !== 1) continue;
    cells[i] = Cell.Stall;
    if (!isConnectedLocal(cells)) cells[i] = Cell.Alley;
    else lane[i] = 0;
  }

  // 3. Cinq zones contiguës (régions de Voronoï).
  const k = M / 40;
  const seeds = rng
    .shuffle([
      [10, 10],
      [29, 10],
      [10, 29],
      [29, 29],
      [20, 20],
    ])
    .map(([x, y]) => [x * k + rng.int(-4, 4), y * k + rng.int(-4, 4)]);
  const zone = new Uint8Array(M * M);
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++) {
      let best = 0;
      let bd = Infinity;
      seeds.forEach(([sx, sy], z) => {
        const d = (x - sx) ** 2 + (y - sy) ** 2;
        if (d < bd) {
          bd = d;
          best = z;
        }
      });
      zone[L(x, y)] = best;
    }

  // 5. Portails : aux bouts des artères, un par côté si possible (les 2 rangées de mur s'ouvrent).
  type End = { x: number; y: number; inward: number; side: number; cells: number[] };
  const ends: End[] = [];
  for (const a of arteries) {
    const span = [0, 1, 2];
    if (a.axis === 'x') {
      ends.push({ x: a.at + 1, y: 0, inward: 1, side: 0, cells: span.flatMap((q) => [L(a.at + q, 0), L(a.at + q, 1)]) });
      ends.push({ x: a.at + 1, y: M - 1, inward: 3, side: 1, cells: span.flatMap((q) => [L(a.at + q, M - 1), L(a.at + q, M - 2)]) });
    } else {
      ends.push({ x: 0, y: a.at + 1, inward: 0, side: 2, cells: span.flatMap((q) => [L(0, a.at + q), L(1, a.at + q)]) });
      ends.push({ x: M - 1, y: a.at + 1, inward: 2, side: 3, cells: span.flatMap((q) => [L(M - 1, a.at + q), L(M - 2, a.at + q)]) });
    }
  }
  rng.shuffle(ends);
  const chosen: End[] = [];
  for (const e of ends) if (!chosen.some((c) => c.side === e.side)) chosen.push(e);
  for (const e of ends) if (chosen.length < 4 && !chosen.includes(e)) chosen.push(e);
  const ids = rng.shuffle<ExitId>(['taxis', 'parking', 'lagune', 'rue']);
  const exits: ExitPoint[] = chosen.slice(0, 4).map((e, q) => {
    for (const c of e.cells) {
      cells[c] = Cell.Exit;
      lane[c] = 3;
    }
    return { id: ids[q], x: e.x, y: e.y, inward: e.inward, cells: e.cells };
  });

  // 4. Étals le long des allées, avec les articles de leur zone.
  const stalls: Stall[] = [];
  for (let y = 2; y < M - 2; y++)
    for (let x = 2; x < M - 2; x++) {
      const i = L(x, y);
      if (cells[i] !== Cell.Stall) continue;
      let face = -1;
      let bestLane = 0;
      DIRS.forEach(([dx, dy], d) => {
        const j = L(x + dx, y + dy);
        if (isWalkableCell(cells[j]) && lane[j] > bestLane) {
          bestLane = lane[j];
          face = d;
        }
      });
      stalls.push({ x, y, zone: ZONES[zone[i]].id, items: [], face });
    }
  for (const z of ZONES) {
    const zoneItems = ITEMS.filter((it) => it.zone === z.id).map((it) => it.id);
    const front = rng.shuffle(stalls.filter((s) => s.zone === z.id && s.face >= 0));
    if (front.length < zoneItems.length * 3) return null;
    let q = 0;
    for (const s of front) {
      const n = rng.chance(0.4) ? 2 : 1;
      for (let j = 0; j < n; j++) {
        const it = zoneItems[q++ % zoneItems.length];
        if (!s.items.includes(it)) s.items.push(it);
      }
    }
  }

  // Bâches au-dessus des allées et ruelles, par plaques de 4 x 4 cases.
  const overhead: number[] = [];
  const P = Math.ceil(M / 4);
  const patch = new Uint8Array(P * P).map(() => (rng.chance(0.45) ? 1 : 0));
  for (let y = 2; y < M - 2; y++)
    for (let x = 2; x < M - 2; x++) {
      const i = L(x, y);
      if (cells[i] === Cell.Alley && lane[i] < 3 && patch[Math.floor(y / 4) * P + Math.floor(x / 4)]) overhead.push(i);
    }

  // Départ : l'entrée principale (premier portail), trois cases vers l'intérieur.
  const e0 = exits[0];
  const [dx, dy] = DIRS[e0.inward];
  const start = { x: e0.x + dx * 3, y: e0.y + dy * 3 };

  // 7. Flaques, vendeuses insistantes, porteuses.
  const alleyCells: number[] = [];
  for (let i = 0; i < M * M; i++) if (cells[i] === Cell.Alley) alleyCells.push(i);
  const wet = [rng.pick(alleyCells), rng.pick(alleyCells), rng.pick(alleyCells)];
  const puddles: LocalMarket['puddles'] = [];
  for (let q = 0; q < 120 && puddles.length < 26; q++) {
    const c = rng.pick(alleyCells);
    const cx = c % M;
    const cy = (c / M) | 0;
    const nearWet = wet.some((w) => Math.abs((w % M) - cx) + Math.abs(((w / M) | 0) - cy) < 8);
    if (!nearWet && !rng.chance(0.3)) continue;
    if (Math.abs(cx - start.x) + Math.abs(cy - start.y) < 4) continue;
    if (puddles.some((p) => Math.hypot(p.x - cx, p.y - cy) < 1.6)) continue;
    puddles.push({ x: cx + (rng.next() - 0.5) * 0.4, y: cy + (rng.next() - 0.5) * 0.4, r: 0.6 + rng.next() * 0.5 });
  }
  const pushy: number[] = [];
  const fronts = rng.shuffle(stalls.map((_, q) => q).filter((q) => stalls[q].face >= 0 && stalls[q].items.length));
  for (const q of fronts) {
    if (pushy.length >= 12) break;
    const s = stalls[q];
    if (Math.abs(s.x - start.x) + Math.abs(s.y - start.y) < 6) continue;
    if (pushy.some((j) => Math.abs(stalls[j].x - s.x) + Math.abs(stalls[j].y - s.y) < 9)) continue;
    pushy.push(q);
  }
  const porteuseRoutes: [number, number][] = [];
  for (let q = 0; q < 60 && porteuseRoutes.length < 8; q++) {
    const a = rng.pick(alleyCells);
    const b = rng.pick(alleyCells);
    if (Math.abs((a % M) - (b % M)) + Math.abs(((a / M) | 0) - ((b / M) | 0)) < 18) continue;
    porteuseRoutes.push([a, b]);
  }

  return { cells, lane, zone, stalls, exits, arteries, overhead, start, puddles, pushy, porteuseRoutes };
}

function isConnectedLocal(cells: Uint8Array): boolean {
  return connected(cells, M);
}

// ---------------------------------------------------------------------------
// Monde : marché posé au centre, ville autour
// ---------------------------------------------------------------------------

/** Distance (en cases) d'une case au carré du marché (0 dedans). */
function ringDist(x: number, y: number): number {
  return Math.max(MO - x, x - (MO + M - 1), MO - y, y - (MO + M - 1), 0);
}

function buildWorld(lm: LocalMarket, rng: Rng, seed: number): Market {
  const cells = new Uint8Array(N).fill(Cell.Building);
  const lane = new Uint8Array(N);
  const zone = new Uint8Array(N);
  const W = (i: number): number => idx(MO + (i % M), MO + Math.floor(i / M));
  for (let i = 0; i < M * M; i++) {
    const w = W(i);
    cells[w] = lm.cells[i];
    lane[w] = lm.lane[i];
    zone[w] = lm.zone[i];
  }
  const stalls = lm.stalls.map((s) => ({ ...s, x: s.x + MO, y: s.y + MO }));
  const stallAt = new Int32Array(N).fill(-1);
  stalls.forEach((s, k) => (stallAt[idx(s.x, s.y)] = k));
  const arteries = lm.arteries.map((a) => ({ axis: a.axis, at: a.at + MO }));
  const exits = lm.exits.map((e) => ({ ...e, x: e.x + MO, y: e.y + MO, cells: e.cells.map(W) }));
  const toMeters = (c: number): number => (c + MO - GRID / 2 + 0.5) * CELL;

  // ---- Routes : boulevard autour du marché, avenue plus loin, rues qui prolongent les artères ----
  const streetOf = new Uint8Array(N).fill(255);
  const roadCenter = new Uint8Array(N);
  const road = (x: number, y: number, street: number, center: boolean): void => {
    if (!inside(x, y) || inMarket(x, y)) return;
    const i = idx(x, y);
    cells[i] = Cell.Road;
    lane[i] = 4;
    if (streetOf[i] === 255) streetOf[i] = street;
    if (center) roadCenter[i] = 1;
  };
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const d = ringDist(x, y);
      if (d >= 2 && d <= 4) road(x, y, 0, d === 3);
      if (d >= 13 && d <= 15) road(x, y, 1, d === 14);
    }
  // Rues : dans le prolongement de chaque artère, du boulevard jusqu'à l'avenue.
  arteries.forEach((a, k) => {
    const street = 2 + (k % (STREETS.length - 2));
    for (let q = 0; q < 3; q++)
      for (let t = 0; t < GRID; t++) {
        const [x, y] = a.axis === 'x' ? [a.at + q, t] : [t, a.at + q];
        const d = ringDist(x, y);
        if (d >= 2 && d <= 15) road(x, y, street, q === 1);
      }
  });
  // Trottoirs : toute case d'immeuble qui touche une route (ou le marché).
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const i = idx(x, y);
      if (cells[i] !== Cell.Building) continue;
      let touch = false;
      for (let dy = -1; dy <= 1 && !touch; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!inside(x + dx, y + dy)) continue;
          const j = idx(x + dx, y + dy);
          if (cells[j] === Cell.Road || (ringDist(x, y) === 1 && inMarket(x + dx, y + dy))) {
            touch = true;
            break;
          }
        }
      if (touch) {
        cells[i] = Cell.Sidewalk;
        lane[i] = 0;
      }
    }

  // Carrefours : cases centrales où un boulevard croise une rue.
  const crossings: number[] = [];
  for (let i = 0; i < N; i++) {
    if (!roadCenter[i]) continue;
    const x = i % GRID;
    const y = Math.floor(i / GRID);
    let n = 0;
    for (const [dx, dy] of DIRS) if (inside(x + dx, y + dy) && roadCenter[idx(x + dx, y + dy)]) n++;
    if (n >= 3) crossings.push(i);
  }

  // ---- Immeubles le long des trottoirs (3 x 3 cases), portes des clientes ----
  const used = new Uint8Array(N);
  const buildings: Building[] = [];
  const doors: Door[] = [];
  const front: { x: number; y: number; d: number }[] = [];
  for (let y = 1; y < GRID - 1; y++)
    for (let x = 1; x < GRID - 1; x++) {
      if (cells[idx(x, y)] !== Cell.Building) continue;
      DIRS.forEach(([dx, dy], d) => {
        if (cells[idx(x + dx, y + dy)] === Cell.Sidewalk) front.push({ x, y, d });
      });
    }
  rng.shuffle(front);
  let houseNo = 1;
  for (const size of [3, 2]) {
    for (const f of front) {
      const [dx, dy] = DIRS[f.d];
      // Le long de la façade : perpendiculaire à la direction de la rue.
      const ax = -dy;
      const ay = dx;
      const lo = -Math.floor((size - 1) / 2);
      const fp: number[] = [];
      let ok = true;
      for (let a = lo; a < lo + size && ok; a++)
        for (let b = 0; b < size; b++) {
          const x = f.x + ax * a - dx * b;
          const y = f.y + ay * a - dy * b;
          if (!inside(x, y) || cells[idx(x, y)] !== Cell.Building || used[idx(x, y)]) {
            ok = false;
            break;
          }
          fp.push(idx(x, y));
        }
      if (!ok) continue;
      for (const c of fp) used[c] = 1;
      const cx = f.x + ax * (lo + (size - 1) / 2) - dx * ((size - 1) / 2);
      const cy = f.y + ay * (lo + (size - 1) / 2) - dy * ((size - 1) / 2);
      buildings.push({
        x: (cx - GRID / 2 + 0.5) * CELL,
        z: (cy - GRID / 2 + 0.5) * CELL,
        rot: Math.atan2(dx, dy),
        size,
        tall: ringDist(f.x, f.y) >= 16 || rng.chance(0.15),
      });
      // Une porte de cliente sur les immeubles bien espacés.
      if (size === 3 && !doors.some((o) => Math.abs(o.x - (f.x + dx)) + Math.abs(o.y - (f.y + dy)) < 6)) {
        const sw = { x: f.x + dx, y: f.y + dy };
        let street = 0;
        for (let r = 1; r <= 3; r++) {
          const s = streetOf[idx(sw.x + dx * r, sw.y + dy * r)];
          if (inside(sw.x + dx * r, sw.y + dy * r) && s !== 255) {
            street = s;
            break;
          }
        }
        doors.push({ x: sw.x, y: sw.y, face: (f.d + 2) % 4, street: STREETS[street], number: houseNo++ * 2 + rng.int(0, 1) });
      }
    }
  }
  const fillers: number[] = [];
  for (let i = 0; i < N; i++) if (cells[i] === Cell.Building && !used[i]) fillers.push(i);

  const start = { x: lm.start.x + MO, y: lm.start.y + MO };
  // Maison de Koffi : la porte la plus proche de la première sortie du marché.
  const e0 = exits[0];
  let home = 0;
  for (let k = 1; k < doors.length; k++)
    if (Math.hypot(doors[k].x - e0.x, doors[k].y - e0.y) < Math.hypot(doors[home].x - e0.x, doors[home].y - e0.y)) home = k;
  return {
    seed,
    cells,
    lane,
    zone,
    stalls,
    stallAt,
    exits,
    arteries,
    overhead: lm.overhead.map(W),
    start,
    puddles: lm.puddles.map((p) => ({ x: toMeters(p.x), z: toMeters(p.y), r: p.r })),
    pushy: lm.pushy,
    porteuseRoutes: lm.porteuseRoutes.map(([a, b]) => [W(a), W(b)] as [number, number]),
    roadCenter,
    crossings,
    doors,
    home,
    buildings,
    fillers,
    streetOf,
    attempts: 0,
  };
}

/** Parcours en largeur : toutes les cases praticables sont-elles reliées ? */
export function isConnected(cells: Uint8Array): boolean {
  return connected(cells, GRID);
}

function connected(cells: Uint8Array, size: number): boolean {
  let first = -1;
  let total = 0;
  for (let i = 0; i < size * size; i++)
    if (isWalkableCell(cells[i])) {
      total++;
      if (first < 0) first = i;
    }
  if (first < 0) return false;
  const seen = new Uint8Array(size * size);
  const queue = [first];
  seen[first] = 1;
  let count = 0;
  while (queue.length) {
    const i = queue.pop()!;
    count++;
    const x = i % size;
    const y = (i / size) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const j = ny * size + nx;
      if (!seen[j] && isWalkableCell(cells[j])) {
        seen[j] = 1;
        queue.push(j);
      }
    }
  }
  return count === total;
}
