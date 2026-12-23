# Dantokpa Dash — règles du projet

Référence complète : `docs/CAHIER_DES_CHARGES.md` (lire seulement les sections utiles à l'étape en cours).

## Stack
Vite + TypeScript strict + Three.js (WebGL 2), Vitest, Howler.js (audio), vite-plugin-pwa. Pas de lib physique (collisions cercle/grille maison), A* maison.
Assets : `.glb` meshopt, textures WebP (KTX-Software absent ; KTX2 à brancher si `toktx` est installé). Chaîne : `npm run assets` → `scripts/build-assets.mjs` lit `assets-src/` et écrit `public/assets/`. Aucun asset chargé sans passer par un script (`build-assets`, `rocketbox`, `props`). Téléchargements seulement à la demande explicite de l'utilisateur.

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

## Assets disponibles (licences : assets-src/LICENCES.md)
- Microsoft Rocketbox (MIT, clone partiel dans ~/Developer/Microsoft-Rocketbox) : `npm run assets:rocketbox` → `public/models/characters/` (koffi, police, f1-f6, m1-m6 en plein/_lod/_far + anims.glb). Squelette Bip01, 1 draw call par perso (atlas 2×2).
- Mint free-3d-models (CC0, `assets-src/mint/`) : `npm run assets:props` → `public/assets/props.glb` (fruits, légumes, ustensiles, meubles).
- Sketchfab CC BY 4.0 (street_shop, stone_atelier) : crédités, pas encore utilisés. Sources et licences : `assets-src/LICENCES.md` et écran Crédits.
- Kenney City Kit Commercial / Roads / Suburban (atlas `colormap.png`) : façades, gratte-ciel, auvents, parasols, poteaux, câbles, arbres.
- ambientCG CorrugatedSteel009 (tôle), Plaster003 (crépi).
- Benin3D (Murielle K. Pinso, reprise autorisée par l'autrice ; `assets-src/benin3d/`) : `npm run assets:benin` → `public/assets/benin/` (atlas de façades de Cotonou, tôle, dalle, portail ; scans Poly Haven CC0 sable, bitume, enduit, pavés). Voix des vendeuses copiées dans `assets-src/audio/calls|lines/` → `npm run audio`. Exclus : musiques du dépôt, logos de marques, données Google.

## Provisoires à remplacer
- Textures WebP au lieu de KTX2 (installer KTX-Software, `toktx`).
- Étals, marchandises lointaines, cartons/bassines/sacs, poteaux, voitures, vélo, moto, faits en code.
- Textures Canvas : terre battue (plan des allées, sable photo par-dessus), bois usé, bâches, rouille.
- Motifs de pagne dessinés dans le shader (pas de vraies textures de tissu).
- Audio : sons de synthèse tant que `assets-src/audio/` est vide. Chaîne prête : `npm run audio` (music.*, ambience.*, sfx/<nom>.*, calls/*.* → public/audio/ + manifest.json ; Opus/WebM + MP3 si ffmpeg, sinon .mp3 copiés). Le jeu remplace chaque son de synthèse par le vrai dès qu'il existe.
- Budgets (draw calls, triangles, FPS) non mesurés sur téléphone : lire le panneau debug (F).
- Pas de LOD des étals/façades (seulement personnages et marchandises).

## À venir (vision de l'utilisateur, à concevoir avec lui)
- Koffi aura une vie à côté des livraisons (école, autres activités) ; le job achat-livraison ne se fera qu'à ses heures libres. Ne pas l'implémenter sans sa conception ; garder téléphone et tournées découplables d'un futur emploi du temps.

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
- Étape 4 (2026-12-22) : FAIT, validée. Nuit 18h→22h (ciel, lune, étoiles, brouillard), ampoules et guirlandes, sapins, enseignes de zone, audio procédural (highlife, ambiance, cris de vendeurs fr-FR).
- Extension ville (2026-12-22) : FAIT, validée (« ça marche, continue »). Monde 96×96 cases, marché 56×56 au centre ; boulevard, avenue, rues ; immeubles Kenney à fenêtres éclairées la nuit (patch shader), petits bâtiments en crépi, lampadaires. Voitures (berlines, minibus) sur la voie de droite, freinent devant Koffi, obéissent aux policiers (podium, IK des bras). Alerte zems (pastilles en bord d'écran + mini-carte). Livraison à la porte de la cliente (adresse), commandes au téléphone (Accepter/Refuser, 10 s, +30 %). Argent de poche (15 000 F) : Koffi paie les articles, la cliente rembourse + pourboire. Dialogues (T, 1-4) : marchandage, friandises et accessoires pour Koffi, policier qui montre le chemin, passants.
  - Choix : livraisons plus longues → robot de test ≥ 4 livraisons sans perte d'étoile ; marge « occupé » 85 % plafonnée à 40 s.
- Étape 5 (2026-12-22) : FAIT. Boutique 6 achats (pourboires cumulés), vélo/moto (IK jambes et bras, ruelles fermées), écran titre avec choix du véhicule, réglages, guide 4 cartes, menu pause.
- Étape 6 (2026-12-23) : FAIT sauf mesures sur téléphone. PWA (vite-plugin-pwa, icône générée par build-assets), mode léger proposé sous 40 FPS, déploiement GitHub Pages (`.github/workflows/deploy.yml`, `BASE_PATH=/DATOKPAVIBES/`) à chaque push sur master : https://tedel12.github.io/DATOKPAVIBES/ (dépôt Tedel12/DATOKPAVIBES).
- Visuel (2026-12-22, demande « réalisme stylisé, fluide ») : AO précalculée (sommets des étals + ombres de contact au sol), ombres calées sur les texels, textures Canvas enrichies (bois usé, bâche délavée/déchirée, tôle rouillée, sol avec traces, crépi abîmé), variation par étal (UV, taille, inclinaison), bâches affaissées, parasols, accessoires instanciés, pagnes à motifs en shader, ciel (soleil bas, brume, nuages), poussière, post-traitement (bloom demi-résolution, étalonnage, vignette) en haute qualité, qualité auto bas/moyen/haut qui baisse en direct sous 32 FPS.
  - Non vérifié à l'œil par Claude (extension Chrome non connectée).
- Boucle « tournées » (2026-12-22, retours utilisateur) : commandes uniquement au téléphone (lot de 3, 4 avec la boutique), achats au marché, chrono lancé à la sortie du marché, livraisons une par une (bandeau d'objectif, chemin vert, balise à la porte), puis retour pour la tournée suivante. Achats : raison affichée quand ça échoue ; vendeuse qui oriente ; bouton « Parler (T) » nommé. Étals : marchandises détaillées à moins de 16 m (2 variantes par zone), vendeuses animées dans le shader (buste, bras qui sert), clientes devant un étal sur trois. Correctifs : shader des pastilles (cause des achats invisibles), panneaux de zone à l'envers.
- Livraison et Rocketbox (2026-12-22) : bouton Remettre (E) avec sac qui passe de Koffi à la cliente (elle attend devant sa porte, fait signe, bulle « Koffi, ici ! »), moto louée 500 F (M) si la cliente est à plus de 45 m, itinéraire vert et flèche de cap sur la mini-carte. Personnages Rocketbox à la place des Quaternius : figées instanciées en 2 niveaux (LOD < 14 m, lointain au-delà), recoloration en shader (teinte, pagne, échelle, foulard/casquette/bonnet). Premier chargement ≈ 5,4 Mo.
  - Intro : Koffi se réveille dans sa chambre (pièce en code sous le sol, meubles Mint), le téléphone sonne, il accepte, se lève, sort ; fondu, il est devant sa maison (porte la plus proche de la 1re sortie, jamais livrée).
  - Choix : conversion FBX en JS pur (FBXLoader + GLTFExporter dans Node), FBX2glTF refusé. Pas d'animation de chute Rocketbox : réactions procédurales.
  - Points fragiles : orientation/échelle des props Mint (bornes recalées au chargement) ; animation « Standup » non vérifiée à l'œil (SwiftShader lent).
- Finitions (2026-12-23) : props Mint sur les étals proches (vivres, épices, quincaillerie, chaises/tabourets des vendeuses) via un atlas 8×8 construit au chargement (`build/mint.ts`, 1 appel de dessin par zone et variante). Contour orange de Koffi quand il est caché (2e SkinnedMesh, test de profondeur inversé). Reflets d'ampoules dans les flaques la nuit (shader). Équilibrage : trajets de livraison ×1,3 + 6 s (`LEG_SLACK`) ; robot à 70 % de vitesse : 3 à 5 livraisons, marge 37-61 %. Crochets dev `__dd.skipIntro()`, `__dd.setTime(s)`.
  - Non vérifié à l'image (serveur de dev arrêté) : props Mint, contour, flaques.
- Benin3D, 1re passe (2026-12-23) : maisons de Cotonou en code (`build/houses.ts`) à la place des immeubles Kenney (sauf 30 % des tours) et des blocs de remplissage : atlas de façades (rideaux métalliques, portails, persiennes, balcons), enduit photo, acrotères, citernes, cages d'escalier, fers à béton, petites maisons à toit de tôle ; 1 appel de dessin par carré de 48 m. Goudron, pavés et sable du marché en photo (`build/benin.ts`, `addGroundDetail`). Voix enregistrées : 6 cris + répliques (accueil, rabais, au revoir, pas d'argent, « Non merci »). Contour de Koffi corrigé (stencil : plus de rayures orange sur son propre corps). Appels plus espacés (offre 18 s, 7-12 s après un oui, 10-16 s après un non). Premier chargement ≈ 6,4 Mo.
  - Vérifié à l'image (Chrome sans interface, GPU Metal) : rue de jour et de nuit, façades, contour.
  - Suite (même jour) : échange à l'achat (`render/exchange.ts` : billet vers la vendeuse, pastille de l'article en arc vers la main de Koffi) ; bord des rues (`build/street.ts` : kiosques de dépôt-retrait, kpayo, vulcanisateurs, conteneurs, enseignes inventées ; 2 appels de dessin ; réplique du kiosque au passage) ; averses (`game/weather.ts` testé, une soirée sur deux ; `render/rain.ts` animé dans le shader ; ciel gris, brume, sol mouillé, bruit de pluie). Crochets dev `__dd.exchange(item)`, `__dd.rain(v)`, `__dd.city()`, `__dd.scene()`.
  - Suite : concessions (40 % des maisons de 3 cases sans porte de cliente : mur de clôture 2,4 m, portail en tôle photo teinté, maison en retrait, manguier) ; bordure du marché : côté nord = grand bâtiment Dantokpa (photo jbdodane CC BY 2.0, répétée en miroir, `dantokpaBuilding` dans market.ts), 3 autres côtés = maisons de Cotonou R+1/R+2 tournées vers les étals (Kenney gardé en repli sans textures Benin3D). Crochet dev `__dd.yaw(y)`.
  - Fin de Benin3D (même jour) : clientes à leur porte = maman et vendeuse Tripo (`assets/tripo.ts`, ~13 500 triangles, clips remis sur place, chargées après le départ, jamais en qualité basse, repli Rocketbox) ; vraies bassines d'oranges et de tomates sur les porteuses ; inscriptions « ROCKETBOX 10 » effacées du maillot de Koffi (`eraseJersey` dans rocketbox.mjs). Premier chargement inchangé (≈ 6,6 Mo), +1,8 Mo chargés ensuite. Crochet dev `__dd.obstacles()`.
  - Retours utilisateur (même jour) : en ville avec des achats à faire, itinéraire vers le marché sur la mini-carte (entrée marquée) et bandeau « Va au marché » ; vélo gratuit pendant les tournées seulement (V ou bouton, ×1,4, rangé à la fin de la tournée ; la moto payante reste) ; Koffi peut marcher (Maj au clavier, joystick à mi-course : 0,36 × la course).
  - Point fragile : un test robot peut dépasser son délai si le processeur est chargé (Chrome sans interface ouvert) ; relancé seul, il passe.
