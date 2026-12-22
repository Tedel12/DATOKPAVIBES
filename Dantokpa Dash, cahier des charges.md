# Dantokpa Dash, cahier des charges

Dec 22, 2026 · @Ben Ephraïm

Ce document est la référence du projet. Il est écrit pour être exporté en Markdown et posé dans le dépôt sous `docs/CAHIER_DES_CHARGES.md`, pour que Claude Code puisse le lire à chaque session. Les prompts à coller dans Claude Code sont à la fin.

## 1. Le concept en bref

**Pitch :** le 24 décembre au soir, toutes les familles de Cotonou passent leurs commandes de dernière minute. Tu joues Koffi, jeune livreur au marché Dantokpa. Tu as jusqu’à la fermeture pour récupérer les articles dans les allées et les livrer à temps. Plus tu es rapide, plus les pourboires tombent, et plus la nuit avance, plus le marché devient chaud.

- **Genre :** jeu d’arcade de course contre la montre, en 3D stylisée et texturée, caméra derrière Koffi.
- **Plateforme :** navigateur web, d’abord sur téléphone Android, aussi sur ordinateur. Installable comme une appli (PWA).
- **Durée d’une partie :** environ 4 minutes. On doit avoir envie de relancer tout de suite.
- **Public :** tout le monde, avec une saveur béninoise forte que les Béninois reconnaissent et que les autres découvrent.

### Faut-il modéliser tout le vrai marché en 3D ?

Non. Le jeu **évoque** le marché au lieu de le copier : un marché généré par le code à chaque partie, avec des zones reconnaissables (pagnes, vivres, épices et piments, quincaillerie, friperie), des allées étroites et de grandes artères où passent les zems. Le rendu est une 3D stylisée et texturée, au niveau d’un bon jeu mobile : façades colorées, enseignes peintes, étals sous bâches, personnages en pagne. On l’obtient avec un kit d’une trentaine de pièces 3D réutilisées et assemblées par le code, et des textures regroupées et compressées, pour rester léger (sections 8, 10 et 11).

### Originalité

Tout ce qui fait l’identité du jeu est créé pour lui : Koffi, les clientes, les vendeuses, les motifs de pagne (motifs géométriques inventés, pas de reproduction de motifs de marques existantes), les enseignes, la musique et les voix. Les pièces de décor et les bases de personnages viennent de packs sous licence CC0 (libres, sans attribution obligatoire), retexturées aux couleurs du jeu et listées dans `CREDITS.md`. Un autre jeu web 3D sur Cotonou sert seulement de repère pour le niveau de rendu visé : rien n’en est repris, ni nom, ni interface, ni personnage, ni texte.

## 2. Une partie, du début à la fin

1. **Écran titre :** vue du marché au coucher du soleil, musique, bouton « Jouer ». La meilleure note et les pourboires gagnés sont affichés.
2. **Départ à 18h00 (heure du jeu) :** Koffi démarre à l’entrée principale. Son téléphone vibre : première commande.
3. **Une commande :** une cliente (prénom inventé), une liste de 1 à 4 articles, un point de livraison (une des 4 sorties du marché : station de taxis, parking, embarcadère de la lagune, rue commerçante) et un chrono propre à la commande.
4. **Ramasser :** chaque article est vendu dans les étals de sa zone. Une icône flotte au-dessus des étals qui l’ont. Koffi s’arrête 0,6 s dans le cercle de l’étal (un anneau se remplit) et l’article va dans son sac.
5. **Livrer :** Koffi rejoint le point de livraison avec tous les articles. Pourboire, confettis, son de caisse et de clochette de Noël.
6. **En parallèle :** jusqu’à 3 commandes actives à la fois (2 au départ). Le joueur choisit l’ordre, c’est là que se joue la stratégie.
7. **Réputation :** 3 étoiles. Chaque commande ratée enlève une étoile. À 0 étoile, la partie s’arrête.
8. **Fin à 22h00 (heure du jeu) :** le marché ferme. Bilan : commandes livrées, meilleur combo, pourboires, nouveau record ou non. Bouton « Rejouer » et bouton « Boutique ».

**Horloge :** 4 minutes réelles = 18h00 → 22h00. La nuit tombe progressivement (voir section 8). La dernière minute (21h00 → 22h00) est le rush : commandes plus nombreuses, chronos plus courts, foule plus dense, musique légèrement accélérée.

**Chrono d’une commande :** calculé par le code à partir du plus court chemin (A\*) qui passe par tous les articles puis la sortie, divisé par la vitesse de Koffi, multiplié par 1,6, plus 8 secondes. La difficulté monte en baissant ce multiplicateur au fil de la soirée (1,6 → 1,25). Ainsi une commande est toujours faisable, mais jamais facile.

