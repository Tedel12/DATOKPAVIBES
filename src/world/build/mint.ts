// Modèles Mint (CC0) posés sur les étals proches : fruits, légumes, ustensiles.
// Toutes leurs textures sont regroupées au chargement dans un atlas 8×8 (cases de 128 px) :
// les présentoirs d'une zone fusionnent en une seule géométrie, donc 1 appel de dessin par variante.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mulberry32, type Rng } from '../../core/rng';
import type { ZoneId } from '../catalog';

const GRID = 8;
const CELL_PX = 128;

export interface MintKit {
  /** Géométrie d'un modèle (base à y = 0, centré en x/z), UV déjà ramenées dans l'atlas. */
  get(name: string): THREE.BufferGeometry | undefined;
  material: THREE.MeshStandardMaterial;
  dispose(): void;
}

/** Prépare l'atlas et les géométries de props.glb. */
export function buildMintKit(gltf: GLTF): MintKit {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = GRID * CELL_PX;
  const g = canvas.getContext('2d')!;
  const geos = new Map<string, THREE.BufferGeometry>();
  let slot = 0;
  gltf.scene.updateMatrixWorld(true);
  for (const node of [...gltf.scene.children]) {
    if (slot >= GRID * GRID) break;
    const col = slot % GRID;
    const row = Math.floor(slot / GRID);
    const parts: THREE.BufferGeometry[] = [];
    let drawn = false;
    // Inverse de la position du nœud en x/z : le modèle est recentré sur son pied.
    const recenter = new THREE.Matrix4().makeTranslation(-node.position.x, 0, -node.position.z);
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (!drawn) {
        drawn = true;
        const img = mat.map?.image as CanvasImageSource | undefined;
        if (img) g.drawImage(img, col * CELL_PX, row * CELL_PX, CELL_PX, CELL_PX);
        else {
          g.fillStyle = `#${mat.color.getHexString()}`;
          g.fillRect(col * CELL_PX, row * CELL_PX, CELL_PX, CELL_PX);
        }
      }
      const geo = mesh.geometry.clone();
      for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
      if (!geo.getAttribute('normal')) geo.computeVertexNormals();
      if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2).fill(0.5), 2));
      if (!geo.index) geo.setIndex(Array.from({ length: geo.getAttribute('position').count }, (_, i) => i));
      geo.applyMatrix4(recenter.clone().multiply(mesh.matrixWorld));
      // UV ramenées dans la case (un demi-texel de marge contre les fuites du filtrage).
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      const pad = 1 / CELL_PX;
      for (let i = 0; i < uv.count; i++) {
        const u = Math.min(1 - pad, Math.max(pad, uv.getX(i) - Math.floor(uv.getX(i)) || uv.getX(i)));
        const v = Math.min(1 - pad, Math.max(pad, uv.getY(i) - Math.floor(uv.getY(i)) || uv.getY(i)));
        uv.setXY(i, (col + u) / GRID, (row + v) / GRID);
      }
      parts.push(geo);
    });
    if (!parts.length) continue;
    const merged = parts.length > 1 ? mergeGeometries(parts, false) : parts[0];
    if (!merged) continue;
    merged.computeBoundingBox();
    merged.translate(0, -merged.boundingBox!.min.y, 0);
    geos.set(node.name, merged);
    slot++;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; // convention glTF
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
  return {
    get: (name) => geos.get(name),
    material,
    dispose() {
      for (const geo of geos.values()) geo.dispose();
      tex.dispose();
      material.dispose();
    },
  };
}

type Place = [name: string, x: number, y: number, z: number, rotY?: number, tilt?: number, scale?: number];

/** Dessus de table (repère de l'étal : +z vers l'allée). */
const T = 0.89;

/** Petit tas : n exemplaires serrés en cercle, une deuxième couche au centre. */
function heap(r: Rng, name: string, x: number, y: number, z: number, n: number, step: number): Place[] {
  const out: Place[] = [];
  for (let k = 0; k < n; k++) {
    const ring = k < 6 ? 0 : 1;
    const a = (k / Math.min(6, n)) * Math.PI * 2 + r.next() * 0.4;
    const rad = ring ? 0 : step;
    out.push([name, x + Math.cos(a) * rad, y + ring * step * 0.8, z + Math.sin(a) * rad * 0.8, r.next() * 6.3, (r.next() - 0.5) * 0.6]);
  }
  return out;
}

