// Personnages Microsoft Rocketbox (licence MIT) : FBX -> .glb optimisés pour le jeu.
// Usage : node scripts/rocketbox.mjs [dossier du clone Rocketbox]
// - Lit les FBX avec FBXLoader (Three.js, pur JavaScript), exporte en glTF, puis @gltf-transform :
//   soudure, simplification (<= 15 000 triangles, LOD ~35 % pour les passants lointains), meshopt.
// - Textures TGA 2048 -> WebP 1024 (Koffi) ou 512 (les autres), 256 pour le LOD.
// - Deux avatars à peau claire sont assombris (peau seulement) pour coller à Cotonou.
// - Animations communes (marche, course, attente, discussion) en un seul anims.glb, rotations seules
//   pour qu'elles aillent à tous les squelettes Rocketbox (même noms d'os « Bip01 »).
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, joinPrimitives, meshopt, prune, resample, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = path.resolve(process.argv[2] ?? path.join(process.env.HOME, 'Developer/Microsoft-Rocketbox'), 'Assets');
const OUT = path.resolve('public/models/characters');
fs.mkdirSync(OUT, { recursive: true });

// Distribution : Koffi, 6 hommes, 1 policier, 7 femmes (clientes, vendeuses, passantes).
const CAST = [
  { id: 'koffi', src: 'Professions/Sports_Male_03', sex: 'm', tex: 2048, erase: true },
  { id: 'm1', src: 'Adults/Male_Adult_04', sex: 'm' },
  { id: 'm2', src: 'Adults/Male_Adult_12', sex: 'm' },
  { id: 'm3', src: 'Adults/Male_Adult_17', sex: 'm' },
  { id: 'm4', src: 'Adults/Male_Adult_18', sex: 'm' },
  { id: 'm5', src: 'Professions/Business_Male_05', sex: 'm' },
  { id: 'm6', src: 'Professions/Wood_Male_01', sex: 'm' },
  { id: 'police', src: 'Professions/Police_Male_01', sex: 'm' },
  { id: 'f1', src: 'Professions/Business_Female_01', sex: 'f' },
  { id: 'f2', src: 'Adults/Female_Adult_11', sex: 'f' },
  { id: 'f3', src: 'Adults/Female_Party_02', sex: 'f' },
  { id: 'f4', src: 'Professions/Medical_Female_01', sex: 'f' },
  { id: 'f5', src: 'Adults/Female_Adult_06', sex: 'f', darken: true },
  { id: 'f6', src: 'Adults/Female_Adult_15', sex: 'f', darken: true },
];
const ANIMS = [
  ['m_idle', 'all_animations_max_motextr_static/m_idle_neutral_01.max.fbx'],
  ['m_walk', 'all_animations_max_motextr_xy/m_walk_neutral_01.max.fbx'],
  ['m_run', 'all_animations_max_motextr_xy/m_run_neutral_01.max.fbx'],
  ['m_talk', 'all_animations_max_motextr_static/m_gestic_talk_neutral_01.max.fbx'],
  ['f_idle', 'all_animations_max_motextr_static/f_idle_neutral_01.max.fbx'],
  ['f_walk', 'all_animations_max_motextr_xy/f_walk_neutral_01.max.fbx'],
  ['f_run', 'all_animations_max_motextr_xy/f_run_neutral_01.max.fbx'],
  ['f_talk', 'all_animations_max_motextr_static/f_gestic_talk_neutral_01.max.fbx'],
  ['m_phone', 'all_animations_max_motextr_static/m_cell_phone_talk_01.max.fbx'],
  ['m_wave', 'all_animations_max_motextr_static/m_wave_01.max.fbx'],
  ['f_wave', 'all_animations_max_motextr_static/f_wave_01.max.fbx'],
  ['f_carry', 'all_animations_max_motextr_static/f_hold_bag_idle_01.max.fbx'],
  // Réveil de Koffi : assis au bord du lit (bâillement), puis debout. Bassin déplacé : on garde sa position.
  ['m_sit_yawn', 'all_animations_max_motextr_static/m_sit_chair_idle_yawn.max.fbx', true],
  ['m_sit', 'all_animations_max_motextr_static/m_sit_chair_idle_neutral_01.max.fbx', true],
  ['m_standup', 'all_animations_max_motextr_xyz/m_sit_stand_up_chair_01.max.fbx', true],
];
const MAX_TRIS = 15000;
const LOD_RATIO = 0.35;
const FAR_RATIO = 0.1;

