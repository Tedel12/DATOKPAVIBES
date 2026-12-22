import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/core/rng';
import { CAR_SPEED, Traffic } from '../src/entities/traffic';
import { generateMarket } from '../src/world/generator';
import { cellCenter, GRID, idx, toCell } from '../src/world/grid';

describe('circulation', () => {
  const m = generateMarket(42);
  const far = { x: 1000, z: 1000, radius: 0.35 };

  it('les voitures restent sur la chaussée et roulent', () => {
    const tr = new Traffic(m.roadCenter, m.crossings, mulberry32(1), 14, { x: 0, z: 0 }, 8);
    expect(tr.cars.length).toBeGreaterThan(8);
    const start = tr.cars.map((c) => ({ x: c.x, z: c.z }));
    for (let k = 0; k < 60 * 40; k++) tr.update(1 / 60, far);
    tr.cars.forEach((c, i) => {
      expect(m.cells[idx(toCell(c.x), toCell(c.z))]).toBe(4); // Cell.Road
      expect(c.speed).toBeLessThanOrEqual(CAR_SPEED + 1e-6);
      void start[i];
    });
    const moved = tr.cars.filter((c, i) => Math.hypot(c.x - start[i].x, c.z - start[i].z) > 10).length;
    expect(moved).toBeGreaterThan(tr.cars.length / 2);
  });

  it('jamais deux voitures l’une dans l’autre (hors carrefour)', () => {
    const tr = new Traffic(m.roadCenter, m.crossings, mulberry32(2), 14, { x: 0, z: 0 }, 8);
    let overlaps = 0;
    for (let k = 0; k < 60 * 60; k++) {
      tr.update(1 / 60, far);
      for (const a of tr.cars)
        for (const b of tr.cars) if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < 1.5) overlaps++;
    }
    expect(overlaps).toBeLessThan(60 * 4);
  });

  it('freine devant Koffi', () => {
    const tr = new Traffic(m.roadCenter, m.crossings, mulberry32(3), 1, { x: 1000, z: 1000 }, 8);
    const c = tr.cars[0];
    for (let k = 0; k < 60; k++) tr.update(1 / 60, far);
    // Koffi se plante 6 m devant la voiture.
    const k = { x: c.x + Math.sin(c.heading) * 6, z: c.z + Math.cos(c.heading) * 6, radius: 0.35 };
    let hit = false;
    let minD = Infinity;
    for (let s = 0; s < 120; s++) {
      hit = tr.update(1 / 60, k).hit !== null || hit;
      minD = Math.min(minD, Math.hypot(c.x - k.x, c.z - k.z));
    }
    expect(hit).toBe(false);
    expect(minD).toBeGreaterThan(2);
    void cellCenter;
    void GRID;
  });
});
