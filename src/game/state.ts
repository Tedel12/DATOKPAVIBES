// État d'une partie : horloge, tournées de commandes, sac, réputation, score. Pas de Three.js.
//
// Boucle : (1) au marché, les clientes appellent ; Koffi accepte jusqu'à `batch` commandes,
// sans chrono, et achète les articles aux étals. (2) Dès qu'il sort du marché avec tout le
// nécessaire, la tournée commence : il livre les clientes une par une, chacune avec son
// itinéraire et son chrono (qui démarre à la livraison précédente). (3) Tournée finie : retour
// à l'étape 1. Pas de nouvelle commande pendant une tournée.
import { Emitter } from '../core/events';
import { mulberry32, type Rng } from '../core/rng';
import { ITEM_BY_ID } from '../world/catalog';
import type { Market } from '../world/generator';
import { GRID, idx, inMarket, toCell } from '../world/grid';
import { evening, GAME_LENGTH, isRush } from './clock';
import { accessCell, DELIVER_RADIUS, DistanceCache, doorCell, doorPoint, exitCells, makeOrder, orderTimeLimit, PHONE_BONUS, pickupPoint, type Order } from './orders';
import { computeTip, nextCombo } from './scoring';
import { BOOST_SPEED, BOOST_TIME, round50, type Treat } from './talk';

export const PICK_TIME = 0.6;
/** Argent de poche de Koffi en début de soirée (F CFA). */
export const START_CASH = 15000;
/** Durée d'une offre au téléphone avant qu'elle n'expire (s). */
export const PHONE_TIME = 18;
/** Part du prix remboursée par les vendeuses si la commande est perdue. */
export const RESALE = 0.7;
export const PICK_RADIUS = 1.05;

export interface GameOptions {
  capacity: number;
  /** Nombre de commandes par tournée. */
  maxActive: number;
  speed: number;
  noRuelles: boolean;
  noGuide: boolean;
}

export const DEFAULT_OPTIONS: GameOptions = { capacity: 4, maxActive: 3, speed: 5, noRuelles: false, noGuide: false };

export type Phase = 'collect' | 'deliver';

export type GameEvents = {
  /** Commande acceptée (ajoutée à la tournée en préparation). */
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
  /** Tous les articles sont achetés : il faut sortir du marché. */
  ready: null;
  /** La tournée commence (Koffi vient de sortir du marché). */
  tour: Order[];
  /** Livraison suivante : nouvelle destination et nouveau chrono. */
  leg: Order;
  /** Tournée terminée : le téléphone peut de nouveau sonner. */
  tourDone: { delivered: number; failed: number };
  /** Koffi sort du marché sans tous les articles. */
  notReady: string[];
  /** Koffi remet le sac à la cliente (animation, chrono figé). */
  handStart: Order;
  /** Moto louée pour la tournée (true) ou rendue (false). */
  ride: boolean;
  /** Vélo pris pour la tournée (true) ou rendu (false). */
  bike: boolean;
};

