import { describe, expect, it } from 'vitest';
import { Crowd } from '../src/entities/crowd';
import { mulberry32 } from '../src/core/rng';
import { generateMarket } from '../src/world/generator';
import { cellCenter, idx, isWalkableCell, toCell } from '../src/world/grid';

describe('foule', () => {
  it('les passants restent dans les allées et près de Koffi', () => {
    const m = generateMarket(9);
    const kx = cellCenter(m.start.x), kz = cellCenter(m.start.y);
    const c = new Crowd(m.cells, m.lane, mulberry32(1), 8, 8, 12, kx, kz);
    for (let i = 0; i < 1200; i++) c.update(1 / 30, kx, kz);
    for (const w of c.walkers) {
      expect(isWalkableCell(m.cells[idx(toCell(w.x), toCell(w.z))])).toBe(true);
      expect(Math.hypot(w.x - kx, w.z - kz)).toBeLessThan(40);
    }
  });
});