## 3. Contrôles

### Téléphone

- **Joystick flottant** sur la moitié gauche de l’écran, là où le pouce se pose. Le déplacement est relatif à la caméra : pousser vers le haut fait avancer Koffi droit devant à l’écran.
- **Glisser sur la moitié droite** fait tourner la caméra autour de Koffi. Elle se recentre seule derrière lui après 1,5 s sans toucher.
- **Bouton Sprint** à droite : accélération de 1,5 s, recharge 4 s.
- **Bouton « Non merci ! »** à droite, qui n’apparaît que quand une vendeuse te retient.
- **Vibration courte** (Android) au ramassage, à la livraison et aux collisions.
- **Paysage conseillé**, portrait géré. Boutons d’au moins 48 px.

### Clavier et souris

- Déplacement : ZQSD (AZERTY), WASD et flèches, relatif à la caméra.
- Caméra : clic droit maintenu et glissé.
- Sprint : Espace. « Non merci ! » : E. Pause : Échap. Debug perf : F.

### Règles de ressenti

Koffi accélère et freine en douceur, glisse le long des étals au lieu de se bloquer, et tourne vite. La caméra suit sans à-coups et ne traverse jamais un mur ou un étal : elle se rapproche de Koffi à la place. Le jeu doit être agréable à contrôler avant d’être joli.

## 4. Le marché : génération des allées

- **Grille :** 40 × 40 cases de 2 m, soit un marché de 80 m de côté. Chaque case est une allée, un étal, un mur ou une sortie.
- **Graine :** un générateur pseudo-aléatoire à graine (mulberry32). Même graine = même marché, utile pour le débogage et plus tard pour un défi du jour commun à tous les joueurs.
- **Étapes de génération :**
  1. Tracer 2 à 3 grandes artères (3 cases de large) qui traversent le marché. Ce sont les seules où passent les zems.
  2. Découper le reste en blocs, puis creuser des allées secondaires (2 cases) et des ruelles (1 case) entre les blocs.
  3. Répartir 5 zones (pagnes, vivres, épices et piments, quincaillerie, friperie) en régions contiguës, chacune avec sa couleur de bâche dominante.
  4. Poser les étals le long des allées et leur attribuer des articles de leur zone (chaque article existe dans au moins 3 étals).
  5. Placer les 4 sorties sur les bords, reliées à une artère.
  6. Vérifier par un parcours en largeur (BFS) que toutes les allées sont reliées. Sinon, régénérer.
  7. Placer flaques, vendeuses insistantes, trajets des porteuses et points de passage des zems.
- **Catalogue d’articles (premier jet) :** pagne wax, pagne kente, sac de riz, igname, tomates, huile rouge, piment, gingembre, poisson fumé, poulet, guirlande, ampoules, piles, casserole, chaussures, chemise, sac à main, jouet. Une petite icône dessinée en code ou en emoji stylisé pour chacun.
- **Lisibilité :** chaque zone doit se reconnaître d’un coup d’œil, par sa couleur et ses objets posés (piles de pagnes, sacs de riz, paniers rouges de piments, casseroles accrochées, cintres de friperie).

**Bordure et hauteur :** le marché est entouré d’une rangée de façades de 2 à 3 étages qui ferment l’horizon et donnent l’échelle, avec au loin quelques immeubles plus hauts en silhouettes simples. Des bâches couvrent une partie des allées à 3 m de haut. Elles deviennent semi-transparentes quand elles passent entre la caméra et Koffi.

## 5. Obstacles et personnages

| Obstacle | Comportement | Effet sur Koffi |
| --- | --- | --- |
| Porteuse avec bassine | Marche lentement le long d’un trajet dans les allées | Collision : Koffi s’arrête 0,8 s. À vélo ou à moto, la bassine tombe : combo perdu |
| Zem | Traverse une grande artère à 12 m/s, annoncé 1,5 s avant par un klaxon et une flèche au sol (et un phare la nuit) | Collision : Koffi est à terre 2 s et perd un article au hasard |
| Flaque | Fixe, plus nombreuses dans certaines parties | Ralentit de 50 % et fait glisser |
| Vendeuse insistante | Zone de 3 m autour de son étal, bulle « Viens voir, prix d’ami ! » | Koffi ralenti de 40 % tant qu’il n’a pas appuyé sur « Non merci ! ». Parfois, elle propose un article dont tu as besoin : accepter fait gagner du temps mais coûte des pourboires |
| Foule | Zones denses qui apparaissent à partir de 20h | Ralentit de 25 % |

