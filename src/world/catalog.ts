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
  /** Prix à l'étal (F CFA), avant marchandage. */
  price: number;
}

export const ITEMS: readonly Item[] = [
  { id: 'wax', name: 'Pagne wax', zone: 'pagnes', price: 3500 },
  { id: 'kente', name: 'Pagne kente', zone: 'pagnes', price: 6000 },
  { id: 'sacmain', name: 'Sac à main', zone: 'pagnes', price: 4000 },
  { id: 'riz', name: 'Sac de riz', zone: 'vivres', price: 2500 },
  { id: 'igname', name: 'Igname', zone: 'vivres', price: 1500 },
  { id: 'tomates', name: 'Tomates', zone: 'vivres', price: 500 },
  { id: 'poisson', name: 'Poisson fumé', zone: 'vivres', price: 1000 },
  { id: 'poulet', name: 'Poulet', zone: 'vivres', price: 3500 },
  { id: 'piment', name: 'Piment', zone: 'epices', price: 200 },
  { id: 'gingembre', name: 'Gingembre', zone: 'epices', price: 300 },
  { id: 'huile', name: 'Huile rouge', zone: 'epices', price: 1000 },
  { id: 'guirlande', name: 'Guirlande', zone: 'quincaillerie', price: 1000 },
  { id: 'ampoules', name: 'Ampoules', zone: 'quincaillerie', price: 500 },
  { id: 'piles', name: 'Piles', zone: 'quincaillerie', price: 400 },
  { id: 'casserole', name: 'Casserole', zone: 'quincaillerie', price: 2500 },
  { id: 'chaussures', name: 'Chaussures', zone: 'friperie', price: 3000 },
  { id: 'chemise', name: 'Chemise', zone: 'friperie', price: 2000 },
  { id: 'jouet', name: 'Jouet', zone: 'friperie', price: 1500 },
];

export const ITEM_BY_ID: Readonly<Record<string, Item>> = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

export type ExitId = 'taxis' | 'parking' | 'lagune' | 'rue';
export const EXIT_NAMES: Readonly<Record<ExitId, string>> = {
  taxis: 'Station de taxis',
  parking: 'Parking',
  lagune: 'Embarcadère de la lagune',
  rue: 'Rue commerçante',
};
