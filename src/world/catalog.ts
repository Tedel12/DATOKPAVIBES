// Zones du marché et catalogue des articles. Les icônes sont dans src/ui/icons.ts (SVG).
export type ZoneId = 'pagnes' | 'vivres' | 'epices' | 'quincaillerie' | 'friperie';

export interface Zone {
  id: ZoneId;
  name: string;
  /** Couleur de bâche dominante. */
  color: string;
}

export const ZONES: readonly Zone[] = [
  { id: 'pagnes', name: 'Pagnes', color: '#9c36b5' },
  { id: 'vivres', name: 'Vivres', color: '#2f9e44' },
  { id: 'epices', name: 'Épices & piments', color: '#c92a2a' },
  { id: 'quincaillerie', name: 'Quincaillerie', color: '#1971c2' },
  { id: 'friperie', name: 'Friperie', color: '#e8b10a' },
];

export interface Item {
  id: string;
  name: string;
  zone: ZoneId;
}

export const ITEMS: readonly Item[] = [
  { id: 'wax', name: 'Pagne wax', zone: 'pagnes' },
  { id: 'kente', name: 'Pagne kente', zone: 'pagnes' },
  { id: 'sacmain', name: 'Sac à main', zone: 'pagnes' },
  { id: 'riz', name: 'Sac de riz', zone: 'vivres' },
  { id: 'igname', name: 'Igname', zone: 'vivres' },
  { id: 'tomates', name: 'Tomates', zone: 'vivres' },
  { id: 'poisson', name: 'Poisson fumé', zone: 'vivres' },
  { id: 'poulet', name: 'Poulet', zone: 'vivres' },
  { id: 'piment', name: 'Piment', zone: 'epices' },
  { id: 'gingembre', name: 'Gingembre', zone: 'epices' },
  { id: 'huile', name: 'Huile rouge', zone: 'epices' },
  { id: 'guirlande', name: 'Guirlande', zone: 'quincaillerie' },
  { id: 'ampoules', name: 'Ampoules', zone: 'quincaillerie' },
  { id: 'piles', name: 'Piles', zone: 'quincaillerie' },
  { id: 'casserole', name: 'Casserole', zone: 'quincaillerie' },
  { id: 'chaussures', name: 'Chaussures', zone: 'friperie' },
  { id: 'chemise', name: 'Chemise', zone: 'friperie' },
  { id: 'jouet', name: 'Jouet', zone: 'friperie' },
];

export const ITEM_BY_ID: Readonly<Record<string, Item>> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

export type ExitId = 'taxis' | 'parking' | 'lagune' | 'rue';
export const EXIT_NAMES: Readonly<Record<ExitId, string>> = {
  taxis: 'Station de taxis',
  parking: 'Parking',
  lagune: 'Embarcadère de la lagune',
  rue: 'Rue commerçante',
};
