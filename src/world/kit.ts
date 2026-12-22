// Kit modulaire : pièces Kenney (kit.glb) + pièces fabriquées en code (étals, marchandises).
// Chaque pièce = une géométrie et un matériau, pour être instanciée (InstancedMesh).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mulberry32 } from '../core/rng';
import type { ZoneId } from './catalog';

export interface Piece {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Extrait les pièces Kenney de kit.glb, transformations appliquées. */
export function kenneyPieces(kit: GLTF): Map<string, Piece> {
  const out = new Map<string, Piece>();
  kit.scene.updateMatrixWorld(true);
  for (const holder of kit.scene.children) {
    const geoms: THREE.BufferGeometry[] = [];
    let material: THREE.Material | null = null;
    const inv = new THREE.Matrix4().copy(holder.matrixWorld).invert();
    holder.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry.clone();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
      geoms.push(g);
      material ??= mesh.material as THREE.Material;
    });
    if (!geoms.length || !material) continue;
    const geometry = geoms.length === 1 ? geoms[0] : mergeGeometries(geoms)!;
    out.set(holder.name, { geometry, material });
  }
  return out;
}

// ---------- Pièces en code ----------

function box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g;
}

function paint(g: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const n = g.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/**
 * Occlusion ambiante précalculée dans les couleurs de sommets (pièces d'étal, repère local) :
 * plus sombre près du sol, sous la table, sur les faces tournées vers le bas et au fond de l'étal.
 */
export function bakeAO(g: THREE.BufferGeometry, strength = 1): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  let col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!col) {
    col = new THREE.BufferAttribute(new Float32Array(pos.count * 3).fill(1), 3);
    g.setAttribute('color', col);
  }
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const h = Math.min(1, Math.max(0, y / 1.3));
    let ao = 0.55 + 0.45 * Math.pow(h, 0.6);
    if (y < 0.84 && Math.abs(x) < 0.92 && z > -0.2 && z < 0.9) ao *= 0.72;
    if (nor && nor.getY(i) < -0.5) ao *= 0.68;
    if (z < -0.75) ao *= 0.88;
    ao = 1 - (1 - ao) * strength;
    col.setXYZ(i, col.getX(i) * ao, col.getY(i) * ao, col.getZ(i) * ao);
  }
  return g;
}

/** Fusionne en ne gardant que position/normal/uv(/color) pour des attributs homogènes. */
function merge(parts: THREE.BufferGeometry[], withColor = false): THREE.BufferGeometry {
  const clean = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    for (const name of Object.keys(g.attributes))
      if (!['position', 'normal', 'uv', ...(withColor ? ['color'] : [])].includes(name)) g.deleteAttribute(name);
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    return g;
  });
  return mergeGeometries(clean)!;
}

/** Charpente d'étal en bois (table, pieds, poteaux). Face avant = +z. */
export function stallFrameGeometry(): THREE.BufferGeometry {
  const parts = [box(1.8, 0.08, 1.0, 0, 0.85, 0.35)];
  for (const x of [-0.84, 0.84]) for (const z of [-0.1, 0.8]) parts.push(box(0.07, 0.85, 0.07, x, 0.425, z));
  for (const x of [-0.93, 0.93]) {
    parts.push(box(0.09, 2.3, 0.09, x, 1.15, 0.92));
    parts.push(box(0.09, 2.62, 0.09, x, 1.31, -0.92));
  }
  parts.push(box(1.95, 0.08, 0.08, 0, 2.28, 0.92));
  parts.push(box(1.95, 0.08, 0.08, 0, 2.6, -0.92));
  // Planche arrière basse.
  parts.push(box(1.8, 0.5, 0.04, 0, 0.6, -0.9));
  return bakeAO(merge(parts));
}

/** Toit en pente (bâche ou tôle) qui s'affaisse au milieu, avec bavolet ondulé à l'avant. */
export function stallRoofGeometry(): THREE.BufferGeometry {
  const slope = Math.atan2(0.35, 2.1);
  const top = new THREE.PlaneGeometry(2.2, 2.25, 8, 8).rotateX(-Math.PI / 2);
  const p = top.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 1.1;
    const v = p.getZ(i) / 1.125;
    p.setY(i, -0.13 * (1 - u * u) * (1 - v * v));
  }
  top.rotateX(slope);
  top.translate(0, 2.47, 0);
  top.computeVertexNormals();
  const valance = new THREE.PlaneGeometry(2.2, 0.24, 12, 1);
  const vp = valance.getAttribute('position');
  for (let i = 0; i < vp.count; i++) if (vp.getY(i) < 0) vp.setY(i, vp.getY(i) - Math.abs(Math.sin(vp.getX(i) * 4.5)) * 0.06);
  valance.translate(0, 2.2, 1.12);
  return bakeAO(merge([top, valance]), 0.6);
}

