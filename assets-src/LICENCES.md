# Licences des assets sources

Chaque fichier d'`assets-src/` (et ce qui en est tiré dans `public/`) avec sa source et sa licence.
Les mêmes informations figurent dans l'écran Crédits du jeu (`src/ui/credits.ts`).

## Personnages

| Fichier(s) | Source | Auteur | Licence |
| --- | --- | --- | --- |
| Microsoft Rocketbox (14 avatars, 15 animations), convertis par `scripts/rocketbox.mjs` dans `public/models/characters/` | https://github.com/microsoft/Microsoft-Rocketbox (clone partiel hors du projet) | Microsoft Corporation | MIT |
| `drive-download-…/` Ultimate Animated Character Pack | https://quaternius.com | Quaternius | CC0 1.0 |

Avatars Rocketbox utilisés : Sports_Male_03 (Koffi), Male_Adult_04, 12, 17, 18, Business_Male_05, Wood_Male_01, Police_Male_01, Business_Female_01, Female_Adult_11, Female_Party_02, Medical_Female_01, Female_Adult_06 et Female_Adult_15 (peau assombrie à la conversion).

## Bâtiments et décor

| Fichier | Source | Auteur | Licence |
| --- | --- | --- | --- |
| `street_shop.glb` « Street Shop » | https://sketchfab.com/3d-models/street-shop-4896f731506e402c81408c4658f30e06 | Mr A McBride (https://sketchfab.com/lobsterfuric) | CC BY 4.0 |
| `stone_atelier__two-storey_shop_with_terrace.glb` « Stone Atelier — Two-Storey Shop with Terrace » | https://sketchfab.com/3d-models/stone-atelier-two-storey-shop-with-terrace-1c17febb34cd4953baf8580a0f842b45 | uliana (https://sketchfab.com/uliana-) | CC BY 4.0 |
| `kenney_city-kit-commercial_2.1/`, `kenney_city-kit-roads/`, `kenney_city-kit-suburban_20/` | https://kenney.nl | Kenney | CC0 1.0 |
| `CorrugatedSteel009_1K-JPG/`, `Plaster003_1K-JPG/` | https://ambientcg.com | ambientCG | CC0 1.0 |

## Benin3D (`benin3d/`)

Source : https://github.com/MuriellekPINSO/Benin3D (Murielle K. Pinso). Le dépôt n'a pas de fichier de licence : **reprise autorisée par l'autrice** (accord transmis par l'utilisateur le 2026-12-23). Préparés par `scripts/benin3d.mjs` (textures, `public/assets/benin/`) et `scripts/build-audio.mjs` (voix copiées dans `audio/calls/` et `audio/lines/`).