- **Koffi :** jeune livreur original, t-shirt orange vif, casquette, sac en bandoulière qui gonfle avec les articles. Il part d’une base humanoïde CC0 retexturée. Ses animations (attente, marche, course, sprint, ramassage, chute, relève) sont partagées avec tous les personnages, et le code ajoute les réactions (pencher dans les virages, petit rebond).
- **Les gens du marché :** 6 à 8 variantes tirées de la même base (tenues en pagne, gèles, foulards, maillots, couleurs de peau variées). Ils ne sont animés que près de Koffi. Au loin, ils sont figés ou cachés par le brouillard.

## 6. Score, combos et pourboires

- **Pourboire de base :** 500 F (monnaie du jeu, fictive) par article livré.
- **Livraison rapide :** s’il reste plus de 50 % du chrono, bonus « Rapide ! » de +50 %.
- **Combo :** chaque livraison faite moins de 20 s après la précédente fait monter le multiplicateur (x1 → x5). Une commande ratée ou une collision avec un zem le remet à x1.
- **Score de la partie :** somme des pourboires multipliés. Le meilleur score est sauvegardé.
- **Retour visuel :** chiffres qui sautent, confettis, compteur de combo qui grossit et change de couleur, petite secousse d’écran.

## 7. Progression

Les pourboires gagnés s’accumulent d’une partie à l’autre et s’achètent dans la boutique entre deux parties.

| Achat | Prix (F du jeu) | Effet |
| --- | --- | --- |
| Baskets neuves | 3 000 | +12 % de vitesse |
| Grand sac | 5 000 | Capacité 4 → 6 articles |
| Lampe frontale | 6 000 | On voit plus loin la nuit |
| Téléphone neuf | 8 000 | 3 commandes actives au lieu de 2 |
| Vélo | 15 000 | +40 % de vitesse, mais interdit dans les ruelles d’une case |
| Moto | 40 000 | +80 % de vitesse, interdite dans les ruelles, et les collisions coûtent plus cher |

Le vélo et la moto ne sont pas toujours meilleurs : ils obligent à passer par les grandes allées, là où sont les zems. Le joueur choisit son véhicule avant chaque partie. C’est le choix qui donne de la profondeur au jeu.

## 8. Direction artistique, caméra et interface

**Le parti pris :** une 3D stylisée et texturée, colorée et lisible, au niveau d’un bon jeu mobile, sans viser le réalisme. Les formes restent simples ; la richesse vient des textures peintes, de la lumière et d’un décor qui raconte Cotonou. Une simple capture d’écran doit suffire à comprendre où on est, où aller et ce qui est dangereux.

### Ce qu’on voit à l’écran

- **Les étals :** structures en bois usé sous bâches bleues, orange ou rayées, parasols, tôles ondulées. Marchandises par zone : piles de pagnes, sacs de riz, tas d’ignames, paniers rouges de piments, casseroles suspendues, cintres de friperie, guirlandes à vendre.
- **Les façades autour :** crépi coloré (ocre, rose, bleu ciel, vert d’eau), balcons à balustres, portails métalliques peints, murs de clôture, poteaux électriques et câbles, enseignes peintes à la main avec des textes inventés, par exemple « Chez Tantie Rosine, pagnes » ou « Quincaillerie La Providence ».
- **Les personnages :** proportions humaines à peine stylisées (tête un peu plus grande), peaux bien rendues, tenues en pagne aux motifs vifs, gèles, foulards, maillots de foot sans logo réel.
- **Les matières :** textures de 512 à 1024 px, peintes ou tirées de photos CC0 simplifiées : terre battue, bois, tôle, crépi, béton. La nuit, les flaques reflètent les ampoules (reflet simple).
- **Noël :** guirlandes, sapins en plastique devant certains étals, bonnets rouges sur quelques vendeurs.
- **Palette :** couleurs de pagne saturées pour les personnages, les marchandises et les objectifs ; décor un peu plus désaturé pour qu’ils ressortent ; halos jaunes chauds sur bleu nuit le soir.

### La nuit qui tombe

- 18h00 : ciel clair, soleil bas et chaud, ombres longues.
- 19h00 : crépuscule violet et rose, premières ampoules allumées.
- 20h00 : nuit, guirlandes qui clignotent, ampoules nues au-dessus des étals, phares des zems.
- 21h00 : nuit profonde, on voit bien surtout dans les flaques de lumière. Le brouillard se resserre et la lampe frontale devient précieuse.

Les lumières des étals sont simulées (halo en sprite additif et tache de lumière au sol). Au plus 3 vraies lumières dans la scène.

### Lisibilité au premier coup d’œil