// ---------- Petits compléments pour faire tourner les chargeurs/exporteurs Three.js dans Node ----------
THREE.TextureLoader.prototype.load = function (url) {
  const t = new THREE.Texture();
  t.name = url;
  return t;
};
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = b;
      this.onloadend?.();
    });
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(b).toString('base64')}`;
      this.onloadend?.();
    });
  }
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

function readFbx(file) {
  const buf = fs.readFileSync(file);
  return new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
}

async function exportGlb(object, animations = []) {
  const res = await new GLTFExporter().parseAsync(object, { binary: true, animations, onlyVisible: false });
  return new Uint8Array(res);
}

/** TGA -> pixels RGBA. */
function readTga(file) {
  const buf = fs.readFileSync(file);
  const t = new TGALoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  return { data: Buffer.from(t.data.buffer, t.data.byteOffset, t.data.byteLength), width: t.width, height: t.height };
}

// Inscriptions du maillot de Koffi (« ROCKETBOX » et « 10 » dans le dos, « 10 » sur le short,
// petits « ROCKETBOX » sur le côté) : recouvertes par le tissu noir voisin.
// Coordonnées en 1/1024 de l'image retournée (haut en premier, comme dans l'atlas) :
// [x0, y0, x1, y1] zone à nettoyer, [sx, sy, w, h] carreau de tissu propre recopié,
// fill : zone entièrement recouverte (sinon seulement les lettres, plus claires que le tissu).
const JERSEY_TEXT = [
  [[440, 604, 596, 810], [395, 700, 45, 100], true],
  [[155, 826, 198, 878], [60, 826, 50, 52]],
  [[283, 530, 301, 610], [305, 530, 17, 80]],
  [[808, 820, 872, 840], [808, 842, 64, 14]],
];
function eraseJersey(img) {
  const { width: W, height: H, data: d } = img;
  const k = W / 1024;
  // Ligne de l'image retournée -> ligne des données TGA (bas en haut).
  const at = (x, y) => ((H - 1 - y) * W + x) * 4;
  const lum = (j) => 0.3 * d[j] + 0.59 * d[j + 1] + 0.11 * d[j + 2];
  for (const [[x0, y0, x1, y1], [sx, sy, sw, sh], fill] of JERSEY_TEXT) {
    const X0 = Math.round(x0 * k), Y0 = Math.round(y0 * k), X1 = Math.round(x1 * k), Y1 = Math.round(y1 * k);
    const SX = Math.round(sx * k), SY = Math.round(sy * k), SW = Math.round(sw * k), SH = Math.round(sh * k);
    // Luminosité du tissu propre (médiane du carreau).
    const ls = [];
    for (let y = SY; y < SY + SH; y++) for (let x = SX; x < SX + SW; x++) ls.push(lum(at(x, y)));
    ls.sort((a, b) => a - b);
    const base = ls[ls.length >> 1];
    // Masque des lettres (plus claires que le tissu), élargi de 2 px pour les bords adoucis.
    const w = X1 - X0, h = Y1 - Y0;
    const m = new Float32Array(w * h);
    // En plein : fondu de 4 px sur les bords de la zone.
    const edge = (x, y) => Math.min(1, Math.min(x, y, w - 1 - x, h - 1 - y) / (4 * k));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) m[y * w + x] = fill ? edge(x, y) : Math.min(1, Math.max(0, (lum(at(X0 + x, Y0 + y)) - base - 10) / 40));
    const md = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let v = fill ? m[y * w + x] : 0;
        if (!fill) for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const xx = x + dx, yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < w && yy < h) v = Math.max(v, m[yy * w + xx]);
          }
        md[y * w + x] = v;
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = md[y * w + x];
        if (!a) continue;
        const j = at(X0 + x, Y0 + y);
        const t = at(SX + ((x % SW) + SW) % SW, SY + (y % SH));
        for (let c = 0; c < 3; c++) d[j + c] = Math.round(d[j + c] * (1 - a) + d[t + c] * a);
      }
  }
}

/** Assombrit la peau : pixels de teinte chair (rose-orangé, assez clairs), ramenés vers un brun foncé. */
function darkenSkin(img) {
  const d = img.data;
  const target = [0.36, 0.22, 0.15];
  const ref = [0, 0, 0];
  let n = 0;
  const isSkin = (r, g, b) => {
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    if (mx < 0.35 || r < g || g < b * 0.85) return false;
    const s = (mx - mn) / mx;
    return s > 0.12 && s < 0.62 && r - b > 0.08;
  };
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    if (isSkin(r, g, b)) {
      ref[0] += r;
      ref[1] += g;
      ref[2] += b;
      n++;
    }
  }
  if (!n) return;
  for (let k = 0; k < 3; k++) ref[k] /= n;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    if (!isSkin(r, g, b)) continue;
    d[i] = Math.min(255, (r / ref[0]) * target[0] * 255);
    d[i + 1] = Math.min(255, (g / ref[1]) * target[1] * 255);
    d[i + 2] = Math.min(255, (b / ref[2]) * target[2] * 255);
  }
}

async function webp(img, size, alpha) {
  // Les TGA sont stockées bas en haut : TGALoader les remet à l'endroit ; glTF attend le haut en premier.
  let s = sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } }).resize(size, size);
  if (!alpha) s = s.removeAlpha();
  return s.webp({ quality: 80, alphaQuality: 90 }).toBuffer();
}

async function convertAvatar(c) {
  const name = path.basename(c.src);
  const dir = path.join(SRC, 'Avatars', c.src);
  const root = readFbx(path.join(dir, 'Export', `${name}.fbx`));
  root.animations = [];
  // Matériaux simples sans image : les textures sont ajoutées après coup (WebP).
  root.traverse((o) => {
    if (o.isMesh) {
      const conv = (m) => new THREE.MeshStandardMaterial({ name: m.name });
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
    }
  });
  // Centimètres -> mètres.
  root.scale.setScalar(0.01);
  root.updateMatrixWorld(true);
  const texDir = path.join(dir, 'Textures');
  const texFile = (key) => fs.readdirSync(texDir).find((f) => f.endsWith(`_${key}_color.tga`));
  const images = {};
  for (const key of ['body', 'head', 'opacity']) {
    const f = texFile(key);
    if (!f) continue;
    const img = readTga(path.join(texDir, f));
    if (c.darken && key !== 'opacity') darkenSkin(img);
    if (c.erase && key === 'body') eraseJersey(img);
    images[key] = img;
  }
  // Vérification de l'orientation des textures : couleur moyenne du torse (devant, hauteur de poitrine).
  if (process.env.PROBE) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry;
      const pos = g.getAttribute('position');
      const uv = g.getAttribute('uv');
      const grp = g.groups.find((x) => [].concat(o.material)[x.materialIndex].name.includes('body'));
      if (!grp) return;
      const img = images.body;
      const acc = [[0, 0, 0], [0, 0, 0]];
      let n = 0;
      const wv = new THREE.Vector3();
      for (let i = grp.start; i < grp.start + grp.count; i++) {
        wv.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (wv.y < 1.25 || wv.y > 1.4 || Math.abs(wv.x) > 0.12) continue;
        n++;
        for (const [k, flip] of [[0, false], [1, true]]) {
          const u = uv.getX(i), v = flip ? 1 - uv.getY(i) : uv.getY(i);
          const px = Math.min(img.width - 1, Math.floor(u * img.width));
          const py = Math.min(img.height - 1, Math.floor(v * img.height));
          const j = (py * img.width + px) * 4;
          for (let c3 = 0; c3 < 3; c3++) acc[k][c3] += img.data[j + c3];
        }
      }
      console.log('probe', c.id, n, acc.map((a) => a.map((v) => Math.round(v / n)).join(',')).join(' | flip: '));
    });
  }
  if (process.env.PROBE) await probeRender(c.id, root, images);
  const glb = await exportGlb(root);
  const out = [];
  // Atlas 2x2 : corps en haut à gauche, tête en haut à droite, opacité (cheveux, cils) en bas à gauche.
  const OFFS = { body: [0, 0], head: [0.5, 0], opacity: [0, 0.5] };
  const atlas = async (size) => {
    const h = size / 2;
    const parts = [];
    for (const key of ['body', 'head', 'opacity']) {
      const img = images[key];
      if (!img) continue;
      // Rangée 0 de l image = v = 0 en glTF : on retourne verticalement.
      let sp = sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } }).flip().resize(h, h);
      if (key !== 'opacity') sp = sp.removeAlpha().ensureAlpha(1);
      parts.push({ input: await sp.png().toBuffer(), left: OFFS[key][0] * size, top: OFFS[key][1] * size });
    }
    return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(parts)
      .webp({ quality: 80, alphaQuality: 90 })
      .toBuffer();
  };
  for (const [suffix, size, ratioMul, error] of [
    ['', c.tex ?? 1024, 1, 0.004],
    ['_lod', 512, LOD_RATIO, 0.02],
    ['_far', 256, FAR_RATIO, 0.05],
  ]) {
    const doc = await io.readBinary(glb);
    const root2 = doc.getRoot();
    for (const prop of [...root2.listNodes(), ...root2.listMaterials(), ...root2.listMeshes(), root2.listScenes()[0]]) prop.setExtras({});
    const mat = doc.createMaterial(`${c.id}-atlas`).setRoughnessFactor(0.85).setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true);
    mat.setBaseColorTexture(doc.createTexture(`${c.id}-atlas`).setMimeType('image/webp').setImage(await atlas(size)));
    // UV ramenées dans le quart de l'atlas de leur ancien matériau, puis un seul matériau pour tout.
    const done = new Set();
    for (const mesh of root2.listMeshes())
      for (const prim of mesh.listPrimitives()) {
        const key = ['body', 'head', 'opacity'].find((k) => prim.getMaterial()?.getName().includes(k)) ?? 'body';
        const uv = prim.getAttribute('TEXCOORD_0');
        const idx = prim.getIndices();
        if (uv) {
          const [ou, ov] = OFFS[key];
          const verts = new Set();
          if (idx) for (let i = 0; i < idx.getCount(); i++) verts.add(idx.getScalar(i));
          else for (let i = 0; i < uv.getCount(); i++) verts.add(i);
          const e = [0, 0];
          for (const v of verts) {
            const id = `${uv.getName()}#${v}`;
            if (done.has(id)) continue;
            done.add(id);
            uv.getElement(v, e);
            const u = Math.min(1, Math.max(0, e[0]));
            const w = Math.min(1, Math.max(0, e[1]));
            uv.setElement(v, [ou + u * 0.5, ov + w * 0.5]);
          }
        }
        prim.setMaterial(mat);
      }
    for (const m of root2.listMaterials()) if (m !== mat) m.dispose();
    // Un seul primitive par maillage (même matériau) : 1 draw call par personnage.
    for (const mesh of root2.listMeshes()) {
      const prims = mesh.listPrimitives();
      if (prims.length < 2) continue;
      const joined = joinPrimitives(prims);
      for (const p of prims) p.dispose();
      mesh.addPrimitive(joined);
    }
    await doc.transform(weld());
    const tris = root2
      .listMeshes()
      .flatMap((m) => m.listPrimitives())
      .reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
    const ratio = Math.min(1, MAX_TRIS / tris) * ratioMul;
    if (ratio < 0.999) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio, error, lockBorder: suffix === '' }));
    await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const file = path.join(OUT, `${c.id}${suffix}.glb`);
    await io.write(file, doc);
    const prims = root2.listMeshes().flatMap((m) => m.listPrimitives());
    const after = prims.reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    out.push(`${path.basename(file)} ${Math.round(after)} tris ${prims.length} prim ${(fs.statSync(file).size / 1024).toFixed(0)} Ko`);
  }
  console.log(c.id, name, '|', out.join(' | '));
}