/** Durée de la remise de la commande à la cliente (s). */
export const HAND_TIME = 1.6;
/** Marge des trajets de livraison en ville (équilibrage : joueur à 70 % du robot ≈ 35 % de marge). */
export const LEG_SLACK = 1.3;
/** Location d'une moto pour la tournée (F). */
export const MOTO_PRICE = 500;
/** Vitesse en moto par rapport à la marche. */
export const MOTO_SPEED = 1.8;
/** Vélo prêté gratuitement pendant les livraisons : vitesse par rapport à la marche. */
export const BIKE_SPEED = 1.4;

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
  /** Koffi est devant la porte de la cliente en cours : il peut remettre la commande. */
  atDoor = false;
  /** Temps restant de la remise en cours (0 si aucune). */
  handing = 0;
  /** Moto louée pour la tournée. */
  riding = false;
  /** Vélo pris pour la tournée (gratuit, seulement pendant les livraisons). */
  biking = false;
  offerLeft = 0;
  combo = 1;
  bestCombo = 1;
  delivered = 0;
  lastDelivery: number | null = null;
  /** Commandes de la tournée (préparation ou livraison). En livraison, orders[0] est la cliente en cours. */
  orders: Order[] = [];
  phase: Phase = 'collect';
  tracked: number | null = null;
  /** Avancement du ramassage en cours (0 → PICK_TIME) et étal visé. */
  pickProgress = 0;
  pickStall = -1;
  over: GameResult | null = null;
  /** Vendeuses vexées par un marchandage raté : leur prix +10 %. */
  readonly grudge = new Set<number>();
  /** Temps restant du bissap (vitesse +15 %). */
  boost = 0;
  private nextId = 1;
  private spawnIn = 1.2;
  private brokeCooldown = 0;
  private notReadyCooldown = 0;
  private wasReady = false;
  private tourStats = { delivered: 0, failed: 0 };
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

  /** Taille maximale d'une tournée (une de plus pendant le rush de 21h). */
  get batch(): number {
    return Math.min(5, this.opts.maxActive + (isRush(this.t) ? 1 : 0));
  }

  bagCount(): number {
    return this.orders.reduce((n, o) => n + o.items.filter((i) => i.picked).length, 0);
  }

  /** Articles de la tournée (achetés ou non) : ce qui doit tenir dans le sac. */
  batchItems(): number {
    return this.orders.reduce((n, o) => n + o.items.length, 0);
  }

  /** Articles encore à acheter. */
  neededItems(): Set<string> {
    const s = new Set<string>();
    if (this.phase !== 'collect') return s;
    for (const o of this.orders) for (const i of o.items) if (!i.picked) s.add(i.id);
    return s;
  }

  /** Commande mise en avant : la livraison en cours, ou la première de la préparation. */
  trackedOrder(): Order | undefined {
    if (this.phase === 'deliver') return this.orders[0];
    return this.orders.find((o) => o.id === this.tracked) ?? this.orders[0];
  }

  track(id: number): void {
    if (this.phase === 'collect' && this.orders.some((o) => o.id === id)) this.tracked = id;
  }

  isReady(o: Order): boolean {
    return o.items.every((i) => i.picked);
  }

  /** Tous les articles de la tournée sont dans le sac. */
  get allReady(): boolean {
    return this.orders.length > 0 && this.orders.every((o) => this.isReady(o));
  }

  private cellOf(px: number, pz: number): number {
    return idx(Math.max(0, Math.min(GRID - 1, toCell(px))), Math.max(0, Math.min(GRID - 1, toCell(pz))));
  }

  /** Avance la partie. px, pz : position de Koffi (m). blocked : Koffi ne peut pas acheter (à terre…). */
  update(dt: number, px: number, pz: number, blocked = false): void {
    if (this.over) return;
    this.t += dt;
    this.brokeCooldown -= dt;
    this.notReadyCooldown -= dt;
    this.boost = Math.max(0, this.boost - dt);
    const koffiCell = this.cellOf(px, pz);
    const inside = inMarket(toCell(px), toCell(pz));

    if (this.phase === 'collect') this.updateCollect(dt, px, pz, koffiCell, inside, blocked);
    else this.updateDeliver(dt, px, pz);

    if (this.t >= GAME_LENGTH) this.finish('time');
  }

  private updateCollect(dt: number, px: number, pz: number, koffiCell: number, inside: boolean, blocked: boolean): void {
    // Offre au téléphone : expire si Koffi ne répond pas.
    if (this.offer) {
      this.offerLeft -= dt;
      if (this.offerLeft <= 0) this.refuseOffer();
    }
    // Les clientes appellent tant que la tournée n'est pas pleine (nombre de commandes et place dans le sac).
    const room = this.opts.capacity - this.batchItems();
    if (!this.offer && this.orders.length < this.batch && room > 0 && this.t < GAME_LENGTH - 20) {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        const o = makeOrder(this.nextId++, this.rng, this.market, this.dc, koffiCell, evening(this.t), room, this.opts.speed, this.cash - this.committed(), true);
        this.offer = o;
        this.offerLeft = PHONE_TIME;
        this.events.emit('phone', o);
      }
    }

    // Achats aux étals : Koffi reste 0,6 s dans le cercle d'un étal qui vend un article utile.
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

    const ready = this.allReady;
    if (ready && !this.wasReady) this.events.emit('ready', null);
    this.wasReady = ready;

    // Sortie du marché : la tournée démarre si tout est prêt.
    if (!inside && this.orders.length) {
      if (ready) this.startTour(px, pz);
      else if (this.notReadyCooldown <= 0) {
        this.notReadyCooldown = 6;
        this.events.emit('notReady', [...this.neededItems()]);
      }
    }
  }

  private updateDeliver(dt: number, px: number, pz: number): void {
    const o = this.orders[0];
    if (!o) return this.endTour();
    // Remise en cours : le chrono est figé, la cliente prend le sac et paie.
    if (this.handing > 0) {
      this.handing -= dt;
      if (this.handing <= 0) {
        this.handing = 0;
        this.deliver(o);
        this.nextLeg(px, pz);
      }
      return;
    }
    o.left -= dt;
    const d = doorPoint(this.market, o.door);
    this.atDoor = Math.hypot(px - d.x, pz - d.z) <= DELIVER_RADIUS;
    if (this.atDoor) return;
    if (o.left <= 0) {
      this.failOrder(o);
      if (!this.over) this.nextLeg(px, pz);
    }
  }

  /** Ordre de livraison : à chaque fois la cliente la plus proche de la précédente. */
  private startTour(px: number, pz: number): void {
    if (this.offer) this.refuseOffer();
    let from = this.cellOf(px, pz);
    const rest = [...this.orders];
    const route: Order[] = [];
    while (rest.length) {
      const f = this.dc.from(from);
      rest.sort((a, b) => f[doorCell(this.market, a.door)] - f[doorCell(this.market, b.door)]);
      const next = rest.shift()!;
      route.push(next);
      from = doorCell(this.market, next.door);
    }
    this.orders = route;
    this.phase = 'deliver';
    this.tourStats = { delivered: 0, failed: 0 };
    this.events.emit('tour', [...route]);
    this.startLeg(px, pz);
  }

  /** Chrono de la livraison en cours : plus court chemin depuis Koffi jusqu'à la porte. */
  private startLeg(px: number, pz: number): void {
    const o = this.orders[0];
    if (!o) return;
    const len = this.dc.from(this.cellOf(px, pz))[doorCell(this.market, o.door)];
    // En ville, il faut lire la carte, traverser, éviter les voitures : marge de 30 % et 6 s de plus qu'au marché.
    o.limit = o.left = Math.round(orderTimeLimit(isFinite(len) ? len : 80, this.opts.speed, evening(this.t)) * LEG_SLACK + 6);
    this.events.emit('leg', o);
  }

  private nextLeg(px: number, pz: number): void {
    if (this.orders.length) this.startLeg(px, pz);
    else this.endTour();
  }

  private endTour(): void {
    this.atDoor = false;
    if (this.riding) {
      this.riding = false;
      this.events.emit('ride', false);
    }
    if (this.biking) {
      this.biking = false;
      this.events.emit('bike', false);
    }
    this.phase = 'collect';
    this.wasReady = false;
    this.spawnIn = 5;
    this.events.emit('tourDone', { ...this.tourStats });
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

  /** La commande qui attend encore cet article, s'il y en a une. */
  orderNeeding(item: string): Order | undefined {
    if (this.phase !== 'collect') return undefined;
    return this.orders.find((o) => o.items.some((i) => !i.picked && i.id === item));
  }

  /** Pourquoi Koffi ne peut pas acheter cet article à ce prix (null s'il le peut). */
  whyCantBuy(item: string, price: number): string | null {
    if (this.phase !== 'collect') return 'Livre d’abord ta tournée !';
    if (!this.orders.length) return 'Accepte d’abord une commande au téléphone';
    if (this.bagCount() >= this.opts.capacity) return 'Sac plein !';
    if (!this.orderNeeding(item)) return `${ITEM_BY_ID[item].name} n’est pas sur ta liste`;
    if (this.cash < price) return `Pas assez d’argent (${price.toLocaleString('fr-FR')} F)`;
    return null;
  }

  /** Devant la cliente : Koffi lui remet le sac (bouton « Remettre »). */
  handOver(): boolean {
    if (this.phase !== 'deliver' || !this.atDoor || this.handing > 0 || !this.orders[0]) return false;
    this.handing = HAND_TIME;
    this.atDoor = false;
    this.events.emit('handStart', this.orders[0]);
    return true;
  }

  /** Livraison lointaine : Koffi loue une moto jusqu'à la fin de la tournée. */
  rentMoto(): boolean {
    if (this.phase !== 'deliver' || this.riding || this.cash < MOTO_PRICE) return false;
    this.cash -= MOTO_PRICE;
    this.biking = false;
    this.riding = true;
    this.events.emit('ride', true);
    return true;
  }

  /** Pendant une tournée de livraison, Koffi peut prendre son vélo, sans payer. */
  takeBike(): boolean {
    if (this.phase !== 'deliver' || this.riding || this.biking) return false;
    this.biking = true;
    this.events.emit('bike', true);
    return true;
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

  /** Prix des articles encore à acheter (argent à garder). */
  committed(): number {
    return this.orders.reduce((n, o) => n + o.items.filter((i) => !i.picked).reduce((m, i) => m + ITEM_BY_ID[i.id].price, 0), 0);
  }

  /** Retarde le prochain appel (intro : Koffi se réveille d'abord). */
  delayCall(s: number): void {
    this.spawnIn = s;
  }

  /** Koffi accepte la commande proposée au téléphone. */
  acceptOffer(): void {
    const o = this.offer;
    if (!o) return;
    this.offer = null;
    this.events.emit('phoneEnd', { order: o, accepted: true });
    this.orders.push(o);
    if (this.tracked === null || !this.orders.some((x) => x.id === this.tracked)) this.tracked = o.id;
    // Les appels s'espacent : Koffi a le temps de souffler entre deux clientes.
    this.spawnIn = 7 + this.rng.next() * 5;
    this.wasReady = false;
    this.events.emit('order', o);
  }

  /** Koffi refuse (ou laisse sonner) : aucune pénalité, une autre cliente rappellera. */
  refuseOffer(): void {
    const o = this.offer;
    if (!o) return;
    this.offer = null;
    this.spawnIn = 10 + this.rng.next() * 6;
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
    for (const o of this.orders)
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

  /** Retire un article acheté au hasard (collision avec un zem). Renvoie son id. */
  dropRandomItem(): string | null {
    const picked = this.orders.flatMap((o) => o.items.filter((i) => i.picked));
    if (!picked.length) return null;
    const it = this.rng.pick(picked);
    it.picked = false;
    // En pleine tournée, un article perdu est remplacé à crédit : on le repaie (pas de retour au marché).
    if (this.phase === 'deliver') {
      it.picked = true;
      this.cash = Math.max(0, this.cash - ITEM_BY_ID[it.id].price);
    }
    return it.id;
  }

  /** Achat auprès d'une vendeuse insistante : l'article est ramassé, mais coûte des pourboires. */
  buyOffer(item: string, price: number): boolean {
    if (this.bagCount() >= this.opts.capacity) return false;
    const o = this.orderNeeding(item);
    if (!o) return false;
    const cost = ITEM_BY_ID[item].price;
    if (this.cash < cost) return false;
    o.items.find((i) => !i.picked && i.id === item)!.picked = true;
    this.cash -= cost;
    this.score = Math.max(0, this.score - price);
    this.events.emit('pickup', { item, stall: -1, order: o, price: cost });
    return true;
  }

  resetCombo(): void {
    this.combo = 1;
  }

  private deliver(o: Order): void {
    this.combo = nextCombo(this.combo, this.lastDelivery, this.t);
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.lastDelivery = this.t;
    const r = computeTip({ items: o.items.length, timeLeft: o.left, timeLimit: o.limit, combo: this.combo, noGuide: this.opts.noGuide });
    const tip = Math.round((r.tip * PHONE_BONUS) / 50) * 50;
    this.score += tip;
    // La cliente rembourse les articles et donne le pourboire.
    const refund = o.cost;
    this.cash += refund + tip;
    this.delivered++;
    this.tourStats.delivered++;
    this.removeOrder(o);
    this.events.emit('deliver', { order: o, tip, fast: r.fast, combo: this.combo, refund });
  }

  private failOrder(o: Order): void {
    this.stars--;
    this.combo = 1;
    this.tourStats.failed++;
    // Les articles déjà payés sont revendus à perte.
    const paid = o.items.filter((i) => i.picked).reduce((n, i) => n + ITEM_BY_ID[i.id].price, 0);
    this.cash += Math.round((paid * RESALE) / 50) * 50;
    this.removeOrder(o);
    this.events.emit('fail', o);
    if (this.stars <= 0) this.finish('stars');
  }

  private removeOrder(o: Order): void {
    this.orders = this.orders.filter((x) => x !== o);
    if (this.tracked === o.id) this.tracked = this.orders[0]?.id ?? null;
  }

  private finish(reason: 'time' | 'stars'): void {
    if (this.over) return;
    this.over = { delivered: this.delivered, bestCombo: this.bestCombo, score: this.score, reason };
    this.events.emit('over', { reason });
  }

  /**
   * Prochaine destination : en préparation, l'étal le plus proche pour un article manquant,
   * puis la sortie du marché la plus proche ; en tournée, la porte de la cliente en cours.
   */
  guideTarget(px: number, pz: number): { cell: number; kind: 'stall' | 'exit' | 'door'; door?: number } | null {
    if (this.phase === 'deliver') {
      const o = this.orders[0];
      return o ? { cell: doorCell(this.market, o.door), kind: 'door', door: o.door } : null;
    }
    if (!this.orders.length) return null;
    const f = this.dc.from(this.cellOf(px, pz));
    if (this.allReady) {
      let best = -1;
      for (const c of exitCells(this.market)) if (best < 0 || f[c] < f[best]) best = c;
      return best >= 0 ? { cell: best, kind: 'exit' } : null;
    }
    let best = -1;
    let bd = Infinity;
    const needed = this.neededItems();
    for (const s of this.market.stalls) {
      if (s.face < 0 || !s.items.some((i) => needed.has(i))) continue;
      const a = accessCell(s);
      if (f[a] < bd) {
        bd = f[a];
        best = a;
      }
    }
    return best >= 0 ? { cell: best, kind: 'stall' } : null;
  }

  /** Les étals les plus proches (n par article) qui vendent un article utile, pour les pastilles. */
  markedStalls(px: number, pz: number, perItem = 3): { stall: number; item: string }[] {
    const f = this.dc.from(this.cellOf(px, pz));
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