- **Zones :** chaque zone a sa couleur de bâche et un grand panneau suspendu à son entrée, avec une icône et son nom.
- **Objectifs :** les étals qui vendent un article de tes commandes portent une pastille ronde blanche avec l’icône de l’article, visible de loin, et un cercle lumineux au sol.
- **Dangers :** en rouge et orange. Bandes de traversée au sol pour les zems, cercle orange autour des vendeuses insistantes.
- **Koffi :** c’est la silhouette la plus vive de l’écran. Un léger contour le garde visible quand un étal le cache.

### Caméra

Troisième personne, derrière et au-dessus de Koffi : environ 5 m derrière, 3,5 m de haut, regard plongeant de 20 à 25° vers un point un peu devant lui. On garde l’immersion d’une vue de rue tout en voyant les allées devant soi, ce qui manque aux vues trop basses dans un dédale. La caméra se recentre doucement dans le sens de la course, se rapproche dans les ruelles au lieu de traverser les étals, et recule un peu à vélo ou à moto avec un champ de vision plus large.

### Interface (HUD)

En HTML et CSS par-dessus le jeu : cartes blanches arrondies, ombres douces, typographie ronde et grasse, accents orange de Koffi et indigo de nuit.

- **En haut à gauche :** une capsule avec les pourboires (F), l’heure du jeu (18:42) et les 3 étoiles de réputation.
- **En haut au centre :** les cartes de commande, avec le prénom de la cliente, les icônes des articles (cochées au ramassage), la sortie de livraison et une barre de chrono qui passe du vert au rouge. Toucher une carte en fait l’objectif suivi.
- **En haut à droite :** une mini-carte ronde, orientée comme la caméra, dessinée depuis la grille : allées, zones en couleur, Koffi en flèche, articles à prendre, sortie, artères des zems.
- **Au sol :** un chemin lumineux animé vers le prochain article ou la sortie de la commande suivie. Il peut être coupé dans les réglages en échange de +10 % de pourboires.
- **À droite :** boutons Sprint, « Non merci ! » et menu.
- **Au-dessus des têtes :** bulles courtes des vendeuses et des clientes.
- **Prise en main :** au premier lancement, 4 cartes courtes (bouger, ramasser, livrer, éviter), avec un lien pour masquer le guide.
- **Mode léger :** si le jeu tombe sous 40 images par seconde pendant 5 s, une carte propose de passer en mode léger, avec deux boutons.

## 9. Ambiance sonore

Le son fait la moitié de l’immersion. Budget total audio : 1,5 Mo maximum.

- **Musique :** une boucle festive de 90 à 120 s, dans l’esprit des rythmes béninois et afro-pop. À composer toi-même ou avec un musicien ami, ou à prendre sous licence libre (CC0) claire. Pas de musique existante protégée. La boucle accélère légèrement dans la dernière minute.
- **Fond de marché :** brouhaha en boucle de 30 s, plus fort dans les zones denses.
- **Cris de vendeurs :** 15 à 25 phrases courtes (1 à 2 s), en fon et en français, enregistrées au téléphone avec des proches. C’est authentique et sans souci de droits. Elles sont jouées près des étals, avec un son spatialisé (plus fort et du bon côté quand on passe devant).
- **Effets :** ramassage (petit pop), livraison (caisse et clochette), klaxon de zem, éclaboussure, bassine qui tombe, montée de combo, vibration du téléphone pour une nouvelle commande.
- **Formats :** Opus en WebM avec repli MP3 pour les vieux iPhone.
- **Règle mobile :** aucun son avant le premier toucher de l’écran (contrainte des navigateurs). Le bouton « Jouer » débloque l’audio.

## 10. Stack technique et pourquoi

Le rendu texturé tient dans un jeu léger grâce à trois choses : un petit kit de pièces 3D réutilisées partout, des textures compressées qui restent compressées dans la carte graphique, et un mode léger automatique.

