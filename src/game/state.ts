// État d'une partie : horloge, commandes, sac, réputation, score. Pas de Three.js.
import { Emitter } from '../core/events';
import { mulberry32, type Rng } from '../core/rng';
import { ITEM_BY_ID } from '../world/catalog';
import type { Market } from '../world/generator';
import { GRID, idx, toCell } from '../world/grid';
import { evening, GAME_LENGTH, isRush } from './clock';
import { accessCell, DELIVER_RADIUS, DistanceCache, doorCell, doorPoint, makeOrder, PHONE_BONUS, pickupPoint, type Order } from './orders';
import { computeTip, nextCombo } from './scoring';
import { BOOST_SPEED, BOOST_TIME, round50, type Treat } from './talk';

export const PICK_TIME = 0.6;
/** Argent de poche de Koffi en début de soirée (F CFA). */
export const START_CASH = 15000;
/** Durée d'une offre au téléphone avant qu'elle n'expire (s). */
export const PHONE_TIME = 10;
/** Part du prix remboursée par les vendeuses si la commande est perdue. */
export const RESALE = 0.7;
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
  pickup: { item: string; stall: number; order: Order; price: number };
  deliver: { order: Order; tip: number; fast: boolean; combo: number; refund: number };
  /** Offre d'une cliente au téléphone : accepter ou refuser. */
  phone: Order;
  phoneEnd: { order: Order; accepted: boolean };
  /** Koffi s'est offert quelque chose. */
  treat: Treat;
  /** Pas assez d'argent pour payer l'article. */
  broke: { item: string; price: number };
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
  /** Argent en poche (F CFA). */
  cash = START_CASH;
  /** Offre téléphonique en attente et son temps restant. */
  offer: Order | null = null;
  offerLeft = 0;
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
  private brokeCooldown = 0;
  /** Vendeuses vexées par un marchandage raté : leur prix +10 %. */
  readonly grudge = new Set<number>();
  /** Temps restant du bissap (vitesse +15 %). */
  boost = 0;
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

    // Offre au téléphone : expire si Koffi ne répond pas.
    this.brokeCooldown -= dt;
    this.boost = Math.max(0, this.boost - dt);
    if (this.offer) {
      this.offerLeft -= dt;
      if (this.offerLeft <= 0) this.refuseOffer();
    }

    // Nouvelles commandes : automatiques, ou proposées au téléphone (une sur deux environ).
    if (this.orders.length < this.maxActive && !this.offer) {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0 && this.t < GAME_LENGTH - 15) {
        const phone = this.orders.length > 0 && this.rng.chance(0.5);
        const o = makeOrder(this.nextId++, this.rng, this.market, this.dc, koffiCell, evening(this.t), this.opts.capacity, this.opts.speed, this.cash - this.committed(), phone);
        if (phone) {
          this.offer = o;
          this.offerLeft = PHONE_TIME;
          this.events.emit('phone', o);
        } else this.addOrder(o);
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

    // Livraison : devant la porte de la cliente, avec tous ses articles.
    for (const o of [...this.orders]) {
      if (!this.isReady(o)) continue;
      const d = doorPoint(this.market, o.door);
      if (Math.hypot(px - d.x, pz - d.z) <= DELIVER_RADIUS) this.deliver(o);
    }

    if (this.t >= GAME_LENGTH) this.finish('time');
  }

  /** Multiplicateur de vitesse des boissons et friandises. */
  get speedBoost(): number {
    return this.boost > 0 ? BOOST_SPEED : 1;
  }

  /** Prix d'un article chez cet étal (plus cher si la vendeuse est vexée). */
  priceAt(stall: number, item: string): number {
    const p = ITEM_BY_ID[item].price;
    return this.grudge.has(stall) ? round50(p * 1.1) : p;
  }

  /** La commande (suivie d'abord) qui attend encore cet article, s'il y en a une. */
  orderNeeding(item: string): Order | undefined {
    const sorted = [...this.orders].sort((a, b) => (a.id === this.tracked ? -1 : b.id === this.tracked ? 1 : a.left - b.left));
    return sorted.find((o) => o.items.some((i) => !i.picked && i.id === item));
  }

  /** Achat après marchandage : l'article va dans le sac au prix convenu. */
  buyAt(stall: number, item: string, price: number): boolean {
    if (this.bagCount() >= this.opts.capacity) {
      this.events.emit('full', null);
      return false;
    }
    const o = this.orderNeeding(item);
    if (!o) return false;
    if (this.cash < price) {
      this.events.emit('broke', { item, price });
      return false;
    }
    this.cash -= price;
    o.items.find((i) => !i.picked && i.id === item)!.picked = true;
    this.events.emit('pickup', { item, stall, order: o, price });
    return true;
  }

  /** Koffi s'offre une friandise ou un accessoire avec son argent de poche. */
  buyTreat(t: Treat): boolean {
    if (this.cash < t.price) return false;
    this.cash -= t.price;
    if (t.id === 'bissap') this.boost = BOOST_TIME;
    this.events.emit('treat', t);
    return true;
  }

  /** Cadeau d'un passant. */
  gift(amount: number): void {
    this.cash += amount;
  }

  /** Prix des articles encore à acheter dans les commandes actives (argent à garder). */
  committed(): number {
    return this.orders.reduce((n, o) => n + o.items.filter((i) => !i.picked).reduce((m, i) => m + ITEM_BY_ID[i.id].price, 0), 0);
  }

  private addOrder(o: Order): void {
    // Marge si Koffi est déjà occupé : 85 % du temps restant des autres commandes (plafond 40 s).
    const busy = Math.max(0, ...this.orders.map((x) => x.left));
    o.limit = o.left = Math.round(o.limit + Math.min(40, busy * 0.85));
    this.orders.push(o);
    if (this.tracked === null || !this.orders.some((x) => x.id === this.tracked)) this.tracked = o.id;
    this.spawnIn = isRush(this.t) ? 1.5 : 4;
    this.events.emit('order', o);
  }

  /** Koffi accepte la commande proposée au téléphone. */
  acceptOffer(): void {
    const o = this.offer;
    if (!o) return;
    this.offer = null;
    this.events.emit('phoneEnd', { order: o, accepted: true });
    this.addOrder(o);
  }

  /** Koffi refuse (ou laisse sonner) : aucune pénalité, une autre commande viendra. */
  refuseOffer(): void {
    const o = this.offer;
    if (!o) return;
    this.offer = null;
    this.spawnIn = 3;
    this.events.emit('phoneEnd', { order: o, accepted: false });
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
          const price = this.priceAt(k, it.id);
          if (this.cash < price) {
            if (this.brokeCooldown <= 0) this.events.emit('broke', { item: it.id, price });
            this.brokeCooldown = 2;
            return;
          }
          this.cash -= price;
          it.picked = true;
          this.events.emit('pickup', { item: it.id, stall: k, order: o, price });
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
          const cost = ITEM_BY_ID[item].price;
          if (this.cash < cost) return false;
          it.picked = true;
          this.cash -= cost;
          this.score = Math.max(0, this.score - price);
          this.events.emit('pickup', { item, stall: -1, order: o, price: cost });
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
    const r = computeTip({ items: o.items.length, timeLeft: o.left, timeLimit: o.limit, combo: this.combo, noGuide: this.opts.noGuide });
    const tip = o.phone ? Math.round((r.tip * PHONE_BONUS) / 50) * 50 : r.tip;
    const fast = r.fast;
    this.score += tip;
    // La cliente rembourse les articles et donne le pourboire.
    const refund = o.cost;
    this.cash += refund + tip;
    this.delivered++;
    this.removeOrder(o);
    this.events.emit('deliver', { order: o, tip, fast, combo: this.combo, refund });
  }

  private failOrder(o: Order): void {
    this.stars--;
    // Les articles déjà payés sont revendus à perte aux vendeuses.
    const paid = o.items.filter((i) => i.picked).reduce((n, i) => n + ITEM_BY_ID[i.id].price, 0);
    this.cash += Math.round((paid * RESALE) / 50) * 50;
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
   * pour un article manquant, ou le trottoir devant la cliente si tout est ramassé.
   */
  guideTarget(px: number, pz: number): { cell: number; kind: 'stall' | 'door'; door?: number } | null {
    const o = this.trackedOrder();
    if (!o) return null;
    const from = idx(Math.max(0, Math.min(GRID - 1, toCell(px))), Math.max(0, Math.min(GRID - 1, toCell(pz))));
    if (this.isReady(o)) return { cell: doorCell(this.market, o.door), kind: 'door', door: o.door };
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