/** Accessoires au sol (cartons, bassines, sacs, bidons), un par type pour l'instancing. */
export function clutterGeometries(): Record<'carton' | 'bassine' | 'sac' | 'bidon', THREE.BufferGeometry> {
  const carton = merge([box(0.5, 0.38, 0.4, 0, 0.19, 0), box(0.52, 0.02, 0.2, 0, 0.39, 0.1, 0.25)]);
  const bassine = merge([new THREE.CylinderGeometry(0.34, 0.25, 0.16, 16, 1, true).translate(0, 0.08, 0), new THREE.CircleGeometry(0.25, 16).rotateX(-Math.PI / 2).translate(0, 0.005, 0), new THREE.TorusGeometry(0.34, 0.015, 4, 16).rotateX(Math.PI / 2).translate(0, 0.16, 0)]);
  const sacBody = new THREE.SphereGeometry(0.26, 10, 8).scale(1, 1.25, 0.75).translate(0, 0.3, 0);
  const sp = sacBody.getAttribute('position');
  for (let i = 0; i < sp.count; i++) if (sp.getY(i) < 0.12) sp.setY(i, 0.12 - (0.12 - sp.getY(i)) * 0.4);
  sacBody.computeVertexNormals();
  const sac = merge([sacBody, new THREE.CylinderGeometry(0.06, 0.1, 0.1, 8).translate(0, 0.66, 0)]);
  const bidon = merge([box(0.28, 0.4, 0.2, 0, 0.2, 0), new THREE.CylinderGeometry(0.035, 0.035, 0.06, 8).translate(0.08, 0.43, 0), box(0.04, 0.08, 0.12, -0.06, 0.44, 0)]);
  return { carton: bakeAO(carton, 0.5), bassine: bakeAO(bassine, 0.4), sac: bakeAO(sac, 0.5), bidon: bakeAO(bidon, 0.4) };
}