| Besoin | Choix | Pourquoi |
| --- | --- | --- |
| Moteur 3D | Three.js (WebGL 2) | Environ 170 Ko gzip, charge nativement glTF, KTX2 et meshopt. Babylon.js est bien plus lourd, Godot exporté pour le web pèse des dizaines de Mo, Phaser ne fait pas de 3D |
| Modèles | glTF binaire (.glb) compressé meshopt | Décodeur minuscule et rapide, compresse aussi les animations. Draco ne compresse que la géométrie et son décodeur est plus lourd |
| Textures | KTX2 (Basis ETC1S) en atlas | Restent compressées sur la carte graphique : 4 à 6 fois moins de mémoire qu’un PNG, et un atlas réduit le nombre de draw calls |
| Chaîne d’assets | gltf-transform en ligne de commande, au build | Redimensionne, fusionne et compresse en une commande. Le KTX2 demande KTX-Software installé sur ta machine ; à défaut, WebP |
| Retouches 3D | Blender (gratuit), optionnel | Recolorer une pièce, habiller Koffi, exporter en .glb |
| Personnages | Une base humanoïde CC0 riggée, un seul squelette | Toutes les animations servent à tous les personnages |
| Matériaux | MeshStandardMaterial et carte d’environnement générée dans le code en qualité haute, MeshLambertMaterial en mode léger | Beau sans télécharger d’image HDR |
| Ombres | Une ombre directionnelle de 1024 px autour de Koffi en qualité haute, disques sombres en mode léger | La seule ombre qui compte est près du joueur |
| Effets (optionnel) | postprocessing (pmndrs) | Bloom des ampoules en qualité haute seulement |
| Mini-carte | Canvas 2D dessiné depuis la grille | Presque gratuit, pas de second rendu 3D |
| Outil de build | Vite | Rechargement à chaud, test sur ton téléphone en Wi-Fi avec `npm run dev -- --host` |
| Langage | TypeScript strict | Moins de bugs dans un code que Claude Code va beaucoup modifier |
| Audio | Howler.js | Environ 10 Ko gzip, gère le déblocage audio sur mobile et le son spatial simple |
| Physique | Aucune librairie | Collisions cercle contre grille faites maison |
| Chemins | A\* maison sur la grille | Chronos, chemin lumineux au sol, trajets des porteuses |
| Tests | Vitest | Génération, RNG, règles de score |
| Hors ligne et installation | vite-plugin-pwa | Assets téléchargés une fois puis gardés en cache, important pour les forfaits data |
| Sauvegarde | localStorage | Meilleur score, pourboires, achats, réglages, dans un objet JSON versionné |
| Hébergement | Cloudflare Pages, Netlify ou GitHub Pages | Gratuit, HTTPS, déploiement à chaque push |

### D’où viennent les modèles et les textures