| Fichier | Contenu | Origine indiquée par Benin3D |
| --- | --- | --- |
| `textures/ia/facades.webp` | Atlas 8 × 3 de façades (rez-de-chaussée, étages) détourées | Images générées par l'autrice (Higgsfield / Seedream) |
| `textures/ia/tole.jpg`, `dalle.jpg`, `portail.jpg` (portails des concessions ; enduit, sol, tuiles non utilisés) | Détails gris moyen | Idem |
| `textures/ph/sol.jpg`, `bitume.jpg`, `enduit.jpg`, `trottoir.jpg` (+ reliefs `-n`) | Scans playground_sand, asphalt_02, white_stucco_02, pavés | Poly Haven, CC0 1.0 |
| `textures/dantokpa-facade.jpg` | Façade du grand bâtiment du marché (côté nord, `public/assets/benin/dantokpa.webp`) | « Marché Dantokpa (vue arrière) », jbdodane, https://commons.wikimedia.org/wiki/File:March%C3%A9_Dantokpa_(vue_arri%C3%A8re).jpg, **CC BY 2.0** (attribution obligatoire : écran Crédits et CREDITS.md) |
| `personnages/maman.glb`, `vendeuse.glb` | Femmes animées (idle, marche, salut, parle…), ~13 500 triangles, ~0,8 Mo ; clientes devant leur porte (`public/models/benin/`, chargées après le départ) | Modèles générés par l'autrice avec Tripo, à partir d'une description (pas de photo) |
| `personnages/accessoires/bassine-oranges.glb`, `bassine-tomates.glb` | Bassines de fruits sur la tête des porteuses | Idem (Tripo, texte) |
| `audio/voix/01.m4a` à `21.m4a` | Phrases de vendeuses (voix de l'autrice) ; 01-05, 03, 10-12, 14, 19-21 utilisées | Enregistrées par l'autrice |

Exclus volontairement : musiques du dépôt (`agolo.mp3`, œuvre protégée ; `radio.mp3`, origine inconnue), logos de marques réelles, données Google.

Aucun fichier Meshy n'est présent pour l'instant (pas de dossier `assets-src/props/`). Le déposer avec, pour chaque modèle, son lien et sa licence (CC0 ou CC BY 4.0) : il sera ajouté ici et dans les Crédits.

## Marchandises, ustensiles et mobilier (`mint/`)

Source : https://github.com/mintdotgg/free-3d-models (`catalog.json`), modèles Mint, licence **CC0 1.0** (`mint/LICENSE.txt`). Réduits par `scripts/props.mjs` dans `public/assets/props.glb`.

| Fichier | Modèle | Page |
| --- | --- | --- |
| `mint/red-tomato.glb` | Red Tomato | https://mint.gg/free-3d-models/red-tomato |
| `mint/roma-tomato.glb` | Roma Tomato | https://mint.gg/free-3d-models/roma-tomato |
| `mint/whole-red-onion.glb` | Whole Red Onion | https://mint.gg/free-3d-models/whole-red-onion |
| `mint/yellow-onion.glb` | Yellow Onion | https://mint.gg/free-3d-models/yellow-onion |
| `mint/red-chili-pepper.glb` | Red Chili Pepper | https://mint.gg/free-3d-models/red-chili-pepper |
| `mint/green-chili-pepper.glb` | Green Chili Pepper | https://mint.gg/free-3d-models/green-chili-pepper |
| `mint/orange-habanero-pepper.glb` | Orange Habanero Pepper | https://mint.gg/free-3d-models/orange-habanero-pepper |
| `mint/green-plantain.glb` | Green Plantain | https://mint.gg/free-3d-models/green-plantain |
| `mint/banana-bunch.glb` | Banana Bunch | https://mint.gg/free-3d-models/banana-bunch |
| `mint/yam-root.glb` | Yam Root | https://mint.gg/free-3d-models/yam-root |
| `mint/cassava-root.glb` | Cassava Root | https://mint.gg/free-3d-models/cassava-root |
| `mint/sweet-potato.glb` | Sweet Potato | https://mint.gg/free-3d-models/sweet-potato |
| `mint/okra-pods.glb` | Okra Pods | https://mint.gg/free-3d-models/okra-pods |
| `mint/purple-eggplant.glb` | Purple Eggplant | https://mint.gg/free-3d-models/purple-eggplant |
| `mint/whole-pineapple.glb` | Whole Pineapple | https://mint.gg/free-3d-models/whole-pineapple |
| `mint/ripe-mango.glb` | Ripe Mango | https://mint.gg/free-3d-models/ripe-mango |
| `mint/ripe-papaya.glb` | Ripe Papaya | https://mint.gg/free-3d-models/ripe-papaya |
| `mint/whole-orange.glb` | Whole Orange | https://mint.gg/free-3d-models/whole-orange |
| `mint/whole-lime.glb` | Whole Lime | https://mint.gg/free-3d-models/whole-lime |
| `mint/brown-coconut.glb` | Brown Coconut | https://mint.gg/free-3d-models/brown-coconut |
| `mint/fresh-ginger-root.glb` | Fresh Ginger Root | https://mint.gg/free-3d-models/fresh-ginger-root |
| `mint/white-garlic-bulb.glb` | White Garlic Bulb | https://mint.gg/free-3d-models/white-garlic-bulb |
| `mint/striped-watermelon.glb` | Striped Watermelon | https://mint.gg/free-3d-models/striped-watermelon |
| `mint/green-bell-pepper.glb` | Green Bell Pepper | https://mint.gg/free-3d-models/green-bell-pepper |
| `mint/black-nonstick-cooking-pot.glb` | Black Nonstick Cooking Pot | https://mint.gg/free-3d-models/black-nonstick-cooking-pot |
| `mint/stainless-steel-cooking-pot.glb` | Stainless Steel Cooking Pot | https://mint.gg/free-3d-models/stainless-steel-cooking-pot |
| `mint/stainless-steel-soup-ladle.glb` | Stainless Steel Soup Ladle | https://mint.gg/free-3d-models/stainless-steel-soup-ladle |
| `mint/cast-iron-frying-pan.glb` | Cast Iron Frying Pan | https://mint.gg/free-3d-models/cast-iron-frying-pan |
| `mint/ceramic-mixing-bowl.glb` | Ceramic Mixing Bowl | https://mint.gg/free-3d-models/ceramic-mixing-bowl |
| `mint/enamel-camping-kettle.glb` | Enamel Camping Kettle | https://mint.gg/free-3d-models/enamel-camping-kettle |
| `mint/blue-plastic-bucket.glb` | Blue Plastic Bucket | https://mint.gg/free-3d-models/blue-plastic-bucket |
| `mint/wicker-fruit-basket.glb` | Wicker Fruit Basket | https://mint.gg/free-3d-models/wicker-fruit-basket |
| `mint/red-fuel-jerry-can.glb` | Red Fuel Jerry Can | https://mint.gg/free-3d-models/red-fuel-jerry-can |
| `mint/hard-cooler-box.glb` | Hard Cooler Box | https://mint.gg/free-3d-models/hard-cooler-box |
| `mint/low-poly-wooden-supply-crate.glb` | Low Poly Wooden Supply Crate | https://mint.gg/free-3d-models/low-poly-wooden-supply-crate |
| `mint/plastic-stacking-chair.glb` | Plastic Stacking Chair | https://mint.gg/free-3d-models/plastic-stacking-chair |
| `mint/three-legged-wooden-stool.glb` | Three-Legged Wooden Stool | https://mint.gg/free-3d-models/three-legged-wooden-stool |
| `mint/single-metal-bed-frame.glb` | Single Metal Bed Frame | https://mint.gg/free-3d-models/single-metal-bed-frame |
| `mint/wooden-side-table.glb` | Wooden Side Table | https://mint.gg/free-3d-models/wooden-side-table |
| `mint/bed-pillow.glb` | Bed Pillow | https://mint.gg/free-3d-models/bed-pillow |
