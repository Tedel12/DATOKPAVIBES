import { describe, expect, it } from 'vitest';
import { DEFAULT_SAVE } from '../src/core/save';
import { buy, optionsFor, vehicles } from '../src/game/shop';

describe('boutique', () => {
  it('achète avec les pourboires, une seule fois', () => {
    const s = structuredClone(DEFAULT_SAVE);
    s.wallet = 4000;
    expect(buy(s, 'grand-sac')).toBe(false);
    expect(buy(s, 'baskets')).toBe(true);
    expect(s.wallet).toBe(1000);
    expect(buy(s, 'baskets')).toBe(false);
  });

  it('le vélo va plus vite mais évite les ruelles', () => {
    const s = structuredClone(DEFAULT_SAVE);
    expect(optionsFor(s).noRuelles).toBe(false);
    s.owned.push('velo', 'grand-sac', 'telephone');
    s.vehicle = 'velo';
    const o = optionsFor(s);
    expect(o.speed).toBeCloseTo(7);
    expect(o.noRuelles).toBe(true);
    expect(o.capacity).toBe(6);
    expect(o.maxActive).toBe(3);
    expect(vehicles(s)).toEqual(['pied', 'velo']);
    // Véhicule choisi mais pas acheté : à pied.
    s.vehicle = 'moto';
    expect(optionsFor(s).noRuelles).toBe(false);
  });
});
