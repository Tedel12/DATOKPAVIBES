// Générateur pseudo-aléatoire à graine (mulberry32). Même graine = même suite.
export interface Rng {
  /** Nombre dans [0, 1). */
  next(): number;
  /** Entier dans [min, max] inclus. */
  int(min: number, max: number): number;
  /** Élément au hasard d'un tableau non vide. */
  pick<T>(arr: readonly T[]): T;
  /** Mélange en place (Fisher-Yates) et renvoie le tableau. */
  shuffle<T>(arr: T[]): T[];
  /** Vrai avec la probabilité p. */
  chance(p: number): boolean;
}

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    },
    chance: (p) => next() < p,
  };
}

/** Graine aléatoire (hors partie), pour une nouvelle partie. */
export function randomSeed(): number {
  return (Math.random() * 2 ** 32) >>> 0;
}
