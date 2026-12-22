// État d'une partie : horloge, commandes, sac, réputation, score. Pas de Three.js.
import { Emitter } from '../core/events';
import { mulberry32, type Rng } from '../core/rng';
import type { ExitId } from '../world/catalog';
import type { Market } from '../world/generator';
import { CELL, GRID, HALF, idx, toCell } from '../world/grid';
import { evening, GAME_LENGTH, isRush } from './clock';
import { accessCell, DistanceCache, exitCell, makeOrder, pickupPoint, type Order } from './orders';
import { computeTip, nextCombo } from './scoring';

export const PICK_TIME = 0.6;
export const PICK_RADIUS = 1.05;

export interface GameOptions {
  capacity: number;
  maxActive: number;
  speed: number;
  noRuelles: boolean;
  noGuide: boolean;
}

export const DEFAULT_OPTIONS: GameOptions = { capacity: 4, maxActive: 2, speed: 5, noRuelles: false, noGuide: false };

export type GameEvents = {
  order: Order;
  pickup: { item: string; stall: number; order: Order };
  deliver: { order: Order; tip: number; fast: boolean; combo: number };
  fail: Order;
  over: { reason: 'time' | 'stars' };
  full: null;
};

export interface GameResult {
  delivered: number;
  bestCombo: number;
  score: number;
  reason: 'time' | 'stars';
}

export class Game {
  readonly events = new Emitter<GameEvents>();
  readonly dc: DistanceCache;
  t = 0;
  stars = 3;
  score = 0;
  combo = 1;
  bestCombo = 1;
  delivered = 0;
  lastDelivery: number | null = null;
  orders: Order[] = [];
  tracked: number | null = null;
  /** Avancement du ramassage en cours (0 → PICK_TIME) et étal visé. */
  pickProgress = 0;
  pickStall = -1;
  over: GameResult | null = null;
  private nextId = 1;
  private spawnIn = 0.8;
  private rng: Rng;
  /** Étals vendeurs indexés par case d'accès. */
  private stallsByAccess = new Map<number, number[]>();

  constructor(
    readonly market: Market,
    readonly opts: GameOptions = DEFAULT_OPTIONS,
    seed = market.seed ^ 0x0dd,
  ) {
    this.rng = mulberry32(seed);
    this.dc = new DistanceCache(market, { noRuelles: opts.noRuelles });
    market.stalls.forEach((s, k) => {
      if (s.face < 0 || !s.items.length) return;
      const a = accessCell(s);
      if (!this.stallsByAccess.has(a)) this.stallsByAccess.set(a, []);
      this.stallsByAccess.get(a)!.push(k);
    });
  }

  get maxActive(): number {
    return Math.min(3, this.opts.maxActive + (isRush(this.t) ? 1 : 0));
  }

  bagCount(): number {
    return this.orders.reduce((n, o) => n + o.items.filter((i) => i.picked).length, 0);
  }

  /** Articles encore à ramasser dans les commandes actives. */
  neededItems(): Set<string> {
    const s = new Set<string>();
    for (const o of this.orders) for (const i of o.items) if (!i.picked) s.add(i.id);
    return s;
  }

  trackedOrder(): Order | undefined {
    return this.orders.find((o) => o.id === this.tracked) ?? this.orders[0];
  }

  track(id: number): void {
    if (this.orders.some((o) => o.id === id)) this.tracked = id;
  }

  isReady(o: Order): boolean {
    return o.items.every((i) => i.picked);
  }

  /** Avance la partie. px, pz : position de Koffi (m). blocked : Koffi ne peut pas acheter (à terre…). */
  update(dt: number, px: number, pz: number, blocked = false): void {
    if (this.over) return;
    this.t += dt;
    const koffiCell = idx(Math.max(0, Math.min(GRID - 1, toCell(px))), Math.max(0, Math.min(GRID - 1, toCell(pz))));

    // Nouvelles commandes.
    if (this.orders.length < this.maxActive) {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0 && this.t < GAME_LENGTH - 15) {
        const o = makeOrder(this.nextId++, this.rng, this.market, this.dc, koffiCell, evening(this.t), this.opts.capacity, this.opts.speed);
        // Marge si Koffi est déjà occupé : 85 % du temps restant des autres commandes (plafond 40 s).
        const busy = Math.max(0, ...this.orders.map((x) => x.left));
        o.limit = o.left = Math.round(o.limit + Math.min(40, busy * 0.85));
        this.orders.push(o);
        if (this.tracked === null || !this.orders.some((x) => x.id === this.tracked)) this.tracked = o.id;
        this.spawnIn = isRush(this.t) ? 1.5 : 4;
        this.events.emit('order', o);
      }
    }

    // Chronos des commandes.
    for (const o of [...this.orders]) {
      o.left -= dt;
      if (o.left <= 0) this.failOrder(o);
      if (this.over) return;
    }

    // Ramassage : Koffi reste 0,6 s dans le cercle d'un étal qui vend un article utile.
    const stall = blocked ? -1 : this.findPickStall(px, pz);
    if (stall >= 0 && stall === this.pickStall) {
      this.pickProgress += dt;
      if (this.pickProgress >= PICK_TIME) {
        this.pickFrom(stall);
        this.pickProgress = 0;
      }
    } else {
      this.pickStall = stall;
      this.pickProgress = 0;
    }

    // Livraison : dans la zone d'une sortie avec une commande complète pour elle.
    for (const e of this.market.exits) {
      const c = exitCell(this.market, e.id);
      const ex = (c % GRID) * CELL - HALF + CELL / 2;
      const ez = Math.floor(c / GRID) * CELL - HALF + CELL / 2;
      if (Math.hypot(px - ex, pz - ez) > 3.2) continue;
      for (const o of [...this.orders]) if (o.exit === e.id && this.isReady(o)) this.deliver(o);
    }

