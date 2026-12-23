import { describe, expect, it } from 'vitest';
import { makeShowers, rainAt } from '../src/game/weather';

describe('météo', () => {
  it('averses dans la partie, ni au début ni à la fin, sans chevauchement', () => {
    let some = 0;
    for (let seed = 1; seed < 200; seed++) {
      const s = makeShowers(seed, 240);
      if (s.length) some++;
      for (const [i, a] of s.entries()) {
        expect(a.start).toBeGreaterThanOrEqual(30);
        expect(a.end).toBeLessThanOrEqual(220);
        if (i > 0) expect(a.start).toBeGreaterThan(s[i - 1].end);
      }
    }
    // Environ une soirée sur deux.
    expect(some).toBeGreaterThan(60);
    expect(some).toBeLessThan(140);
  });

  it('la pluie monte, tient puis s’arrête', () => {
    const s = [{ start: 50, end: 100, peak: 0.8 }];
    expect(rainAt(s, 40)).toBe(0);
    expect(rainAt(s, 54)).toBeCloseTo(0.4);
    expect(rainAt(s, 75)).toBeCloseTo(0.8);
    expect(rainAt(s, 101)).toBe(0);
  });
});