/** Marchandises posées sur l'étal, par zone (couleurs dans les sommets). */
export function goodsGeometry(zone: ZoneId | 'reserve', variant: number): THREE.BufferGeometry {
  const r = mulberry32(variant * 31 + zone.length);
  const parts: THREE.BufferGeometry[] = [];
  const T = 0.89; // dessus de la table
  const vivid = ['#f08c00', '#7048e8', '#e03131', '#2f9e44', '#fcc419', '#1c7ed6', '#d6336c', '#0ca678'];
  switch (zone) {
    case 'pagnes':
      for (const x of [-0.55, 0, 0.55])
        for (let k = 0; k < 4 + r.int(0, 2); k++)
          parts.push(paint(box(0.45, 0.07, 0.34, x + (r.next() - 0.5) * 0.04, T + 0.035 + k * 0.07, 0.45), r.pick(vivid)));
      // Pagnes suspendus au fond.
      for (const x of [-0.5, 0.05, 0.6]) parts.push(paint(box(0.5, 1.2, 0.02, x, 1.8, -0.84), r.pick(vivid)));
      break;
    case 'vivres':
      for (const x of [-0.6, -0.15]) {
        const s = new THREE.CylinderGeometry(0.19, 0.22, 0.5, 8);
        s.translate(x, T + 0.25, 0.25);
        parts.push(paint(s, '#e9dcc0'));
      }
      for (let k = 0; k < 9; k++) {
        const s = new THREE.IcosahedronGeometry(0.08, 0);
        s.translate(0.3 + (k % 3) * 0.15 - 0.15, T + 0.08 + (k > 5 ? 0.1 : 0), 0.5 + Math.floor(k / 3) * 0.12 - 0.12);
        parts.push(paint(s, k % 4 === 0 ? '#c92a2a' : '#f03e3e'));
      }
      for (let k = 0; k < 4; k++) {
        const s = new THREE.CapsuleGeometry(0.06, 0.3, 2, 6);
        s.rotateZ(Math.PI / 2 + (r.next() - 0.5) * 0.4);
        s.translate(-0.4 + (r.next() - 0.5) * 0.3, T + 0.07, 0.7);
        parts.push(paint(s, '#8b5e34'));
      }
      break;
    case 'epices':
      for (const [x, c] of [
        [-0.55, '#e03131'],
        [0, '#e8b84a'],
        [0.55, '#c2410c'],
      ] as const) {
        const b = new THREE.CylinderGeometry(0.28, 0.22, 0.14, 12, 1, true);
        b.translate(x, T + 0.07, 0.45);
        parts.push(paint(b, '#d9480f'));
        const d = new THREE.SphereGeometry(0.26, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
        d.scale(1, 0.55, 1);
        d.translate(x, T + 0.12, 0.45);
        parts.push(paint(d, c));
      }
      break;
    case 'quincaillerie':
      for (let k = 0; k < 4; k++) {
        const p = new THREE.CylinderGeometry(0.17 - k * 0.02, 0.15 - k * 0.02, 0.14, 10);
        p.translate(-0.45, T + 0.07 + k * 0.14, 0.45);
        parts.push(paint(p, k % 2 ? '#adb5bd' : '#ced4da'));
      }
      for (let k = 0; k < 6; k++) parts.push(paint(box(0.14, 0.2, 0.1, 0.1 + (k % 3) * 0.2, T + 0.1, 0.35 + Math.floor(k / 3) * 0.25), r.pick(['#343a40', '#f59f00', '#1c7ed6'])));
      // Casseroles suspendues à la poutre avant.
      for (const x of [-0.6, -0.2, 0.2, 0.6]) {
        const p = new THREE.CylinderGeometry(0.13, 0.12, 0.1, 10);
        p.rotateX(Math.PI / 2);
        p.translate(x, 2.0, 0.92);
        parts.push(paint(p, '#dee2e6'));
      }
      break;
    case 'friperie':
      parts.push(paint(box(1.85, 0.03, 0.03, 0, 2.05, 0.92), '#495057'));
      for (let k = 0; k < 5; k++) parts.push(paint(box(0.32, 0.5, 0.04, -0.72 + k * 0.36, 1.75, 0.92), r.pick(vivid)));
      for (let k = 0; k < 4; k++) {
        const c = r.pick(['#212529', '#f8f9fa', '#4c6ef5', '#e03131']);
        parts.push(paint(box(0.1, 0.08, 0.24, -0.6 + k * 0.4, T + 0.04, 0.3), c));
        parts.push(paint(box(0.1, 0.08, 0.24, -0.47 + k * 0.4, T + 0.04, 0.3), c));
      }
      break;
    case 'reserve':
      for (let k = 0; k < 3; k++) parts.push(paint(box(0.5, 0.4, 0.5, -0.55 + k * 0.55, T + 0.2, 0.3), r.pick(['#8a6a4a', '#a07850', '#6f5238'])));
      parts.push(paint(box(0.6, 0.35, 0.4, 0, T + 0.58, 0.3), '#e9dcc0'));
      break;
  }
  return bakeAO(merge(parts, true), 0.8);
}

// ---------- Marchandises détaillées (étals proches de Koffi) ----------

/** Couleur légèrement variée : deux tomates ne sont jamais tout à fait pareilles. */
function vary(r: { next(): number }, color: THREE.ColorRepresentation, amount = 0.08): THREE.Color {
  const c = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return c.setHSL(hsl.h + (r.next() - 0.5) * amount * 0.4, Math.min(1, hsl.s * (1 + (r.next() - 0.5) * amount)), Math.min(1, hsl.l * (1 + (r.next() - 0.5) * amount * 2)));
}

/** Pyramide de fruits ronds (tomates, oranges, oignons) : rangées serrées qui se resserrent en montant. */
function fruitPile(r: { next(): number }, cx: number, cy: number, cz: number, rad: number, rows: number, color: string, parts: THREE.BufferGeometry[]): void {
  for (let lv = 0; lv < rows; lv++) {
    const n = rows - lv;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const f = new THREE.IcosahedronGeometry(rad * (0.9 + r.next() * 0.2), 0);
        f.scale(1, 0.85, 1);
        f.translate(cx + (i - (n - 1) / 2) * rad * 1.9, cy + rad * 0.85 + lv * rad * 1.45, cz + (j - (n - 1) / 2) * rad * 1.9);
        parts.push(paint(f, vary(r, color)));
      }
  }
}

