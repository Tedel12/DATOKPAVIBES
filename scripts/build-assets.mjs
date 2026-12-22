// Chaîne d'assets : lit assets-src/, écrit public/assets/.
// - Personnages Quaternius (CC0) : un .glb par variante, compressé meshopt.
//   Seul koffi.glb garde les animations ; elles sont partagées par tous (même squelette).
// - Kit de décor Kenney (CC0) : les pièces choisies fusionnées dans kit.glb, atlas colormap.
// - Matières ambientCG (CC0) : redimensionnées 1024 px (haute) et 512 px (léger).
// KTX2 demande KTX-Software (toktx). S'il manque, repli en WebP.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  prune,
  weld,
  meshopt,
  simplify,
  resample,
  textureCompress,
  mergeDocuments,
  unpartition,
} from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SRC = 'assets-src';
const OUT = 'public/assets';
fs.mkdirSync(`${OUT}/tex/low`, { recursive: true });

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

let hasKtx = false;
try {
  execSync('toktx --version', { stdio: 'ignore' });
  hasKtx = true;
} catch {
  /* repli WebP */
}
console.log(hasKtx ? 'KTX-Software trouvé (KTX2 non branché, WebP utilisé)' : 'KTX-Software absent : textures en WebP');

/** Cherche un dossier dans assets-src dont le nom commence par prefix. */
function findDir(prefix) {
  const d = fs.readdirSync(SRC).find((n) => n.startsWith(prefix) && fs.statSync(path.join(SRC, n)).isDirectory());
  if (!d) throw new Error(`Pack introuvable dans assets-src : ${prefix}*`);
  return path.join(SRC, d);
}

// ---------- Personnages ----------
const CHAR_DIR = path.join(findDir('drive-download'), 'glTF');
const ANIMS = ['Idle', 'Walk', 'Run', 'Run_Carry', 'Walk_Carry', 'PickUp', 'Death', 'StandUp', 'Victory', 'RecieveHit', 'Jump'];
const CHARACTERS = {
  koffi: 'Casual_Male',
  p1: 'Casual_Female',
  p2: 'Casual2_Female',
  p3: 'Casual3_Female',
  p4: 'Casual2_Male',
  p5: 'Casual3_Male',
  p6: 'Worker_Female',
  p7: 'Chef_Female',
  p8: 'OldClassy_Female',
};

