// Textures de Benin3D (Murielle K. Pinso, reprise autorisée par l'autrice, voir assets-src/LICENCES.md) :
// assets-src/benin3d/textures/ -> public/assets/benin/ (WebP), en deux tailles (haute et basse qualité).
//
// - facades : atlas de façades de Cotonou, 8 colonnes × 3 lignes (rez-de-chaussée, étages, étages 2),
//   une case = 3,3 m × 3,15 m ; alpha 0 là où la peinture du mur doit apparaître.
// - Les « détails » (gris moyen 128 = couleur du jeu telle quelle) : sable piétiné, bitume, enduit (Poly Haven, CC0),
//   tôle ondulée rouillée, dalle de béton (images Higgsfield de l'autrice). Le shader fait couleur × (1 + (t×2−1)×k).
// - trottoir : couleur des pavés autobloquants (Poly Haven, CC0).
// À lancer depuis la racine : npm run assets:benin
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.resolve('assets-src/benin3d/textures');
const OUT = path.resolve('public/assets/benin');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'low'), { recursive: true });

let bytes = 0;
const write = async (img, file) => {
  await img.toFile(file);
  bytes += fs.statSync(file).size;
};

// Atlas de façades : 4096 × 1536 -> 2048 × 768 (256 px par case) et 1024 × 384 en basse qualité.
for (const [w, dir] of [
  [2048, ''],
  [1024, 'low/'],
]) {
  await write(sharp(path.join(SRC, 'ia/facades.webp')).resize(w, (w * 3) / 8).webp({ quality: 84, alphaQuality: 90, effort: 5 }), path.join(OUT, `${dir}facades.webp`));
}

// Façade du marché Dantokpa (photo « Marché Dantokpa (vue arrière) », jbdodane, Wikimedia Commons, CC BY 2.0).
for (const [w, dir] of [
  [2048, ''],
  [1024, 'low/'],
]) {
  await write(sharp(path.join(SRC, 'dantokpa-facade.jpg')).resize(w).webp({ quality: 80 }), path.join(OUT, `${dir}dantokpa.webp`));
}

const TEX = [
  ['ph/sol.jpg', 'sable'],
  ['ph/bitume.jpg', 'bitume'],
  ['ph/enduit.jpg', 'enduit'],
  ['ph/trottoir.jpg', 'trottoir'],
  ['ia/tole.jpg', 'tole'],
  ['ia/dalle.jpg', 'dalle'],
  ['ia/portail.jpg', 'portail'],
];
for (const [src, name] of TEX) {
  const meta = await sharp(path.join(SRC, src)).metadata();
  const hi = Math.min(1024, meta.width ?? 1024);
  await write(sharp(path.join(SRC, src)).resize(hi, hi).webp({ quality: 80 }), path.join(OUT, `${name}.webp`));
  await write(sharp(path.join(SRC, src)).resize(hi / 2, hi / 2).webp({ quality: 78 }), path.join(OUT, `low/${name}.webp`));
}
console.log(`Benin3D : ${TEX.length + 2} textures, ${(bytes / 1024).toFixed(0)} Ko (deux tailles comprises)`);

// Personnages animés et bassines (modèles Tripo de Benin3D, déjà allégés : meshopt, textures WebP).
// Chargés par le jeu après le départ (src/assets/tripo.ts), hors du premier chargement.
const PSRC = path.resolve('assets-src/benin3d/personnages');
const POUT = path.resolve('public/models/benin');
fs.rmSync(POUT, { recursive: true, force: true });
fs.mkdirSync(POUT, { recursive: true });
let pbytes = 0;
for (const [src, name] of [
  ['maman.glb', 'maman'],
  ['vendeuse.glb', 'vendeuse'],
  ['accessoires/bassine-oranges.glb', 'bassine-oranges'],
  ['accessoires/bassine-tomates.glb', 'bassine-tomates'],
]) {
  if (!fs.existsSync(path.join(PSRC, src))) continue;
  fs.copyFileSync(path.join(PSRC, src), path.join(POUT, `${name}.glb`));
  pbytes += fs.statSync(path.join(POUT, `${name}.glb`)).size;
}
console.log(`Benin3D : personnages et bassines ${(pbytes / 1024).toFixed(0)} Ko (chargés après le départ)`);
