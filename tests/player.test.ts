import { describe, expect, it } from 'vitest';
import { createPlayer, resolveCircle, stepPlayer } from '../src/entities/player';
import { generateMarket } from '../src/world/generator';
import { cellCenter, idx, isWalkableCell, toCell } from '../src/world/grid';

describe('Koffi', () => {
  it('accélère en douceur vers 5 m/s', () => {
    const m = generateMarket(3);
    const p = createPlayer(cellCenter(m.start.x), cellCenter(m.start.y), 0);
    stepPlayer(p, { x: 0, y: 1 }, 0, 1 / 60, m.cells);
    expect(Math.hypot(p.vx, p.vz)).toBeLessThan(1);
    for (let i = 0; i < 60; i++) stepPlayer(p, { x: 0, y: 1 }, 0, 1 / 60, m.cells);
    expect(Math.hypot(p.vx, p.vz)).toBeLessThanOrEqual(5.0001);
  });
  it('ne traverse jamais un étal ou un mur', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const m = generateMarket(seed);
      const p = createPlayer(cellCenter(m.start.x), cellCenter(m.start.y), 0);
      let yaw = 0;
      for (let i = 0; i < 3000; i++) {
        if (i % 90 === 0) yaw = (i * 1.37) % (Math.PI * 2);
        stepPlayer(p, { x: Math.sin(i / 50), y: 1 }, yaw, 1 / 60, m.cells);
        expect(isWalkableCell(m.cells[idx(toCell(p.x), toCell(p.z))])).toBe(true);
      }
    }
  });
  it('se fait repousser hors d’une case pleine', () => {
    const cells = new Uint8Array(1600); // tout praticable
    cells[idx(10, 10)] = 1;
    const p = { x: cellCenter(10) - 1.2, z: cellCenter(10), radius: 0.35 };
    resolveCircle(p, cells);
    expect(p.x).toBeLessThanOrEqual(cellCenter(10) - 1 - 0.35 + 1e-6);
  });
});
