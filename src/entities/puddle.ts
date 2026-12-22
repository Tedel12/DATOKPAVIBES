// Flaques : ralentissent de 50 % et font glisser. Pas de Three.js.
export interface Puddle {
  x: number;
  z: number;
  r: number;
}

/** Flaque sous Koffi, ou null. */
export function puddleAt(puddles: readonly Puddle[], x: number, z: number): Puddle | null {
  for (const p of puddles) if ((x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r) return p;
  return null;
}
