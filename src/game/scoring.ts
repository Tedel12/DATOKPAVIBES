// Pourboires, bonus « Rapide ! » et combos (section 6).
export const BASE_TIP = 500;
export const COMBO_WINDOW = 20;
export const COMBO_MAX = 5;

export interface TipInput {
  items: number;
  timeLeft: number;
  timeLimit: number;
  combo: number;
  /** Chemin lumineux coupé dans les réglages : +10 %. */
  noGuide?: boolean;
}

export interface TipResult {
  tip: number;
  fast: boolean;
}

export function computeTip(i: TipInput): TipResult {
  const fast = i.timeLeft > i.timeLimit * 0.5;
  let tip = BASE_TIP * i.items * (fast ? 1.5 : 1) * i.combo;
  if (i.noGuide) tip *= 1.1;
  return { tip: Math.round(tip / 10) * 10, fast };
}

/** Nouveau multiplicateur après une livraison faite à `now` (dernière livraison à `last`). */
export function nextCombo(combo: number, last: number | null, now: number): number {
  if (last !== null && now - last < COMBO_WINDOW) return Math.min(COMBO_MAX, combo + 1);
  return 1;
}
