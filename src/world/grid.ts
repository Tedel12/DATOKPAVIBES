// Grille du monde : 96 x 96 cases de 2 m. Le marché (56 x 56) est au centre, la ville autour.
// Aucune dépendance à Three.js.
export const GRID = 96;
export const CELL = 2;
export const HALF = (GRID * CELL) / 2;
/** Taille du marché (cases) et son décalage dans le monde. */
export const MARKET = 56;
export const MO = (GRID - MARKET) / 2;
/** Demi-côté du marché (m). Le marché est centré sur l'origine. */
export const MHALF = (MARKET * CELL) / 2;

export const enum Cell {
  Alley = 0,
  Stall = 1,
  Wall = 2,
  Exit = 3,
  Road = 4,
  Sidewalk = 5,
  Building = 6,
}

/** Largeur de la voie : 0 = pas une voie, 1 = ruelle, 2 = allée, 3 = artère, 4 = route goudronnée. */
export type Lane = 0 | 1 | 2 | 3 | 4;

export const idx = (x: number, y: number): number => y * GRID + x;
export const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < GRID && y < GRID;
export const inMarket = (x: number, y: number): boolean => x >= MO && y >= MO && x < MO + MARKET && y < MO + MARKET;

/** Centre monde (mètres) d'une case. Le monde est centré sur l'origine. */
export const cellCenter = (c: number): number => c * CELL - HALF + CELL / 2;
/** Case contenant une coordonnée monde. */
export const toCell = (w: number): number => Math.floor((w + HALF) / CELL);

export const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

export function isWalkableCell(c: Cell): boolean {
  return c === Cell.Alley || c === Cell.Exit || c === Cell.Road || c === Cell.Sidewalk;
}
