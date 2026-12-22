// Marchandises, ustensiles et mobilier Mint (CC0, assets-src/mint/) -> public/assets/props.glb.
// Chaque modèle (~19 000 triangles, 3 textures 1024) est remis à sa taille réelle, posé au sol,
// simplifié (120 à 1 200 triangles) et ne garde que sa couleur (WebP 128 à 512 px).
// Un nœud par modèle, nommé d'après son identifiant (ex. « red-tomato »).
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, mergeDocuments, meshopt, prune, simplify, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = path.resolve('assets-src/mint');
const OUT = path.resolve('public/assets/props.glb');

// identifiant : [plus grande dimension réelle (m), triangles visés, taille de texture]
const PROPS = {
  'red-tomato': [0.075, 140, 128],
  'roma-tomato': [0.075, 140, 128],
  'whole-red-onion': [0.08, 140, 128],
  'yellow-onion': [0.08, 140, 128],
  'red-chili-pepper': [0.075, 100, 128],
  'green-chili-pepper': [0.08, 100, 128],
  'orange-habanero-pepper': [0.045, 100, 128],
  'green-bell-pepper': [0.1, 160, 128],
  'green-plantain': [0.28, 160, 128],
  'banana-bunch': [0.3, 400, 128],
  'yam-root': [0.45, 220, 128],
  'cassava-root': [0.42, 200, 128],
  'sweet-potato': [0.2, 160, 128],
  'okra-pods': [0.12, 220, 128],
  'purple-eggplant': [0.18, 160, 128],
  'whole-pineapple': [0.3, 360, 128],
  'ripe-mango': [0.12, 140, 128],
  'ripe-papaya': [0.25, 160, 128],
  'whole-orange': [0.08, 140, 128],
  'whole-lime': [0.055, 120, 128],
  'brown-coconut': [0.17, 180, 128],
  'fresh-ginger-root': [0.12, 180, 128],
  'white-garlic-bulb': [0.06, 140, 128],
  'striped-watermelon': [0.32, 200, 128],
  'black-nonstick-cooking-pot': [0.32, 400, 256],
  'stainless-steel-cooking-pot': [0.3, 400, 256],
  'stainless-steel-soup-ladle': [0.32, 160, 128],
  'cast-iron-frying-pan': [0.45, 300, 128],
  'ceramic-mixing-bowl': [0.3, 300, 256],
  'enamel-camping-kettle': [0.22, 400, 256],
  'blue-plastic-bucket': [0.32, 400, 256],
  'wicker-fruit-basket': [0.42, 600, 256],
  'red-fuel-jerry-can': [0.45, 400, 256],
  'hard-cooler-box': [0.55, 400, 256],
  'low-poly-wooden-supply-crate': [0.5, 300, 256],
  'plastic-stacking-chair': [0.85, 800, 256],
  'three-legged-wooden-stool': [0.42, 400, 256],
  'single-metal-bed-frame': [2.0, 1200, 512],
  'wooden-side-table': [0.55, 600, 256],
  'bed-pillow': [0.6, 300, 256],
  'blue-street-motorbike': [1.95, 2500, 512],
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;

const triCount = (doc) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);

const target = new Document();
const report = [];
for (const [id, [size, tris, texSize]] of Object.entries(PROPS)) {
  const file = path.join(SRC, `${id}.glb`);
  if (!fs.existsSync(file)) {
    report.push(`${id} : absent`);
    continue;
  }
  const doc = await io.read(file);
  const root = doc.getRoot();
  // Couleur seule : normales, rugosité, occlusion et émission retirées (poids et draw calls).
  for (const mat of root.listMaterials()) {
    mat.setNormalTexture(null).setOcclusionTexture(null).setEmissiveTexture(null).setMetallicRoughnessTexture(null);
    mat.setMetallicFactor(id.includes('steel') || id.includes('ladle') ? 0.6 : 0).setRoughnessFactor(id.includes('steel') ? 0.4 : 0.7);
    mat.setExtras({});
    const base = mat.getBaseColorTexture();
    if (base) {
      const img = await sharp(base.getImage()).resize(texSize, texSize, { fit: 'fill' }).webp({ quality: 78 }).toBuffer();
      base.setImage(img).setMimeType('image/webp').setURI('');
    }
  }
  await doc.transform(prune(), weld());
  const before = triCount(doc);
  if (before > tris) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / before, error: 0.02, lockBorder: false }));
  // Coutures UV : la simplification classique s'arrête. On finit en « sloppy » (topologie ignorée).
  if (triCount(doc) > tris * 1.3) {
    const share = tris / triCount(doc);
    for (const mesh of root.listMeshes())
      for (const prim of mesh.listPrimitives()) {
        const idx = prim.getIndices();
        const pos = prim.getAttribute('POSITION');
        if (!idx || !pos) continue;
        const src = new Uint32Array(idx.getArray());
        const p = new Float32Array(pos.getCount() * 3);
        const e = [0, 0, 0];
        for (let i = 0; i < pos.getCount(); i++) p.set(pos.getElement(i, e), i * 3);
        const want = Math.max(36, Math.floor((src.length * share) / 3) * 3);
        const [out] = MeshoptSimplifier.simplifySloppy(src, p, 3, null, want, 0.2);
        if (out.length >= 3) {
          idx.setArray(new Uint32Array(out));
          compactPrimitive(prim);
        }
      }
  }
  // Taille réelle, posé au sol, centré : un nœud parent porte l'échelle.
  const scene = root.listScenes()[0];
  const b = getBounds(scene);
  const dim = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  const k = size / dim;
  const holder = doc.createNode(id).setScale([k, k, k]).setTranslation([-((b.min[0] + b.max[0]) / 2) * k, -b.min[1] * k, -((b.min[2] + b.max[2]) / 2) * k]);
  for (const n of scene.listChildren()) {
    scene.removeChild(n);
    holder.addChild(n);
  }
  scene.addChild(holder);
  for (const n of root.listNodes()) if (n !== holder) n.setName('');
  report.push(`${id} ${Math.round(before)} -> ${Math.round(triCount(doc))} tris`);
  mergeDocuments(target, doc);
}
// Une seule scène qui regroupe tous les modèles.
const scenes = target.getRoot().listScenes();
const main = scenes[0];
for (const s of scenes.slice(1)) {
  for (const n of s.listChildren()) {
    s.removeChild(n);
    main.addChild(n);
  }
  s.dispose();
}
target.getRoot().setDefaultScene(main);
await target.transform(unpartition(), dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(OUT, target);
console.log(report.join('\n'));
console.log(`props.glb ${(fs.statSync(OUT).size / 1024).toFixed(0)} Ko, ${Math.round(triCount(target))} triangles`);
