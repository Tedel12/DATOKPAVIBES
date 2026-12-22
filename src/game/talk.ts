// Discussions : répliques, marchandage et petits achats pour Koffi. Pas de Three.js.
import type { Rng } from '../core/rng';
import type { ZoneId } from '../world/catalog';

export type Speaker = 'vendeuse' | 'policier' | 'passant';

/** Rayon (m) dans lequel Koffi peut parler à quelqu'un. */
export const TALK_RADIUS = 2.4;

export const LINES: Record<Speaker, string[]> = {
  vendeuse: [
    'Bonsoir mon fils ! Ça va un peu ?',
    "Approche, c'est la bonne qualité ici.",
    'Les affaires marchent ce soir, Dieu merci.',
    "Tu cours trop ! Prends ton temps, le marché ne va pas partir.",
    "C'est pour ta maman ? Je te fais un bon prix.",
  ],
  policier: [
    'Bonsoir petit. On traverse au passage, hein !',
    'Les zems roulent trop vite ce soir, fais attention.',
    "Attends que je lève la main avant de traverser.",
    'Le boulevard est chargé à cause des fêtes.',
  ],
  passant: [
    'Il fait chaud ce soir, hein !',
    'Ce zem-là a failli me renverser !',
    "Dantokpa, c'est le plus grand marché de la sous-région, tu savais ?",
    'Tu livres pour qui ? Moi aussi j\'ai faim.',
    'Bonne fête à toi, petit !',
    'Les guirlandes sont jolies cette année.',
  ],
};

export function pickLine(rng: Rng, who: Speaker): string {
  return rng.pick(LINES[who]);
}

/** Propositions de marchandage : rabais demandé et chance que la vendeuse accepte. */
export const HAGGLE = [
  { off: 0.1, chance: 0.9, label: '-10 %' },
  { off: 0.25, chance: 0.5, label: '-25 %' },
  { off: 0.4, chance: 0.15, label: '-40 %' },
] as const;

/** Arrondi au multiple de 50 F (pas de petite monnaie au marché). */
export const round50 = (v: number): number => Math.max(50, Math.round(v / 50) * 50);

/**
 * Tentative de marchandage. Si la vendeuse refuse, elle se vexe : +10 % sur son prix
 * pour le reste de la soirée (et on ne peut plus marchander chez elle).
 */
export function haggle(rng: Rng, price: number, choice: number): { ok: boolean; price: number } {
  const h = HAGGLE[choice];
  if (rng.chance(h.chance)) return { ok: true, price: round50(price * (1 - h.off)) };
  return { ok: false, price: round50(price * 1.1) };
}

/** Ce que Koffi peut s'acheter pour lui (avec son argent de poche). */
export interface Treat {
  id: string;
  name: string;
  zone: ZoneId;
  price: number;
  /** boost : effet pendant la partie ; cosmetic : gardé dans la sauvegarde. */
  kind: 'boost' | 'cosmetic';
  desc: string;
}

export const TREATS: readonly Treat[] = [
  { id: 'bissap', name: 'Bissap glacé', zone: 'vivres', price: 300, kind: 'boost', desc: '+15 % de vitesse pendant 30 s' },
  { id: 'kluikui', name: 'Klui-klui', zone: 'epices', price: 200, kind: 'boost', desc: 'Sprint rechargé tout de suite' },
  { id: 'casquette-wax', name: 'Casquette en wax', zone: 'pagnes', price: 2500, kind: 'cosmetic', desc: 'Casquette aux couleurs du pagne' },
  { id: 'lunettes', name: 'Lunettes de soleil', zone: 'friperie', price: 1500, kind: 'cosmetic', desc: 'Pour la classe' },
  { id: 'bracelet', name: 'Bracelet en perles', zone: 'quincaillerie', price: 800, kind: 'cosmetic', desc: 'Perles jaunes et vertes' },
];

export const BOOST_TIME = 30;
export const BOOST_SPEED = 1.15;

/** Petits pourboires des passants sympathiques (rare). */
export function passerGift(rng: Rng): number {
  return rng.chance(0.12) ? rng.pick([100, 100, 200, 250]) : 0;
}