/** Bassine émaillée (ouverte) avec son contenu en dôme. */
function basin(r: { next(): number }, x: number, y: number, z: number, rad: number, rim: string, content: string | null, parts: THREE.BufferGeometry[]): void {
  const b = new THREE.CylinderGeometry(rad, rad * 0.72, rad * 0.55, 12, 1, true);
  b.translate(x, y + rad * 0.275, z);
  parts.push(paint(b, vary(r, rim, 0.05)));
  const bottom = new THREE.CircleGeometry(rad * 0.72, 12).rotateX(-Math.PI / 2).translate(x, y + 0.01, z);
  parts.push(paint(bottom, rim));
  if (content) {
    const d = new THREE.SphereGeometry(rad * 0.96, 12, 3, 0, Math.PI * 2, 0, Math.PI / 2);
    d.scale(1, 0.4, 1).translate(x, y + rad * 0.5, z);
    parts.push(paint(d, vary(r, content, 0.05)));
  }
}

/** Sac de jute ouvert, bord roulé, contenu visible (riz, maïs, haricots, gari). */
function sack(r: { next(): number }, x: number, z: number, content: string, parts: THREE.BufferGeometry[]): void {
  const h = 0.45 + r.next() * 0.12;
  const s = new THREE.CylinderGeometry(0.24, 0.27, h, 9, 2, true);
  const p = s.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 + (r.next() - 0.5) * 0.08));
  s.translate(x, h / 2, z);
  parts.push(paint(s, vary(r, '#b08a5a')));
  const roll = new THREE.TorusGeometry(0.245, 0.035, 4, 12).rotateX(Math.PI / 2).translate(x, h, z);
  parts.push(paint(roll, '#9a7448'));
  const d = new THREE.SphereGeometry(0.23, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  d.scale(1, 0.45, 1).translate(x, h - 0.03, z);
  parts.push(paint(d, vary(r, content, 0.05)));
}

