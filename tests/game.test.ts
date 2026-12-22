import { describe, expect, it } from 'vitest';
import { computeTip, nextCombo } from '../src/game/scoring';
import { formatClock } from '../src/game/clock';
import { Game } from '../src/game/state';
import { generateMarket } from '../src/world/generator';
import { cellCenter, GRID, idx, toCell } from '../src/world/grid';
import { findPath } from '../src/world/pathfinding';
import { timeMultiplier } from '../src/game/orders';

describe('score', () => {
  it('500 F par article, +50 % si rapide, multiplié par le combo', () => {
    expect(computeTip({ items: 2, timeLeft: 10, timeLimit: 40, combo: 1 }).tip).toBe(1000);
    expect(computeTip({ items: 2, timeLeft: 30, timeLimit: 40, combo: 1 })).toEqual({ tip: 1500, fast: true });
    expect(computeTip({ items: 1, timeLeft: 0, timeLimit: 40, combo: 3 }).tip).toBe(1500);
  });
  it('combo : monte sous 20 s, plafonne à x5, retombe sinon', () => {
    expect(nextCombo(1, null, 5)).toBe(1);
    expect(nextCombo(1, 5, 20)).toBe(2);
    expect(nextCombo(5, 5, 20)).toBe(5);
    expect(nextCombo(4, 5, 30)).toBe(1);
  });
  it('horloge et multiplicateur', () => {
    expect(formatClock(0)).toBe('18:00');
    expect(formatClock(120)).toBe('20:00');
    expect(formatClock(240)).toBe('22:00');
    expect(timeMultiplier(0)).toBeCloseTo(1.6);
    expect(timeMultiplier(1)).toBeCloseTo(1.25);
  });
});

/** Robot : suit le guide à 5 m/s le long du chemin A*, sans jamais rater une commande. */
function botGame(seed: number): Game {
  const m = generateMarket(seed);
  const g = new Game(m);
  let x = cellCenter(m.start.x);
  let z = cellCenter(m.start.y);
  let path: number[] = [];
  let lastTarget = -1;
  const dt = 1 / 30;
  while (!g.over) {
    const urgent = [...g.orders].sort((a, b) => a.left - b.left)[0];
    if (urgent) g.track(urgent.id);
    const t = g.guideTarget(x, z);
    if (t && (t.cell !== lastTarget || !path.length)) {
      lastTarget = t.cell;
      const from = idx(toCell(x), toCell(z));
      path = findPath(m.cells, m.lane, from, t.cell)?.cells.slice(1) ?? [];
    }
    if (path.length) {
      const c = path[0];
      const tx = cellCenter(c % GRID), tz = cellCenter(Math.floor(c / GRID));
      const d = Math.hypot(tx - x, tz - z);
      const step = 5 * dt;
      if (d <= step) {
        x = tx;
        z = tz;
        path.shift();
      } else {
        x += ((tx - x) / d) * step;
        z += ((tz - z) / d) * step;
      }
    } else if (t?.kind === 'stall') {
      // Arrivé devant l'étal : on attend le ramassage.
    }
    g.update(dt, x, z);
    // Le robot accepte toutes les commandes du téléphone.
    if (g.offer) g.acceptOffer();
    // Devant la cliente, il remet la commande.
    if (g.atDoor) g.handOver();
  }
  return g;
}

describe('partie complète', () => {
  it.each([11, 22, 33, 44])('graine %i : un joueur qui suit le guide livre sans perdre trop d’étoiles', (seed) => {
    const g = botGame(seed);
    expect(g.over?.reason).toBe('time');
    // Livraisons en ville : les trajets sont plus longs qu’au marché seul.
    expect(g.delivered).toBeGreaterThanOrEqual(4);
    expect(g.stars).toBe(3);
  }, 30000);
});

describe('maison de Koffi', () => {
  it('près de la première sortie et jamais adresse de livraison', async () => {
    const { makeOrder, DistanceCache } = await import('../src/game/orders');
    const { mulberry32 } = await import('../src/core/rng');
    const m = generateMarket(7);
    const e = m.exits[0];
    expect(Math.hypot(m.doors[m.home].x - e.x, m.doors[m.home].y - e.y)).toBeLessThan(30);
    const dc = new DistanceCache(m);
    const rng = mulberry32(3);
    const from = idx(m.start.x, m.start.y);
    for (let i = 0; i < 300; i++) {
      const o = makeOrder(i, rng, m, dc, from, (i % 10) / 10, 4, 5, 15000, true);
      expect(o.door).not.toBe(m.home);
    }
  });
});
