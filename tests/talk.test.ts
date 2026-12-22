import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/rng';
import { Game, START_CASH } from '../src/game/state';
import { haggle, round50, TREATS } from '../src/game/talk';
import { ITEM_BY_ID } from '../src/world/catalog';
import { generateMarket } from '../src/world/generator';

describe('marchandage', () => {
  it('arrondit à 50 F et respecte les chances', () => {
    expect(round50(3149)).toBe(3150);
    const rng = mulberry32(5);
    let ok = 0;
    for (let i = 0; i < 2000; i++) if (haggle(rng, 1000, 0).ok) ok++;
    expect(ok / 2000).toBeGreaterThan(0.85);
    const r = haggle(mulberry32(1), 1000, 2);
    expect([600, 1100]).toContain(r.price);
  });

  it('acheter moins cher fait gagner la différence à la livraison', () => {
    const m = generateMarket(42);
    const g = new Game(m);
    for (let i = 0; i < 600 && !g.orders.length; i++) {
      g.update(1 / 30, 1e3, 1e3);
      if (g.offer) g.acceptOffer();
    }
    const o = g.orders[0];
    const item = o.items[0].id;
    const stall = m.stalls.findIndex((s) => s.items.includes(item));
    const full = ITEM_BY_ID[item].price;
    expect(g.buyAt(stall, item, round50(full * 0.75))).toBe(true);
    expect(g.cash).toBe(START_CASH - round50(full * 0.75));
    g.grudge.add(stall);
    expect(g.priceAt(stall, item)).toBe(round50(full * 1.1));
  });

  it('les friandises coûtent de l’argent de poche', () => {
    const g = new Game(generateMarket(7));
    const bissap = TREATS.find((t) => t.id === 'bissap')!;
    expect(g.buyTreat(bissap)).toBe(true);
    expect(g.cash).toBe(START_CASH - bissap.price);
    expect(g.speedBoost).toBeGreaterThan(1);
  });
});
