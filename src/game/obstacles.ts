// Les 5 obstacles réunis : calcule leurs effets sur Koffi à chaque pas. Pas de Three.js.
import { Emitter } from '../core/events';
import { mulberry32 } from '../core/rng';
import { makeDenseZones, type DenseZone } from '../entities/crowd';
import { Traffic, type Car } from '../entities/traffic';
import { PorteuseSystem, type Porteuse } from '../entities/porteuse';
import { puddleAt, type Puddle } from '../entities/puddle';
import { VendeuseSystem, type Hold } from '../entities/vendeuse';
import { ZemSystem, type Zem } from '../entities/zem';
import type { Market } from '../world/generator';
import { cellCenter } from '../world/grid';
import { isRush } from './clock';

export const STUN_TIME = 0.8;
export const DOWN_TIME = 2;
export const DENSE_FROM = 120; // 20h00
/** Nombre de teintes de carrosserie (le rendu a la même palette). */
export const CAR_COLORS = 8;

export type ObstacleEvents = {
  zemWarn: Zem;
  zemHit: Zem;
  carHit: Car;
  honk: Car;
  bump: Porteuse;
  basin: Porteuse;
  splash: Puddle;
  hold: Hold;
  dense: DenseZone[];
};

export interface Effects {
  /** Multiplicateur de vitesse max. */
  speed: number;
  /** Adhérence (1 normal, < 1 glisse). */
  grip: number;
  /** Koffi ne peut pas bouger (bousculé ou à terre). */
  frozen: boolean;
  down: boolean;
}

export class Obstacles {
  readonly events = new Emitter<ObstacleEvents>();
  readonly zems: ZemSystem;
  readonly porteuses: PorteuseSystem;
  readonly vendeuses: VendeuseSystem;
  readonly puddles: Puddle[];
  readonly traffic: Traffic;
  dense: DenseZone[] = [];
  stun = 0;
  downTime = 0;
  private inPuddle: Puddle | null = null;
  private denseStage = 0;
  private rng;

  constructor(
    private m: Market,
    /** Koffi est en véhicule (vélo, moto) : collisions plus coûteuses. */
    private vehicle = false,
    cars = 14,
  ) {
    this.rng = mulberry32(m.seed ^ 0x2e3);
    this.zems = new ZemSystem(m.arteries, this.rng);
    this.porteuses = new PorteuseSystem(m);
    this.vendeuses = new VendeuseSystem(m, this.rng);
    this.puddles = m.puddles;
    const start = { x: cellCenter(m.start.x), z: cellCenter(m.start.y) };
    this.traffic = new Traffic(m.roadCenter, m.crossings, mulberry32(m.seed ^ 0x7af), cars, start, CAR_COLORS);
  }

  /** Avance les obstacles et renvoie les effets sur Koffi. */
  update(dt: number, t: number, p: { x: number; z: number; vx: number; vz: number; radius: number }, needed: Set<string>): Effects {
    const rush = isRush(t);
    for (const z of this.zems.update(dt, rush)) this.events.emit('zemWarn', z);
    this.porteuses.update(dt);
    const tr = this.traffic.update(dt, p);
    for (const c of tr.honks) this.events.emit('honk', c);

    // Foule dense : apparaît à 20h, se déplace et grossit pour le rush.
    const stage = t >= 180 ? 2 : t >= DENSE_FROM ? 1 : 0;
    if (stage !== this.denseStage) {
      this.denseStage = stage;
      this.dense = makeDenseZones(this.m.cells, this.m.lane, this.rng, stage === 1 ? 3 : 4, p);
      this.events.emit('dense', this.dense);
    }

    this.stun = Math.max(0, this.stun - dt);
    this.downTime = Math.max(0, this.downTime - dt);
    const fx: Effects = { speed: 1, grip: 1, frozen: this.stun > 0 || this.downTime > 0, down: this.downTime > 0 };

    if (this.downTime <= 0) {
      const z = this.zems.hit(p.x, p.z, p.radius);
      if (z) {
        this.downTime = DOWN_TIME * (this.vehicle ? 1.25 : 1);
        p.vx = p.vz = 0;
        fx.frozen = fx.down = true;
        this.events.emit('zemHit', z);
      }
      if (tr.hit && !fx.down && this.stun <= 0) {
        // La voiture pile au dernier moment : Koffi est bousculé, pas renversé.
        this.stun = STUN_TIME;
        p.vx = p.vz = 0;
        fx.frozen = true;
        this.events.emit('carHit', tr.hit);
      }
      const po = this.porteuses.hit(p.x, p.z, p.radius);
      if (po && !fx.down) {
        po.cooldown = 1.5;
        p.vx = p.vz = 0;
        if (this.vehicle) {
          po.dropped = 2.5;
          this.events.emit('basin', po);
        } else {
          this.stun = STUN_TIME;
          fx.frozen = true;
          this.events.emit('bump', po);
        }
      }
    }

    const pud = puddleAt(this.puddles, p.x, p.z);
    if (pud) {
      fx.speed *= 0.5;
      fx.grip = 0.25;
      if (pud !== this.inPuddle) this.events.emit('splash', pud);
    }
    this.inPuddle = pud;

    if (this.dense.some((d) => Math.hypot(p.x - d.x, p.z - d.z) < d.r)) fx.speed *= 0.75;

    const hold = this.vendeuses.update(dt, p.x, p.z, needed);
    if (hold) this.events.emit('hold', hold);
    if (this.vendeuses.hold) fx.speed *= 0.6;

    return fx;
  }
}