/** Rendu logiciel de face (sans éclairage) pour vérifier les textures : à plat et retourné. */
async function probeRender(id, root, images) {
  const W = 200, H = 400;
  for (const flip of [false, true]) {
    const px = Buffer.alloc(W * H * 3, 255);
    const zb = new Float32Array(W * H).fill(-1e9);
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry, pos = g.getAttribute('position'), uv = g.getAttribute('uv');
      const mats = [].concat(o.material);
      for (const grp of g.groups.length ? g.groups : [{ start: 0, count: pos.count, materialIndex: 0 }]) {
        const key = ['body', 'head', 'opacity'].find((k) => mats[grp.materialIndex].name.includes(k));
        const img = images[key];
        if (!img || key === 'opacity') continue;
        const P = [], T = [];
        const v = new THREE.Vector3();
        for (let i = grp.start; i < grp.start + grp.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          P.push([W / 2 + v.x * 100, H - 10 - v.y * 200, v.z]);
          T.push([uv.getX(i), flip ? 1 - uv.getY(i) : uv.getY(i)]);
        }
        for (let t = 0; t + 2 < P.length; t += 3) {
          const [a, b2, c2] = [P[t], P[t + 1], P[t + 2]];
          const minX = Math.max(0, Math.floor(Math.min(a[0], b2[0], c2[0]))), maxX = Math.min(W - 1, Math.ceil(Math.max(a[0], b2[0], c2[0])));
          const minY = Math.max(0, Math.floor(Math.min(a[1], b2[1], c2[1]))), maxY = Math.min(H - 1, Math.ceil(Math.max(a[1], b2[1], c2[1])));
          const d = (b2[1] - c2[1]) * (a[0] - c2[0]) + (c2[0] - b2[0]) * (a[1] - c2[1]);
          if (Math.abs(d) < 1e-6) continue;
          for (let y = minY; y <= maxY; y++)
            for (let x = minX; x <= maxX; x++) {
              const l1 = ((b2[1] - c2[1]) * (x - c2[0]) + (c2[0] - b2[0]) * (y - c2[1])) / d;
              const l2 = ((c2[1] - a[1]) * (x - c2[0]) + (a[0] - c2[0]) * (y - c2[1])) / d;
              const l3 = 1 - l1 - l2;
              if (l1 < 0 || l2 < 0 || l3 < 0) continue;
              const z = l1 * a[2] + l2 * b2[2] + l3 * c2[2];
              if (z < zb[y * W + x]) continue;
              zb[y * W + x] = z;
              const u = l1 * T[t][0] + l2 * T[t + 1][0] + l3 * T[t + 2][0];
              const w = l1 * T[t][1] + l2 * T[t + 1][1] + l3 * T[t + 2][1];
              const sx = Math.min(img.width - 1, Math.max(0, Math.floor(u * img.width)));
              const sy = Math.min(img.height - 1, Math.max(0, Math.floor(w * img.height)));
              const j = (sy * img.width + sx) * 4;
              px.set([img.data[j], img.data[j + 1], img.data[j + 2]], (y * W + x) * 3);
            }
        }
      }
    });
    await sharp(px, { raw: { width: W, height: H, channels: 3 } }).png().toFile(`${process.env.PROBE}/${id}-${flip ? 'flip' : 'flat'}.png`);
  }
}

