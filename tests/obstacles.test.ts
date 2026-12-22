import { describe, expect, it } from 'vitest';
import { Obstacles } from '../src/game/obstacles';
import { ZemSystem } from '../src/entities/zem';
import { generateMarket } from '../src/world/generator';
import { cellCenter } from '../src/world/grid';
import { mulberry32 } from '../src/core/rng';

const m = generateMarket(5);
const still = (x: number, z: number) => ({ x, z, vx: 0, vz: 0, radius: 0.35 });

describe('obstacles', () => {
  it('un zem est annoncé 1,5 s avant puis renverse Koffi sur sa voie', () => {
    const zs = new ZemSystem(m.arteries.slice(0, 1), mulberry32(3));
    let warned = 0;
    let hitAt = -1;
    let t = 0;
    while (t < 30 && hitAt < 0) {
      warned += zs.update(1 / 60, false).length;
      const z = zs.zems[0];
      if (z.state === 'ride' && hitAt < 0) {
        const lane = z.lane;
        const p = z.artery.axis === 'x' ? { x: lane, z: 0 } : { x: 0, z: lane };
        if (zs.hit(p.x, p.z, 0.35)) hitAt = t;
      }
      t += 1 / 60;
    }
    expect(warned).toBeGreaterThan(0);
    expect(hitAt).toBeGreaterThan(0);
  });
  it('une flaque ralentit de 50 % et fait glisser', () => {
    const o = new Obstacles(m);
    const pud = m.puddles[0];
    const fx = o.update(1 / 60, 0, still(pud.x, pud.z), new Set());
    expect(fx.speed).toBeCloseTo(0.5);
    expect(fx.grip).toBeLessThan(1);
  });
  it('une vendeuse insistante retient Koffi jusqu’au « Non merci ! »', () => {
    const o = new Obstacles(m);
    const v = o.vendeuses.list[0];
    let fx = o.update(1 / 60, 0, still(v.x, v.z), new Set(['riz']));
    expect(fx.speed).toBeCloseTo(0.6);
    o.vendeuses.dismiss();
    fx = o.update(1 / 60, 0, still(v.x, v.z), new Set(['riz']));
    expect(fx.speed).toBeCloseTo(1);
  });
  it('la foule dense apparaît à 20h et ralentit de 25 %', () => {
    const o = new Obstacles(m);
    const k = still(cellCenter(m.start.x), cellCenter(m.start.y));
    o.update(1 / 60, 121, k, new Set());
    expect(o.dense.length).toBeGreaterThan(0);
    const d = o.dense[0];
    const fx = o.update(1 / 60, 122, still(d.x, d.z), new Set());
    expect(fx.speed).toBeLessThanOrEqual(0.75 + 1e-6);
  });
  it('une porteuse bouscule Koffi (arrêt 0,8 s)', () => {
    const o = new Obstacles(m);
    const po = o.porteuses.list[0];
    const fx = o.update(1 / 60, 0, still(po.x, po.z), new Set());
    expect(fx.frozen).toBe(true);
  });
});