- **Décor et objets :** packs CC0 de [Kenney](https://kenney.nl) et de [Quaternius](https://quaternius.com), retexturés aux couleurs du jeu.
- **Personnages :** une base humanoïde animée CC0 de Quaternius. Pour une animation qui manque, Mixamo est gratuit avec un compte Adobe : vérifie ses conditions avant de l’utiliser.
- **Matières :** textures CC0 de [Poly Haven](https://polyhaven.com) et [ambientCG](https://ambientcg.com), réduites à 512 ou 1024 px.
- **Motifs de pagne et enseignes peintes :** générés par le code (Canvas 2D) ou dessinés par toi. Un générateur d’images par IA est possible si ses conditions autorisent l’usage dans un jeu.
- **Règles :** rien n’est pris dans un jeu existant ; chaque pack est noté dans `CREDITS.md` avec son auteur et sa licence, vérifiée sur sa page au moment du téléchargement ; Claude Code ne télécharge rien lui-même, c’est toi qui déposes les packs dans `assets-src/`.

**Plus tard (V2) :** classement en ligne et défi du jour (même graine pour tous), par exemple avec Supabase ou Cloudflare D1.

## 11. Budget de poids et de performance

Le premier chargement pèse 8 Mo au plus, surtout à cause des textures et des personnages animés. Ensuite, tout reste en cache et la partie suivante démarre sans rien télécharger.

| Mesure | Qualité haute | Mode léger |
| --- | --- | --- |
| Premier chargement total (objectif 6 Mo) | 8 Mo maximum | 5 Mo maximum (textures 512 px) |
| JavaScript après build (gzip) | 400 Ko maximum | idem |
| Décodeurs meshopt et KTX2 | environ 0,3 Mo | idem |
| Modèles .glb | 2,5 Mo maximum | idem |
| Textures KTX2 | 2,5 Mo maximum | 1 Mo maximum |
| Audio, chargé après l’écran titre | 1,5 Mo maximum | idem |
| Draw calls par image | 120 maximum | 60 maximum |
| Triangles affichés | 250 000 maximum | 100 000 maximum |
| Personnages animés en même temps | 12 maximum | 6 maximum |
| Mémoire des textures sur la carte graphique | 64 Mo maximum | 32 Mo maximum |
| Images par seconde, Android milieu de gamme (3 à 4 Go de RAM) | 60 visé | jamais sous 30 |
| En 4G | écran titre en moins de 4 s, jeu prêt en moins de 10 s | idem |

- **Chargement progressif :** l’écran titre et Koffi d’abord, puis le kit du marché pendant que le joueur lit le menu, et l’audio en dernier.
- **Kit modulaire :** une trentaine de pièces, instanciées (InstancedMesh) ou fusionnées par paquets qui partagent un atlas.
- **Niveaux de détail :** 2 niveaux pour les étals et les façades. Koffi fait 3 000 à 5 000 triangles, les autres personnages 1 000 à 2 000.
- **Qualité automatique :** le jeu mesure les images par seconde pendant 5 s et propose le mode léger si besoin. Densité de pixels plafonnée à 1,5 en haute qualité, à 1 en mode léger.
- **Teste sur ton propre téléphone dès le premier jour**, pas seulement sur ton ordinateur.

## 12. Architecture du code

```text
dantokpa-dash/
  CLAUDE.md                 règles du projet + journal d'avancement
  CREDITS.md                chaque pack d'assets, son auteur, sa licence
  docs/CAHIER_DES_CHARGES.md
  index.html
  vite.config.ts
  assets-src/               packs CC0 bruts que tu déposes (non servis)
  scripts/
    build-assets.mjs        gltf-transform : redimensionne, atlas, KTX2, meshopt
  public/
    assets/                 .glb et .ktx2 compressés (haute + léger)
    audio/                  musiques et sons (webm + mp3)
  src/
    main.ts                 démarrage, écrans
    core/
      loop.ts               boucle de jeu à pas fixe (60 Hz) + rendu
      rng.ts                aléatoire à graine
      input.ts              joystick, glisser caméra, clavier, souris
      events.ts             petit bus d'événements
      save.ts               sauvegarde versionnée
      quality.ts            niveaux de qualité, mesure des FPS, mode léger
    assets/
      loader.ts             GLTFLoader + meshopt + KTX2, chargement progressif
      characters.ts         base humanoïde, variantes, animations partagées
    world/
      grid.ts               types de cases, utilitaires
      generator.ts          génération du marché
      pathfinding.ts        A*
      catalog.ts            zones et articles
      kit.ts                catalogue des pièces modulaires
      build/                assemblage 3D : sol, étals, bâches, façades, décor
      pagne-textures.ts     motifs de pagne et enseignes générés
    entities/
      player.ts             Koffi : mouvement, collisions, animation
      porteuse.ts  zem.ts  vendeuse.ts  crowd.ts  puddle.ts
    game/
      state.ts  orders.ts  scoring.ts  clock.ts  progression.ts
    render/
      renderer.ts  camera.ts  lights.ts  sky.ts  particles.ts  pathline.ts
    audio/
      audio.ts              Howler, sons spatialisés
    ui/
      hud.ts  orders-cards.ts  minimap.ts  joystick.ts  guide.ts  menus.ts  styles.css
  tests/
```

**Règles :** la logique du jeu (génération, commandes, score) ne dépend pas de Three.js, pour pouvoir la tester avec Vitest. Les modules 3D lisent l’état et l’affichent. Aucun asset n’est chargé sans passer par `scripts/build-assets.mjs`. Code commenté en français.

## 13. Plan de réalisation

Le rythme est indicatif, sur quelques jours de congés. Le jeu est jouable dès la fin de l’étape 2, et on voit déjà le vrai style dès l’étape 1.

0. **Avant de commencer (toi, 15 à 30 minutes) :** dépose dans `assets-src/` un pack de personnages animés CC0, un ou deux kits de décor CC0 (ville, marché, objets) et 5 ou 6 textures de matières CC0 (terre battue, bois, tôle, crépi, béton). Installe KTX-Software si tu veux le KTX2. Sans ces packs, Claude Code fera des pièces provisoires en code.
1. **Étape 1, socle et style (jour 1) :** projet Vite + TypeScript + Three.js, chaîne d’assets, marché généré et habillé avec les premières pièces texturées (étal, bâche, façade), Koffi animé, caméra à la troisième personne, joystick et clavier, collisions, panneau de perf. *Test :* courir dans le marché sur ton téléphone, à 60 images par seconde, et trouver ça déjà joli.
2. **Étape 2, le premier niveau jouable (jour 1 à 2) :** commandes, ramassage, livraison, chronos par A\*, cartes de commande, mini-carte, chemin lumineux au sol, étoiles, score, écran de fin. *Test :* une partie complète de 4 minutes qu’on comprend sans explication et qui donne envie de rejouer.
3. **Étape 3, les obstacles (jour 2) :** porteuses, zems avec annonce, flaques, vendeuses et bouton « Non merci ! », foule. *Test :* on voit venir chaque danger et on se sent fautif quand on se fait toucher.
4. **Étape 4, habillage complet et ambiance (jour 3) :** tout le kit texturé, façades et enseignes, marchandises par zone, foule de personnages, cycle 18h → 22h avec ciel, brouillard, ampoules et guirlandes, particules, musique, fond sonore, cris de vendeurs, effets. *Test :* une capture d’écran prise au hasard donne envie de jouer.
5. **Étape 5, progression, menus et prise en main (jour 3 à 4) :** pourboires cumulés, boutique, vélo et moto, sauvegarde, écran titre, réglages (son, qualité, chemin au sol), guide de prise en main. *Test :* après 5 parties, on a acheté quelque chose et on veut la suite.
6. **Étape 6, performance et mise en ligne (jour 4 à 5) :** niveaux de détail, mode léger automatique, contrôle des budgets, équilibrage, PWA hors ligne, icône, déploiement. *Test :* tu envoies le lien à 3 amis et ils jouent sans explication, même sur un téléphone modeste.

**Conseil de travail avec Claude Code :** petits commits, journal d’avancement à jour dans `CLAUDE.md`, et un test sur ton téléphone à la fin de chaque étape quand tu es là. Si le ressenti ne te plaît pas, dis-le tout de suite, c’est moins cher à corriger tôt.

## 14. Critères de « fini »

La version 1 est finie quand tout ceci est vrai :

- Une partie complète de 18h à 22h se joue sans bug, au doigt et au clavier.
- Chaque partie génère un marché différent, toujours entièrement relié, et toutes les commandes sont faisables.
- Le décor est texturé (étals, bâches, façades, enseignes, marchandises par zone) et les personnages sont animés.
- Sur une capture prise au hasard, on comprend en une seconde où on est, où aller et ce qui est dangereux.
- La caméra à la troisième personne suit sans à-coups et ne traverse jamais un mur ou un étal.
- L’interface est complète : pourboires, heure, étoiles, cartes de commande, mini-carte, chemin au sol, guide de prise en main.
- Les 5 obstacles sont en place, annoncés et compréhensibles.
- La nuit tombe progressivement avec ciel, brouillard, ampoules et guirlandes.
- Musique, fond de marché, cris de vendeurs et effets sonores fonctionnent, y compris sur iPhone.
- La boutique propose les 6 achats, et le vélo et la moto changent vraiment la façon de jouer.
- Meilleur score, pourboires et achats sont gardés après fermeture du navigateur.
- Les budgets de la section 11 sont tenus : moins de 8 Mo au premier chargement, 60 images par seconde visées sur ton téléphone, jamais sous 30, et le mode léger est proposé et efficace.
- Le jeu s’installe comme une appli et se lance sans connexion après la première visite.
- Il est en ligne à une adresse publique que tu peux partager.
- `CREDITS.md` liste chaque pack utilisé avec sa licence, rien n’est repris d’un jeu existant, et tous les sons et musiques sont à toi ou sous licence libre.

## 15. Prompts pour Claude Code

**Avant de lancer :** crée un dossier vide `dantokpa-dash`, exporte cette Doc en Markdown sous `docs/CAHIER_DES_CHARGES.md`, dépose tes packs CC0 dans `assets-src/` (section 13, étape 0), puis lance Claude Code dans le dossier.

### Prompt de l’étape 1

```text
Tu vas m'aider à créer « Dantokpa Dash », un jeu web 3D stylisé, beau et léger, jouable sur téléphone. Le cahier des charges complet est dans docs/CAHIER_DES_CHARGES.md. Lis-le en entier avant de commencer, puis écris un CLAUDE.md à la racine qui en résume les règles utiles à chaque session : stack, direction artistique (section 8), budgets (section 11), architecture (section 12), conventions de code, et le fait que la logique de jeu ne doit pas dépendre de Three.js.

Aujourd'hui on fait uniquement l'étape 1 du plan (section 13). Ne commence pas les commandes ni les obstacles.

Stack : Vite + TypeScript strict + Three.js, Vitest pour les tests, @gltf-transform/cli en dépendance de développement pour la chaîne d'assets. Les modèles sont chargés en .glb compressé meshopt et les textures en KTX2, avec GLTFLoader, MeshoptDecoder et KTX2Loader de Three.js.

Assets : n'utilise que les fichiers que j'ai mis dans assets-src/ (packs sous licence CC0) et ne télécharge rien toi-même. Tiens un CREDITS.md avec chaque pack utilisé, son auteur et sa licence. Si une pièce manque, fabrique une version provisoire en code et note-la dans CLAUDE.md comme à remplacer.

À livrer :
1. Le projet Vite initialisé (scripts dev, build, preview, test, assets), ESLint + Prettier, et la structure de la section 12.
2. scripts/build-assets.mjs : lit assets-src/, redimensionne les textures (1024 px pour la qualité haute, 512 px pour le mode léger), les compresse en KTX2 ETC1S si KTX-Software est installé (sinon en WebP, à noter dans CLAUDE.md), compresse les modèles en meshopt, écrit le tout dans public/assets/ et affiche le poids total.
3. src/core/rng.ts (mulberry32) et src/world/generator.ts : grille de 40 x 40 cases de 2 m, 2 ou 3 grandes artères de 3 cases, allées de 2 cases, ruelles d'une case, 5 zones contiguës, 4 sorties, bordure de façades. Vérification par BFS que tout est relié, sinon on régénère. Même graine = même marché. Tests Vitest sur la connexion et le déterminisme.
4. src/world/kit.ts et l'assemblage du marché à partir du kit modulaire (étal, bâche, parasol, façade, portail, mur, poteau et câbles, piles de marchandises par zone), avec InstancedMesh et fusion par atlas pour rester sous 120 draw calls.
5. Le rendu de 18h : soleil chaud et bas, lumière hémisphérique, carte d'environnement générée dans le code, tone mapping, ciel en dégradé, brouillard léger. Une ombre directionnelle de 1024 px qui suit Koffi en qualité haute, des disques sombres en qualité basse.
6. Koffi : personnage original tiré d'une base humanoïde CC0 d'assets-src/, retexturé (peau, t-shirt orange vif, casquette, sac en bandoulière), avec les animations attente, marche et course, chargées pour être partagées par tous les personnages.
7. Les contrôles : joystick flottant sur la moitié gauche de l'écran et glisser sur la moitié droite pour tourner la caméra ; clavier ZQSD, WASD et flèches, clic droit glissé pour la caméra. Déplacement relatif à la caméra, 5 m/s, accélération et freinage doux.
8. La caméra à la troisième personne : environ 5 m derrière Koffi et 3,5 m de haut, regard un peu devant lui, recentrage doux dans le sens de la course. Elle se rapproche au lieu de traverser les étals et les murs, et les bâches entre elle et Koffi deviennent semi-transparentes.
9. Les collisions cercle contre grille, avec glissement le long des étals.
10. La boucle de jeu à pas fixe séparée du rendu, deux niveaux de qualité (haute et légère) avec densité de pixels plafonnée à 1,5, un panneau de debug (FPS, draw calls, triangles, poids chargé) sur F ou triple tap, et la touche R pour une nouvelle graine.

Contraintes : budgets de la section 11, 60 images par seconde visées sur un Android milieu de gamme, code modulaire commenté en français.

Travaille par petits commits. Quand tout marche, lance les tests et le build, donne-moi le poids total chargé et la taille du bundle, et explique-moi en quelques lignes comment tester sur mon téléphone en Wi-Fi avec npm run dev -- --host. Termine par ce que je dois vérifier au ressenti avant l'étape 2.
```

### Prompt autonome pour les étapes 1 à 6

À coller à la place du prompt de l’étape 1 si tu veux laisser Claude Code travailler seul jusqu’à la version 1.

```text
Lis en entier docs/CAHIER_DES_CHARGES.md. Ton objectif est de livrer la version 1 complète, en faisant les étapes 1 à 6 de la section 13 dans l'ordre, sans t'arrêter pour me poser de questions. Pour l'étape 1, suis le prompt de la section 15. Après chaque étape : lance les tests et le build, corrige tout ce qui casse, vérifie les budgets de la section 11 (poids chargé, draw calls, triangles), fais un commit, puis mets à jour la section « Journal d'avancement » de CLAUDE.md (ce qui est fait, choix pris, points fragiles, étape suivante). Quand un détail n'est pas précisé, choisis l'option la plus simple qui respecte le cahier des charges et note-la dans le journal. N'utilise que les assets de assets-src/ et ne télécharge rien d'autre ; s'il manque une pièce, fais une version provisoire en code et note-la comme à remplacer. Pour les sons et la musique, mets des fichiers temporaires générés par le code et note-les comme à remplacer. Ne fais pas de déploiement public. À la fin, vérifie un par un les critères de la section 14 et donne-moi la liste de ce qui est rempli, de ce qui ne l'est pas, et de ce que je dois tester moi-même sur mon téléphone.
```

### Si Claude Code a déjà commencé avec l’ancienne version

Remplace d’abord `docs/CAHIER_DES_CHARGES.md` par un nouvel export de cette Doc, puis colle :

```text
Le cahier des charges docs/CAHIER_DES_CHARGES.md a changé : direction artistique en 3D texturée, caméra à la troisième personne, chaîne d'assets glTF et KTX2, nouveaux budgets et nouveau plan. Relis-le en entier, mets CLAUDE.md à jour, puis adapte ce qui existe déjà à la nouvelle étape 1 en gardant ce qui reste valable, comme le générateur et ses tests. Ensuite, continue comme le dit le prompt autonome de la section 15.
```

Pour avancer étape par étape plutôt qu’en autonomie : « Lis CLAUDE.md et la section 13 du cahier des charges, puis fais l’étape suivante. »
