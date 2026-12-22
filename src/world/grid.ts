// Grille du marché : 40 x 40 cases de 2 m. Aucune dépendance à Three.js.
export const GRID = 40;
export const CELL = 2;
export const HALF = (GRID * CELL) / 2;

export const enum Cell {
  Alley = 0,
  Stall = 1,
  Wall = 2,
  Exit = 3,
}

/** Largeur de la voie : 0 = pas une voie, 1 = ruelle, 2 = allée, 3 = artère. */
export type Lane = 0 | 1 | 2 | 3;

export const idx = (x: number, y: number): number => y * GRID + x;
export const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < GRID && y < GRID;

/** Centre monde (mètres) d'une case. Le marché est centré sur l'origine. */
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
  return c === Cell.Alley || c === Cell.Exit;
}
