// Boutique entre deux parties (section 7) : achats payés avec les pourboires cumulés. Pas de Three.js.
import type { SaveData, Vehicle } from '../core/save';
import { DEFAULT_OPTIONS, type GameOptions } from './state';

export interface ShopItem {
  id: string;
  name: string;
  price: number;
  desc: string;
  icon: string;
}

export const SHOP: readonly ShopItem[] = [
  { id: 'baskets', name: 'Baskets neuves', price: 3000, desc: '+12 % de vitesse', icon: 'chaussures' },
  { id: 'grand-sac', name: 'Grand sac', price: 5000, desc: 'Capacité 4 → 6 articles', icon: 'sacmain' },
  { id: 'lampe', name: 'Lampe frontale', price: 6000, desc: 'On voit plus loin la nuit', icon: 'ampoules' },
  { id: 'telephone', name: 'Téléphone neuf', price: 8000, desc: '4 commandes par tournée au lieu de 3', icon: 'phone' },
  { id: 'velo', name: 'Vélo', price: 15000, desc: '+40 % de vitesse, interdit dans les ruelles', icon: 'velo' },
  { id: 'moto', name: 'Moto', price: 40000, desc: '+80 % de vitesse, interdite dans les ruelles, chutes plus longues', icon: 'zem' },
];

export const VEHICLE_SPEED: Readonly<Record<Vehicle, number>> = { pied: 1, velo: 1.4, moto: 1.8 };

/** Achète un article si les pourboires suffisent. Renvoie vrai si l'achat a eu lieu. */
export function buy(save: SaveData, id: string): boolean {
  const it = SHOP.find((s) => s.id === id);
  if (!it || save.owned.includes(id) || save.wallet < it.price) return false;
  save.wallet -= it.price;
  save.owned.push(id);
  return true;
}

/** Véhicules disponibles (à pied toujours). */
export function vehicles(save: SaveData): Vehicle[] {
  return (['pied', 'velo', 'moto'] as const).filter((v) => v === 'pied' || save.owned.includes(v));
}

/** Options de partie selon les achats et le véhicule choisi. */
export function optionsFor(save: SaveData): GameOptions {
  const has = (id: string): boolean => save.owned.includes(id);
  const vehicle = has(save.vehicle) ? save.vehicle : 'pied';
  return {
    ...DEFAULT_OPTIONS,
    capacity: has('grand-sac') ? 6 : 4,
    maxActive: has('telephone') ? 4 : 3,
    speed: DEFAULT_OPTIONS.speed * (has('baskets') ? 1.12 : 1) * VEHICLE_SPEED[vehicle],
    noRuelles: vehicle !== 'pied',
    noGuide: !save.settings.guide,
  };
}