    if (this.t >= GAME_LENGTH) this.finish('time');
  }

  /** Étal vendeur le plus proche dont le cercle contient Koffi et qui a un article utile. */
  private findPickStall(px: number, pz: number): number {
    const needed = this.neededItems();
    if (!needed.size) return -1;
    if (this.bagCount() >= this.opts.capacity) return -1;
    const cx = toCell(px);
    const cz = toCell(pz);
    let best = -1;
    let bd = PICK_RADIUS;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.stallsByAccess.get(idx(cx + dx, cz + dz));
        if (!list) continue;
        for (const k of list) {
          const s = this.market.stalls[k];
          if (!s.items.some((i) => needed.has(i))) continue;
          const p = pickupPoint(s);
          const d = Math.hypot(px - p.x, pz - p.z);
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
      }
    return best;
  }

  private pickFrom(k: number): void {
    const s = this.market.stalls[k];
    if (this.bagCount() >= this.opts.capacity) {
      this.events.emit('full', null);
      return;
    }
    // Priorité : la commande suivie, puis celle qui a le moins de temps.
    const sorted = [...this.orders].sort((a, b) => (a.id === this.tracked ? -1 : b.id === this.tracked ? 1 : a.left - b.left));
    for (const o of sorted)
      for (const it of o.items)
        if (!it.picked && s.items.includes(it.id)) {
          it.picked = true;
          this.events.emit('pickup', { item: it.id, stall: k, order: o });
          return;
        }
  }

  /** Retire un article ramassé au hasard (collision avec un zem). Renvoie son id. */
  dropRandomItem(): string | null {
    const picked = this.orders.flatMap((o) => o.items.filter((i) => i.picked));
    if (!picked.length) return null;
    const it = this.rng.pick(picked);
    it.picked = false;
    return it.id;
  }

  /** Achat auprès d'une vendeuse insistante : l'article est ramassé, mais coûte des pourboires. */
  buyOffer(item: string, price: number): boolean {
    if (this.bagCount() >= this.opts.capacity) return false;
    const sorted = [...this.orders].sort((a, b) => (a.id === this.tracked ? -1 : b.id === this.tracked ? 1 : a.left - b.left));
    for (const o of sorted)
      for (const it of o.items)
        if (!it.picked && it.id === item) {
          it.picked = true;
          this.score = Math.max(0, this.score - price);
          this.events.emit('pickup', { item, stall: -1, order: o });
          return true;
        }
    return false;
  }

  resetCombo(): void {
    this.combo = 1;
  }

  private deliver(o: Order): void {
    this.combo = nextCombo(this.combo, this.lastDelivery, this.t);
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.lastDelivery = this.t;
    const { tip, fast } = computeTip({ items: o.items.length, timeLeft: o.left, timeLimit: o.limit, combo: this.combo, noGuide: this.opts.noGuide });
    this.score += tip;
    this.delivered++;
    this.removeOrder(o);
    this.events.emit('deliver', { order: o, tip, fast, combo: this.combo });
  }

  private failOrder(o: Order): void {
    this.stars--;
    this.combo = 1;
    this.removeOrder(o);
    this.events.emit('fail', o);
    if (this.stars <= 0) this.finish('stars');
  }

  private removeOrder(o: Order): void {
    this.orders = this.orders.filter((x) => x !== o);
    if (this.tracked === o.id) this.tracked = this.orders[0]?.id ?? null;
    this.spawnIn = Math.max(this.spawnIn, 1.2);
  }

  private finish(reason: 'time' | 'stars'): void {
    if (this.over) return;
    this.over = { delivered: this.delivered, bestCombo: this.bestCombo, score: this.score, reason };
    this.events.emit('over', { reason });
  }

  /**
   * Prochaine destination de la commande suivie : la case d'accès de l'étal le plus proche
   * pour un article manquant, ou la case de sortie si tout est ramassé.
   */
  guideTarget(px: number, pz: number): { cell: number; kind: 'stall' | 'exit'; exit?: ExitId } | null {
    const o = this.trackedOrder();
    if (!o) return null;
    const from = idx(Math.max(0, Math.min(GRID - 1, toCell(px))), Math.max(0, Math.min(GRID - 1, toCell(pz))));
    if (this.isReady(o)) return { cell: exitCell(this.market, o.exit), kind: 'exit', exit: o.exit };
    const f = this.dc.from(from);
    let best = -1;
    let bd = Infinity;
    for (const it of o.items) {
      if (it.picked) continue;
      for (const s of this.market.stalls) {
        if (s.face < 0 || !s.items.includes(it.id)) continue;
        const a = accessCell(s);
        if (f[a] < bd) {
          bd = f[a];
          best = a;
        }
      }
    }
    return best >= 0 ? { cell: best, kind: 'stall' } : null;
  }

  /** Les étals les plus proches (n par article) qui vendent un article utile, pour les pastilles. */
  markedStalls(px: number, pz: number, perItem = 3): { stall: number; item: string }[] {
    const from = idx(Math.max(0, Math.min(GRID - 1, toCell(px))), Math.max(0, Math.min(GRID - 1, toCell(pz))));
    const f = this.dc.from(from);
    const out: { stall: number; item: string }[] = [];
    for (const item of this.neededItems()) {
      const list = this.market.stalls
        .map((s, k) => ({ s, k }))
        .filter(({ s }) => s.face >= 0 && s.items.includes(item))
        .sort((a, b) => f[accessCell(a.s)] - f[accessCell(b.s)])
        .slice(0, perItem);
      for (const { k } of list) out.push({ stall: k, item });
    }
    return out;
  }
}
