// Horloge de la soirée : 4 minutes réelles = 18h00 → 22h00.
export const GAME_LENGTH = 240;
export const RUSH_START = 180;

/** Minutes depuis minuit pour un temps de partie t (secondes). */
export function gameMinutes(t: number): number {
  return 18 * 60 + (Math.min(t, GAME_LENGTH) / GAME_LENGTH) * 240;
}

export function formatClock(t: number): string {
  const m = Math.floor(gameMinutes(t));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Avancement de la soirée dans [0, 1]. */
export const evening = (t: number): number => Math.min(1, Math.max(0, t / GAME_LENGTH));
export const isRush = (t: number): boolean => t >= RUSH_START;