/** Présentoir Mint d'une zone (variante 0 ou 1). Vide pour les zones sans modèles adaptés. */
function layout(zone: ZoneId, variant: number): Place[] {
  const r = mulberry32(0x3a17 + variant * 97 + zone.length);
  const p: Place[] = [];
  switch (zone) {
    case 'vivres':
      if (variant === 0) {
        p.push(...heap(r, 'red-tomato', -0.62, T, 0.6, 7, 0.07));
        p.push(...heap(r, 'whole-red-onion', -0.2, T, 0.62, 7, 0.075));
        p.push(...heap(r, 'whole-orange', 0.22, T, 0.6, 7, 0.075));
        p.push(['striped-watermelon', 0.62, T, 0.45, 0.4], ['whole-pineapple', 0.55, T, 0.75, 1], ['whole-pineapple', 0.72, T, 0.72, 2.2]);
        p.push(['banana-bunch', -0.5, T, 0.2, 0.3], ['ripe-papaya', 0.05, T, 0.25, 0, 1.4], ['ripe-papaya', 0.2, T, 0.2, 1, 1.4]);
        for (let k = 0; k < 4; k++) p.push(['yam-root', 0.3 + k * 0.14, 0.06, 1.05, 0.2 * k, 1.5]);
      } else {
        p.push(...heap(r, 'ripe-mango', -0.62, T, 0.6, 7, 0.09));
        p.push(...heap(r, 'roma-tomato', -0.22, T, 0.62, 7, 0.06));
        p.push(...heap(r, 'whole-lime', 0.15, T, 0.62, 7, 0.055));
        p.push(['brown-coconut', 0.55, T, 0.6, 0.3], ['brown-coconut', 0.72, T, 0.48, 1.4], ['purple-eggplant', 0.45, T, 0.3, 0.2, 1.5], ['purple-eggplant', 0.6, T, 0.22, 1.1, 1.5]);
        p.push(['wicker-fruit-basket', -0.45, T, 0.18, 0.2], ['green-plantain', 0.0, T, 0.2, 0.4, 1.4], ['green-plantain', 0.1, T, 0.25, 0.7, 1.4], ['green-plantain', 0.2, T, 0.2, 0.2, 1.4]);
        for (let k = 0; k < 3; k++) p.push(['cassava-root', 0.35 + k * 0.15, 0.05, 1.05, 0.3 * k, 1.5]);
        p.push(['sweet-potato', 0.1, 0, 1.15, 0.5], ['sweet-potato', 0.2, 0, 1.05, 1.3]);
      }
      break;
    case 'epices':
      p.push(...heap(r, variant ? 'green-chili-pepper' : 'red-chili-pepper', 0.62, T, 0.62, 9, 0.06));
      p.push(...heap(r, 'orange-habanero-pepper', 0.25, T, 0.62, 7, 0.045));
      p.push(...heap(r, variant ? 'white-garlic-bulb' : 'fresh-ginger-root', -0.15, T, 0.62, 7, 0.065));
      p.push(...heap(r, variant ? 'yellow-onion' : 'whole-red-onion', -0.55, T, 0.62, 7, 0.075));
      break;
    case 'quincaillerie':
      p.push(['stainless-steel-cooking-pot', -0.1, T, 0.62, 0.3], ['black-nonstick-cooking-pot', 0.25, T, 0.6, 1.1]);
      p.push(['enamel-camping-kettle', 0.6, T, 0.62, -0.5], ['ceramic-mixing-bowl', 0.15, T, 0.2, 0], ['cast-iron-frying-pan', 0.62, T, 0.25, 2]);
      p.push(['stainless-steel-soup-ladle', -0.15, T, 0.25, 1.4, 1.45], ['blue-plastic-bucket', 0.75, 0, 1.1, 0.3]);
      if (variant) p.push(['red-fuel-jerry-can', -0.75, 0, 1.12, 0.4], ['hard-cooler-box', 0.85, 0, -0.1, 1.5]);
      else p.push(['blue-plastic-bucket', 0.48, 0, 1.15, 1.2]);
      break;
    default:
      break;
  }
  // La vendeuse s'assoit sur une chaise en plastique ou un tabouret derrière la table (toutes zones).
  p.push(variant ? ['three-legged-wooden-stool', 0.55, 0, -0.55, 0.3] : ['plastic-stacking-chair', 0.6, 0, -0.6, Math.PI + 0.3]);
  if (zone === 'pagnes' || zone === 'friperie') p.push(['low-poly-wooden-supply-crate', -0.7, 0, -0.55, 0.2]);
  return p;
}

/** Géométrie fusionnée du présentoir Mint d'une zone et d'une variante. */
export function mintDisplayGeometry(kit: MintKit, zone: ZoneId, variant: number): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (const [name, x, y, z, rot = 0, tilt = 0, scale = 1] of layout(zone, variant)) {
    const geo = kit.get(name);
    if (!geo) continue;
    // Rotation d'abord, puis reposé sur son point le plus bas (un fruit couché ne s'enfonce pas).
    const c = geo.clone();
    c.applyMatrix4(m.compose(v.set(0, 0, 0), q.setFromEuler(e.set(0, rot, tilt, 'YXZ')), s.setScalar(scale)));
    c.computeBoundingBox();
    c.translate(x, y - c.boundingBox!.min.y, z);
    parts.push(c);
  }
  if (!parts.length) return null;
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}
