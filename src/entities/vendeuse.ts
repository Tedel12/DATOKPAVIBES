// Vendeuses insistantes : retiennent Koffi (ralenti de 40 %) tant qu'il n'a pas dit « Non merci ! ».
// Parfois, elles proposent un article utile contre des pourboires. Pas de Three.js.
import type { Rng } from '../core/rng';
import type { Market } from '../world/generator';
import { pickupPoint } from '../game/orders';

export const PUSHY_RADIUS = 3;
export const OFFER_PRICE = 300;

export interface Vendeuse {
  stall: number;
  x: number;
  z: number;
  cooldown: number;
}

export interface Hold {
  vendeuse: Vendeuse;
  /** Article proposé (utile à une commande), ou null. */
  offer: string | null;
}

export class VendeuseSystem {
  readonly list: Vendeuse[];
  hold: Hold | null = null;

  constructor(
    m: Market,
    private rng: Rng,
  ) {
    this.list = m.pushy.map((k) => ({ stall: k, ...pickupPoint(m.stalls[k]), cooldown: 0 }));
  }

  /** needed : articles encore utiles. Renvoie la nouvelle retenue si elle commence à ce pas. */
  update(dt: number, px: number, pz: number, needed: Set<string>): Hold | null {
    for (const v of this.list) v.cooldown = Math.max(0, v.cooldown - dt);
    if (this.hold) {
      const v = this.hold.vendeuse;
      if (Math.hypot(px - v.x, pz - v.z) > PUSHY_RADIUS + 0.5) {
        v.cooldown = 8;
        this.hold = null;
      }
      return null;
    }
    for (const v of this.list) {
      if (v.cooldown > 0 || Math.hypot(px - v.x, pz - v.z) > PUSHY_RADIUS) continue;
      const items = [...needed];
      const offer = items.length && this.rng.chance(0.4) ? this.rng.pick(items) : null;
      this.hold = { vendeuse: v, offer };
      return this.hold;
    }
    return null;
  }

  /** « Non merci ! » : Koffi repart, elle le laisse tranquille un moment. */
  dismiss(): void {
    if (!this.hold) return;
    this.hold.vendeuse.cooldown = 20;
    this.hold = null;
  }
}
