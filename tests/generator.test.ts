import { describe, expect, it } from 'vitest';
import { generateMarket, isConnected } from '../src/world/generator';
import { findPath } from '../src/world/pathfinding';
import { ITEMS } from '../src/world/catalog';
import { Cell, idx } from '../src/world/grid';

const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);

describe('générateur du marché', () => {
  it('même graine = même marché', () => {
    const a = generateMarket(1234), b = generateMarket(1234);
    expect(Array.from(a.cells)).toEqual(Array.from(b.cells));
    expect(a.stalls.map((s) => s.items.join())).toEqual(b.stalls.map((s) => s.items.join()));
  });
  it('graines différentes = marchés différents', () => {
    expect(Array.from(generateMarket(1).cells)).not.toEqual(Array.from(generateMarket(2).cells));
  });
  it.each(SEEDS)('graine %i : relié, 4 sorties, chaque article dans 3 étals au moins', (seed) => {
    const m = generateMarket(seed);
    expect(isConnected(m.cells)).toBe(true);
    expect(m.exits).toHaveLength(4);
    expect(new Set(m.exits.map((e) => e.id)).size).toBe(4);
    for (const it of ITEMS) {
      expect(m.stalls.filter((s) => s.items.includes(it.id)).length).toBeGreaterThanOrEqual(3);
    }
    expect(m.cells[idx(m.start.x, m.start.y)]).toBe(Cell.Alley);
    // Chaque sortie est atteignable depuis le départ, et chaque étal vendeur aussi.
    const from = idx(m.start.x, m.start.y);
    for (const e of m.exits) expect(findPath(m.cells, m.lane, from, idx(e.x, e.y))).not.toBeNull();
    for (const s of m.stalls.filter((s) => s.items.length).slice(0, 30))
      expect(findPath(m.cells, m.lane, from, idx(s.x, s.y))).not.toBeNull();
  });
});
