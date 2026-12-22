import { describe, expect, it } from 'vitest';
import { guessQuality, lower, settingsFor } from '../src/core/quality';

describe('qualité', () => {
  it('choisit selon l’appareil', () => {
    expect(guessQuality({ coarse: true, cores: 4, memory: 2, width: 800 })).toBe('low');
    expect(guessQuality({ coarse: true, cores: 8, memory: 6, width: 900 })).toBe('medium');
    expect(guessQuality({ coarse: false, cores: 8, memory: 8, width: 1600 })).toBe('high');
  });
  it('descend d’un cran et respecte les budgets', () => {
    expect(lower('high')).toBe('medium');
    expect(lower('medium')).toBe('low');
    expect(settingsFor('low').maxDpr).toBeLessThanOrEqual(1);
    expect(settingsFor('high').maxDpr).toBeLessThanOrEqual(1.5);
    expect(settingsFor('medium').post).toBe(false);
  });
});