async function convertAnims() {
  // Un squelette porteur (celui de la première anim) et toutes les pistes de rotation.
  let holder = null;
  const clips = [];
  for (const [id, rel, keepPos] of ANIMS) {
    const obj = readFbx(path.join(SRC, 'Animations', rel));
    const clip = obj.animations[0];
    if (!clip) throw new Error(`pas d'animation dans ${rel}`);
    // Rotations seulement (les squelettes n'ont pas tous les mêmes proportions), sauf la hauteur du bassin.
    // Os du visage (sous la tête) et doigts : immobiles dans ces clips, on ne garde pas leurs pistes.
    const skip = new Set();
    obj.traverse((o) => {
      if (o.isBone && o.name !== 'Bip01_Head' && /Head|Finger/.test(o.name)) skip.add(o.name);
      if (o.parent?.isBone && skip.has(o.parent.name)) skip.add(o.name);
      let p = o.parent;
      while (p) {
        if (p.name === 'Bip01_Head') skip.add(o.name);
        p = p.parent;
      }
    });
    clip.tracks = clip.tracks.filter((t) => {
      const bone = t.name.split('.')[0];
      if (skip.has(bone)) return false;
      if (t.name.endsWith('.quaternion')) return true;
      return !!keepPos && t.name.endsWith('.position') && (bone === 'Bip01' || bone === 'Bip01_Pelvis');
    });
    // Attente et discussion : 8 s suffisent (elles bouclent).
    if (clip.duration > 8) for (const t of clip.tracks) t.trim(0, 8);
    clip.resetDuration();
    clip.name = id;
    clips.push(clip);
    if (!holder) {
      holder = obj;
      holder.scale.setScalar(0.01);
    }
  }
  holder.traverse((o) => {
    if (o.isMesh) o.visible = false;
  });
  const glb = await exportGlb(holder, clips);
  const doc = await io.readBinary(glb);
  // Pas de maillage dans le fichier d'animations : seulement les os et les clips.
  for (const n of doc.getRoot().listNodes()) {
    if (n.getMesh()) n.setMesh(null).setSkin(null);
    n.setExtras({});
  }
  await doc.transform(resample({ tolerance: 0.0015 }), dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const file = path.join(OUT, 'anims.glb');
  await io.write(file, doc);
  console.log('anims', clips.map((c) => `${c.name}:${c.duration.toFixed(1)}s`).join(' '), `${(fs.statSync(file).size / 1024).toFixed(0)} Ko`);
}

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const only = process.env.ONLY?.split(',');
for (const c of CAST) if (!only || only.includes(c.id)) await convertAvatar(c);
if (!only || only.includes('anims')) await convertAnims();
