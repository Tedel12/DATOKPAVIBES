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