/** Étals vus de près : deux à trois fois plus de marchandises, couleurs variées, sacs et bassines au sol. */
export function richGoodsGeometry(zone: ZoneId | 'reserve', variant: number): THREE.BufferGeometry {
  const r = mulberry32(variant * 977 + zone.length * 13);
  const parts: THREE.BufferGeometry[] = [];
  const T = 0.89;
  const vivid = ['#f08c00', '#7048e8', '#e03131', '#2f9e44', '#fcc419', '#1c7ed6', '#d6336c', '#0ca678', '#5f3dc4', '#e8590c'];
  switch (zone) {
    case 'vivres': {
      // Tomates, oignons, piments, oranges en pyramides sur des plateaux.
      const piles = variant % 2 ? ['#d9302c', '#c86a3a', '#f08c00', '#d9302c'] : ['#e03131', '#f59f00', '#c92a2a', '#a0522d'];
      piles.forEach((col, i) => {
        const x = -0.66 + i * 0.44;
        parts.push(paint(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 10).translate(x, T + 0.01, 0.55), '#c9a36b'));
        fruitPile(r, x, T + 0.02, 0.55, 0.07, i % 2 ? 2 : 3, col, parts);
      });
      // Arrière de la table : bassines de gari et de haricots.
      basin(r, -0.45, T, 0.05, 0.22, '#e9ecef', '#efe3c2', parts);
      basin(r, 0.1, T, 0.05, 0.22, '#1c7ed6', '#7a3e1d', parts);
      basin(r, 0.6, T, 0.05, 0.2, '#e03131', '#f4d35e', parts);
      // Ignames au sol devant, en tas.
      for (let k = 0; k < 6; k++) {
        const y = new THREE.CapsuleGeometry(0.06 + r.next() * 0.02, 0.32, 1, 5);
        y.rotateZ(Math.PI / 2 + (r.next() - 0.5) * 0.5).rotateY((r.next() - 0.5) * 0.6);
        y.translate(0.35 + (k % 3) * 0.17, 0.07 + Math.floor(k / 3) * 0.1, 1.02 + (r.next() - 0.5) * 0.06);
        parts.push(paint(y, vary(r, '#7b5233')));
      }
      // Régime de plantains.
      for (let k = 0; k < 6; k++) {
        const p = new THREE.CapsuleGeometry(0.035, 0.24, 1, 4);
        p.rotateZ(1.1 + k * 0.08).translate(-0.62 + k * 0.05, T + 0.08 + (k % 2) * 0.04, 0.82);
        parts.push(paint(p, vary(r, k % 3 ? '#7cb342' : '#c0ca33')));
      }
      sack(r, -0.55, 1.08, '#f1ead8', parts);
      sack(r, -0.05, 1.12, '#f4d35e', parts);
      break;
    }
    case 'epices': {
      // Six bols coniques de poudres en deux rangées.
      const cols = ['#e03131', '#e8b84a', '#c2410c', '#6b8e23', '#8b4513', '#f2c94c'];
      cols.forEach((c, i) => {
        const x = -0.6 + (i % 3) * 0.6;
        const z = i < 3 ? 0.6 : 0.18;
        const b = new THREE.CylinderGeometry(0.22, 0.17, 0.12, 10, 1, true);
        b.translate(x, T + 0.06, z);
        parts.push(paint(b, r.next() < 0.5 ? '#d9480f' : '#868e96'));
        const cone = new THREE.ConeGeometry(0.21, 0.16 + r.next() * 0.06, 10, 1, true);
        cone.translate(x, T + 0.2, z);
        parts.push(paint(cone, vary(r, c, 0.05)));
      });
      // Piments séchés en tas.
      for (let k = 0; k < 10; k++) {
        const p = new THREE.CapsuleGeometry(0.018, 0.07, 1, 4);
        p.rotateZ(r.next() * 3).rotateY(r.next() * 3).translate(0.62 + (r.next() - 0.5) * 0.2, T + 0.03 + r.next() * 0.04, 0.85);
        parts.push(paint(p, vary(r, '#b3261e')));
      }
      // Sachets suspendus à la poutre avant (bouillon, piment moulu, poivre).
      for (let k = 0; k < 9; k++) {
        const s = box(0.09, 0.14, 0.02, -0.8 + k * 0.2, 2.05 - (k % 2) * 0.06, 0.94);
        parts.push(paint(s, r.pick(['#e03131', '#fcc419', '#2f9e44', '#f08c00', '#ffffff'])));
      }
      sack(r, -0.45, 1.1, '#c2410c', parts);
      sack(r, 0.1, 1.12, '#e8b84a', parts);
      sack(r, 0.62, 1.08, '#5c3d2e', parts);
      break;
    }
    case 'pagnes': {
      // Piles de pagnes pliés, deux tons par pli (motif suggéré).
      for (let c = 0; c < 4; c++)
        for (let k = 0; k < 5 + r.int(0, 3); k++) {
          const col = r.pick(vivid);
          const y = T + 0.03 + k * 0.06;
          const x = -0.66 + c * 0.44 + (r.next() - 0.5) * 0.03;
          parts.push(paint(box(0.4, 0.05, 0.32, x, y, 0.45, (r.next() - 0.5) * 0.04), col));
          parts.push(paint(box(0.4, 0.012, 0.06, x, y + 0.03, 0.45 + (r.next() - 0.5) * 0.15), r.pick(vivid)));
        }
      // Rouleaux de tissu debout au fond.
      for (let k = 0; k < 5; k++) {
        const rl = new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8);
        rl.rotateZ((r.next() - 0.5) * 0.25).translate(-0.7 + k * 0.35, T + 0.45, -0.05);
        parts.push(paint(rl, r.pick(vivid)));
      }
      // Pagnes suspendus au fond et à la poutre avant, en plis.
      for (let k = 0; k < 4; k++) {
        const p = new THREE.PlaneGeometry(0.42, 1.25, 4, 1);
        const pp = p.getAttribute('position');
        for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getX(i) * 22) * 0.025);
        p.translate(-0.66 + k * 0.44, 1.75, -0.86);
        parts.push(paint(p, r.pick(vivid)));
      }
      for (let k = 0; k < 3; k++) {
        const p = new THREE.PlaneGeometry(0.4, 0.8, 4, 1);
        const pp = p.getAttribute('position');
        for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getX(i) * 20) * 0.02);
        p.translate(-0.5 + k * 0.5, 1.86, 0.94);
        parts.push(paint(p, r.pick(vivid)));
      }
      break;
    }
    case 'quincaillerie': {
      // Piles de bassines émaillées au sol devant l'étal.
      const enamel = ['#1c7ed6', '#e03131', '#2f9e44', '#f8f9fa', '#fab005'];
      for (let s = 0; s < 3; s++) {
        const col = r.pick(enamel);
        for (let k = 0; k < 4; k++) basin(r, -0.62 + s * 0.62, k * 0.07, 1.08, 0.27 - k * 0.005, col, null, parts);
      }
      // Marmites en alu empilées, seaux, bouilloires sur la table.
      for (let k = 0; k < 4; k++) {
        const p = new THREE.CylinderGeometry(0.17 - k * 0.025, 0.15 - k * 0.025, 0.14, 12);
        p.translate(-0.55, T + 0.07 + k * 0.14, 0.45);
        parts.push(paint(p, k % 2 ? '#adb5bd' : '#ced4da'));
      }
      for (let k = 0; k < 3; k++) {
        const b = new THREE.CylinderGeometry(0.13, 0.1, 0.26, 10);
        b.translate(-0.1 + k * 0.28, T + 0.13, 0.62);
        parts.push(paint(b, r.pick(['#343a40', '#f59f00', '#1c7ed6', '#e03131'])));
      }
      for (let k = 0; k < 2; k++) {
        const kt = new THREE.SphereGeometry(0.11, 10, 6);
        kt.scale(1, 0.85, 1).translate(0.15 + k * 0.4, T + 0.1, 0.2);
        parts.push(paint(kt, '#dee2e6'));
        parts.push(paint(new THREE.CylinderGeometry(0.015, 0.025, 0.14, 5).rotateZ(-0.9).translate(0.27 + k * 0.4, T + 0.15, 0.2), '#dee2e6'));
      }
      // Casseroles, louches et passoires suspendues à la poutre avant.
      for (let k = 0; k < 6; k++) {
        const p = new THREE.CylinderGeometry(0.11, 0.1, 0.08, 10);
        p.rotateX(Math.PI / 2).translate(-0.75 + k * 0.3, 1.95 - (k % 2) * 0.12, 0.94);
        parts.push(paint(p, k % 3 ? '#dee2e6' : '#f08c00'));
      }
      break;
    }
    case 'friperie': {
      // Portant plein de chemises et robes.
      parts.push(paint(box(1.85, 0.03, 0.03, 0, 2.05, 0.92), '#495057'));
      for (let k = 0; k < 8; k++) {
        const col = r.pick(vivid.concat(['#f8f9fa', '#212529', '#4c6ef5']));
        const w = 0.22 + r.next() * 0.06;
        const h = 0.45 + r.next() * 0.25;
        parts.push(paint(box(w, h, 0.03, -0.8 + k * 0.23, 2.02 - h / 2, 0.92 + (k % 2) * 0.03), col));
        parts.push(paint(box(w + 0.12, 0.12, 0.03, -0.8 + k * 0.23, 1.96, 0.92 + (k % 2) * 0.03), col));
      }
      // Tas de vêtements froissés sur la table.
      for (let k = 0; k < 14; k++) {
        const b = box(0.3 + r.next() * 0.15, 0.05, 0.22 + r.next() * 0.1, -0.6 + r.next() * 1.2, T + 0.03 + r.next() * 0.12, 0.2 + r.next() * 0.55);
        parts.push(paint(b, r.pick(vivid.concat(['#f8f9fa', '#343a40', '#74c0fc']))));
      }
      // Chaussures alignées au sol, par paires.
      for (let k = 0; k < 6; k++) {
        const c = r.pick(['#212529', '#f8f9fa', '#4c6ef5', '#e03131', '#8b5e34']);
        for (const dx of [0, 0.11]) {
          parts.push(paint(box(0.09, 0.07, 0.24, -0.75 + k * 0.28 + dx, 0.035, 1.1), c));
          parts.push(paint(box(0.09, 0.02, 0.25, -0.75 + k * 0.28 + dx, 0.008, 1.1), '#f1f3f5'));
        }
      }
      break;
    }
    case 'reserve':
      for (let k = 0; k < 3; k++) parts.push(paint(box(0.5, 0.4, 0.5, -0.55 + k * 0.55, T + 0.2, 0.3), r.pick(['#8a6a4a', '#a07850', '#6f5238'])));
      parts.push(paint(box(0.6, 0.35, 0.4, 0, T + 0.58, 0.3), '#e9dcc0'));
      break;
  }
  return bakeAO(merge(parts, true), 0.6);
}