for (const [id, file] of Object.entries(CHARACTERS)) {
  const doc = await io.read(path.join(CHAR_DIR, `${file}.gltf`));
  const root = doc.getRoot();
  for (const a of root.listAnimations()) {
    if (id !== 'koffi' || !ANIMS.includes(a.getName())) {
      // Supprimer aussi canaux et échantillonneurs, sinon leurs données restent.
      for (const c of a.listChannels()) c.dispose();
      for (const s of a.listSamplers()) s.dispose();
      a.dispose();
    } else {
      // Pistes d'échelle inutiles (constantes) : retirées, le jeu règle lui-même les proportions.
      for (const c of a.listChannels()) {
        if (c.getTargetPath() !== 'scale') continue;
        c.getSampler()?.dispose();
        c.dispose();
      }
    }
  }
  // Les gens du marché sont simplifiés (~2 000 triangles), Koffi reste détaillé.
  // Normales retirées : elles sont recalculées lissées au chargement, et elles bloquaient la simplification.
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) prim.setAttribute('NORMAL', null);
  const lod = id === 'koffi' ? [] : [simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.03, lockBorder: false })];
  await doc.transform(dedup(), resample(), weld(), ...lod, prune(), unpartition(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${OUT}/${id}.glb`, doc);
}

// ---------- Kit de décor Kenney ----------
const KIT = {
  'kenney_city-kit-commercial': [
    ...'abcdefghijklmn'.split('').map((l) => `building-${l}`),
    ...'abcde'.split('').map((l) => `building-skyscraper-${l}`),
    'detail-awning', 'detail-awning-wide', 'detail-parasol-a', 'detail-parasol-b', 'detail-overhang',
  ],
  'kenney_city-kit-roads': ['electricity-pole', 'electricity-wires', 'light-square', 'construction-cone', 'dumpster', 'road-sign-empty-hanging'],
  'kenney_city-kit-suburban': ['tree-large', 'tree-small', 'fence', 'planter'],
};

const kit = new (await import('@gltf-transform/core')).Document();
kit.createBuffer();
const kitScene = kit.createScene('kit');
for (const [pack, names] of Object.entries(KIT)) {
  const dir = path.join(findDir(pack), 'Models', 'GLB format');
  for (const name of names) {
    const piece = await io.read(path.join(dir, `${name}.glb`));
    // Regroupe toute la pièce sous un nœud nommé comme le fichier.
    const holder = piece.createNode(name);
    const sc = piece.getRoot().getDefaultScene() ?? piece.getRoot().listScenes()[0];
    for (const child of sc.listChildren()) {
      sc.removeChild(child);
      holder.addChild(child);
    }
    sc.addChild(holder);
    const map = mergeDocuments(kit, piece);
    const merged = map.get(sc);
    for (const c of merged.listChildren()) kitScene.addChild(c);
    merged.dispose();
  }
}
kit.getRoot().setDefaultScene(kitScene);
await kit.transform(
  dedup(),
  prune(),
  weld(),
  unpartition(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512] }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
await io.write(`${OUT}/kit.glb`, kit);

// ---------- Matières ----------
const MATS = { steel: 'CorrugatedSteel009', plaster: 'Plaster003' };
for (const [id, prefix] of Object.entries(MATS)) {
  const dir = findDir(prefix);
  for (const [suffix, key] of [['_Color.jpg', 'color'], ['_NormalGL.jpg', 'normal']]) {
    const f = fs.readdirSync(dir).find((n) => n.endsWith(suffix));
    if (!f) continue;
    const src = path.join(dir, f);
    await sharp(src).resize(1024, 1024).webp({ quality: 78 }).toFile(`${OUT}/tex/${id}-${key}.webp`);
    await sharp(src).resize(512, 512).webp({ quality: 72 }).toFile(`${OUT}/tex/low/${id}-${key}.webp`);
  }
}

// ---------- Icône de l'appli (PWA) : dessinée ici en SVG, sans asset externe ----------
// Fond indigo de nuit, cercle orange de Koffi, sac de livraison et éclair de vitesse.
const ICON_SVG = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${pad ? 0 : 110}" fill="#2b2f6b"/>
  <circle cx="256" cy="256" r="${pad ? 150 : 190}" fill="#ff6a00"/>
  <g transform="translate(256 262) scale(${pad ? 0.78 : 1}) translate(-256 -262)">
    <path d="M176 210h160l-14 150H190z" fill="#ffd43b" stroke="#2b2140" stroke-width="14" stroke-linejoin="round"/>
    <path d="M210 210v-24a46 46 0 0 1 92 0v24" fill="none" stroke="#2b2140" stroke-width="14"/>
    <path d="M268 236l-44 66h34l-12 52 48-70h-34z" fill="#fff" stroke="#2b2140" stroke-width="8" stroke-linejoin="round"/>
  </g>
</svg>`;
fs.mkdirSync('public/icons', { recursive: true });
for (const size of [192, 512]) await sharp(Buffer.from(ICON_SVG(false))).resize(size, size).png().toFile(`public/icons/icon-${size}.png`);
await sharp(Buffer.from(ICON_SVG(true))).resize(512, 512).png().toFile('public/icons/maskable-512.png');
await sharp(Buffer.from(ICON_SVG(false))).resize(180, 180).png().toFile('public/icons/apple-touch-icon.png');
fs.writeFileSync('public/icons/favicon.svg', ICON_SVG(false));

// ---------- Bilan ----------
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );
}
let total = 0;
for (const f of walk(OUT)) {
  const s = fs.statSync(f).size;
  total += s;
  console.log(`${(s / 1024).toFixed(0).padStart(6)} Ko  ${path.relative(OUT, f)}`);
}
console.log(`Total public/assets : ${(total / 1024 / 1024).toFixed(2)} Mo`);
