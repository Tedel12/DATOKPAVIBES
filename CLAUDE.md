# Dantokpa Dash — règles du projet

Référence complète : `docs/CAHIER_DES_CHARGES.md` (lire seulement les sections utiles à l'étape en cours).

## Stack
Vite + TypeScript strict + Three.js (WebGL 2), Vitest, Howler.js (audio), vite-plugin-pwa. Pas de lib physique (collisions cercle/grille maison), A* maison.
Assets : `.glb` meshopt, textures WebP (KTX-Software absent ; KTX2 à brancher si `toktx` est installé). Chaîne : `npm run assets` → `scripts/build-assets.mjs` lit `assets-src/` et écrit `public/assets/`. Aucun asset chargé sans passer par ce script. Claude ne télécharge rien.

## Règles de code
- Pas d'emojis dans le code : icônes SVG dans `src/ui/icons.ts`.
- La logique de jeu (`src/world/` hors `build/`, `src/game/`, `src/core/rng.ts`) **ne dépend pas de Three.js** : testable avec Vitest. Les modules 3D lisent l'état et l'affichent.
- Boucle à pas fixe 60 Hz séparée du rendu. Code commenté en français. Petits commits.

## Direction artistique (section 8)
3D stylisée texturée, lisible. Couleurs de pagne saturées pour personnages, marchandises, objectifs ; décor plus désaturé. Dangers en rouge/orange. Koffi = silhouette la plus vive (t-shirt orange). Caméra 3e personne : ~5 m derrière, 3,5 m de haut, plongée 20-25°, ne traverse jamais un mur (se rapproche). Bâches entre caméra et Koffi semi-transparentes. HUD en HTML/CSS : cartes blanches arrondies, typo ronde grasse, accents orange et indigo. Nuit 18h→22h (4 min réelles), max 3 vraies lumières, halos en sprites additifs.

## Budgets (section 11)
Premier chargement ≤ 8 Mo (léger ≤ 5) ; JS gzip ≤ 400 Ko ; .glb ≤ 2,5 Mo ; textures ≤ 2,5 Mo ; audio ≤ 1,5 Mo. Draw calls ≤ 120 (léger 60) ; triangles ≤ 250 k (léger 100 k) ; ≤ 12 persos animés (léger 6). DPR ≤ 1,5 (léger 1). 60 FPS visés, jamais < 30. Mode léger proposé si < 40 FPS pendant 5 s.

## Architecture (section 12)
`src/core` (loop, rng, input, events, save, quality) · `src/assets` (loader, characters) · `src/world` (grid, generator, pathfinding, catalog, kit, build/, pagne-textures) · `src/entities` · `src/game` · `src/render` · `src/audio` · `src/ui` · `tests/`.

## Assets disponibles (assets-src/, tous CC0)
- Quaternius Ultimate Animated Characters (glTF, squelette commun 23 os, anims Idle/Walk/Run/PickUp/Death/StandUp…). Koffi = Casual_Male retexturé ; p1…p8 = variantes de foule.
- Kenney City Kit Commercial / Roads / Suburban (atlas `colormap.png`) : façades, gratte-ciel, auvents, parasols, poteaux, câbles, arbres.
- ambientCG CorrugatedSteel009 (tôle), Plaster003 (crépi).

## Provisoires à remplacer
- Textures WebP au lieu de KTX2 (installer KTX-Software).
- Étals, marchandises, poteaux électriques faits en code (pas de pièce équivalente dans les packs).
- Sol en terre battue peint en Canvas (pas de texture CC0 de terre dans assets-src).

## Journal d'avancement
- 2026-12-22 : projet initialisé (Vite, TS strict, Three.js, Vitest, ESLint, Prettier), chaîne d'assets opérationnelle (2,44 Mo).
- Étape 1 (2026-12-22) : FAIT. Générateur (artères, allées, ruelles bouchées au hasard, 5 zones Voronoï, 4 sorties au bout des artères, BFS), A*, Koffi (Casual_Male retexturé + casquette + sac, Idle/Walk/Run mélangées), caméra 3e personne avec lancer de rayon sur la grille, bâches d'allée à opacité par instance (attribut aFade), façades Kenney teintées par instance, enseignes en atlas Canvas, câbles en LineSegments. Validé à l'œil par l'utilisateur. JS 189 Ko gzip, assets 2,44 Mo.
  - Choix : touches lues par `e.code` (position physique) → ZQSD en AZERTY = WASD en QWERTY. Graine dans l'URL (`#seed=`).
  - Points fragiles : orientation des façades Kenney (supposée face +z), ombre non calée sur les texels (scintillement possible).
- Étape 2 (2026-12-22) : FAIT. Commandes (1-4 articles, chrono = plus court trajet par permutations + étal le plus proche / 5 m/s × 1,6→1,25 + 8 s, + marge de 60 % du temps restant des autres commandes plafonnée à 20 s), ramassage 0,6 s dans un cercle de 1,05 m, livraison à 3,2 m de la sortie, combos, record. HUD HTML (capsule, cartes, mini-carte Canvas orientée caméra), pastilles d'articles en billboards instanciés (3 étals les plus proches par article), chemin lumineux (A* + Chaikin), portails de sortie avec colonne de lumière, confettis. Test robot : une partie complète suivie au guide finit sans perdre les 3 étoiles.
  - Retours utilisateur intégrés : diagonales (recentrage caméra coupé quand on pousse de côté), foule (vendeuses figées instanciées par variante + 8 passants animés, 3 en léger), Koffi lissé avec baskets modélisées, proportions tête/poings à 0,82.
  - Choix : personnages fusionnés en un seul maillage à couleurs par sommet (attribut aKind : peau/haut/bas/cheveux) → 1 draw call chacun ; foule simplifiée ~2 000 triangles au build ; pistes d'échelle des animations retirées.
  - Points fragiles : noms d'os nettoyés par Three.js (« Foot.L » → « FootL »), utiliser findBone.
- Étape 3 (2026-12-22) : FAIT, validée par l'utilisateur. Logique pure dans `game/obstacles.ts` (agrège zem, porteuse, flaque, vendeuse, foule dense ; renvoie speed/grip/frozen/down). Zems : remontent l'artère entière sur une des 3 voies, alerte 1,5 s (flèches rouges clignotantes), 12 m/s, chute 2 s + article perdu + combo à x1. Porteuses : 0,9 m/s aller-retour, arrêt 0,8 s (en véhicule : bassine tombée, combo perdu). Flaques : vitesse ×0,5, adhérence ×0,25. Vendeuses insistantes (8 max, cercle 3 m) : ×0,6 jusqu'à « Non merci ! », offre 40 % du temps à 300 F. Foule dense : 3 zones à 20h, 4 à 21h, ×0,75.
  - Choix : zem et conducteur fabriqués en code (chemise jaune des zémidjans) ; bordures rouge/blanc peintes au sol le long des artères ; foule dense placée en anneau (centre praticable).
