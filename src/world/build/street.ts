// Bord des rues de Cotonou (d'après Benin3D, bordure.js) : kiosques de dépôt-retrait, tables de kpayo (essence
// en bouteilles), vulcanisateurs, vendeuses sous parasol, boutiques-conteneurs, panneaux peints. Enseignes
// inventées (pas de vraies marques). Tout est fusionné : un appel de dessin pour les objets, un pour les enseignes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, type Rng } from '../../core/rng';
import type { Market } from '../generator';
import { CELL, Cell, DIRS, GRID, cellCenter, idx, inside } from '../grid';

const SIGNS = ['DÉPÔT RETRAIT', 'TRANSFERT', 'VULCANISATEUR', 'COUTURE', 'SOUDURE', 'CABINE', 'COIFFURE', 'FRIPERIE'] as const;
const SIGN_COLORS: Record<string, [string, string]> = {
  'DÉPÔT RETRAIT': ['#f2c21b', '#1d1a16'],
  TRANSFERT: ['#1e40af', '#ffffff'],
  VULCANISATEUR: ['#f4f1ea', '#c8382f'],
  COUTURE: ['#7c2d12', '#ffffff'],
  SOUDURE: ['#1f2326', '#f2c21b'],
  CABINE: ['#15803d', '#ffffff'],
  COIFFURE: ['#c8382f', '#ffffff'],
  FRIPERIE: ['#f4f1ea', '#1e40af'],
};
const ROWS = SIGNS.length;

/** Atlas des enseignes peintes : une ligne par texte. */
function signAtlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64 * ROWS;
  const ctx = c.getContext('2d')!;
  SIGNS.forEach((t, i) => {
    const [bg, ink] = SIGN_COLORS[t];
    ctx.fillStyle = bg;
    ctx.fillRect(0, i * 64, 512, 64);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, i * 64 + 4, 504, 56);
    ctx.fillStyle = ink;
    ctx.font = '900 40px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, 256, i * 64 + 34, 480);
    // Peinture un peu passée.
    const r = mulberry32(i + 3);
    for (let k = 0; k < 160; k++) {
      ctx.fillStyle = `rgba(255,255,255,${r.next() * 0.12})`;
      ctx.fillRect(r.next() * 512, i * 64 + r.next() * 64, 2 + r.next() * 6, 1 + r.next() * 3);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

class Kit {
  parts: THREE.BufferGeometry[] = [];
  signs: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private base = new THREE.Matrix4();
  at(base: THREE.Matrix4): this {
    this.base = base;
    return this;
  }
  /** Pièce de couleur unie, posée en coordonnées locales (+z vers la rue). */
  add(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): void {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    this.local.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
    geo.applyMatrix4(this.m.multiplyMatrices(this.base, this.local));
    const c = new THREE.Color(color);
    const n = geo.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    geo.deleteAttribute('uv');
    this.parts.push(geo);
  }
  /** Enseigne (deux faces) lue dans l'atlas. */
  sign(text: (typeof SIGNS)[number], w: number, h: number, x: number, y: number, z: number): void {
    const row = SIGNS.indexOf(text);
    for (const back of [false, true]) {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / ROWS);
      if (back) g.rotateY(Math.PI);
      this.local.makeTranslation(x, y, z + (back ? -0.02 : 0.02));
      g.applyMatrix4(this.m.multiplyMatrices(this.base, this.local));
      this.signs.push(g);
    }
  }
}

type Fab = (k: Kit, rng: Rng) => void;

const FAB: Record<string, Fab> = {
  // Kiosque de dépôt-retrait : cabine peinte, guichet, chaise en plastique.
  kiosque(k, rng) {
    const blue = rng.chance(0.35);
    k.add(new THREE.BoxGeometry(1.5, 2.2, 1.1), blue ? '#1d4ed8' : '#facc15', 0, 1.1, -0.2);
    k.add(new THREE.BoxGeometry(1.1, 0.55, 0.06), '#1f2326', 0, 1.3, 0.37);
    k.add(new THREE.BoxGeometry(1.7, 0.08, 1.4), '#e5e7eb', 0, 2.24, -0.15);
    k.sign(blue ? 'TRANSFERT' : 'DÉPÔT RETRAIT', 1.6, 0.42, 0, 2.55, 0.25);
    k.add(new THREE.BoxGeometry(0.42, 0.42, 0.42), '#2f6fb0', 0.95, 0.21, 0.55);
  },
  // Kpayo : essence en bouteilles sur une table, bidons jaunes, parasol.
  kpayo(k, rng) {
    k.add(new THREE.BoxGeometry(1.4, 0.07, 0.6), '#7a5a3a', 0, 0.82, 0);
    for (const [x, z] of [
      [-0.62, -0.25],
      [0.62, -0.25],
      [-0.62, 0.25],
      [0.62, 0.25],
    ])
      k.add(new THREE.BoxGeometry(0.05, 0.82, 0.05), '#5b4330', x, 0.41, z);
    for (let i = 0; i < 10; i++) k.add(new THREE.CylinderGeometry(0.05, 0.06, 0.34, 6), '#e7a521', -0.56 + (i % 5) * 0.28, 1.02, -0.13 + Math.floor(i / 5) * 0.26);
    for (let i = 0; i < 3; i++) k.add(new THREE.BoxGeometry(0.3, 0.42, 0.2), '#e2b13c', 0.95, 0.21, -0.3 + i * 0.28);
    parasol(k, rng, 0, -0.1);
  },
  // Vulcanisateur : pile de pneus, compresseur rouge, panneau peint sur deux poteaux.
  vulca(k) {
    for (let i = 0; i < 5; i++) k.add(new THREE.TorusGeometry(0.3, 0.11, 6, 10), '#1c1c1e', -0.6, 0.12 + i * 0.22, 0, 0, Math.PI / 2);
    k.add(new THREE.CylinderGeometry(0.22, 0.22, 0.65, 8), '#c8382f', 0.45, 0.3, 0, 0, 0, Math.PI / 2);
    for (const x of [-0.8, 0.8]) k.add(new THREE.CylinderGeometry(0.045, 0.045, 2.4, 5), '#5b4330', x, 1.2, -0.4);
    k.sign('VULCANISATEUR', 2, 0.5, 0, 2.2, -0.36);
  },
  // Vendeuse au bord de la route : tabouret, bassine de fruits, parasol (la vendeuse elle-même : people.ts).
  etal(k, rng) {
    k.add(new THREE.BoxGeometry(0.55, 0.38, 0.55), '#8a6a48', -0.3, 0.19, 0.1);
    k.add(new THREE.CylinderGeometry(0.42, 0.3, 0.22, 10), '#c9ccd0', -0.3, 0.49, 0.1);
    const fruit = rng.pick(['#f08c00', '#e03131', '#f2c21b', '#2f9e44']);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      k.add(new THREE.SphereGeometry(0.09, 6, 4), fruit, -0.3 + Math.cos(a) * 0.2, 0.62, 0.1 + Math.sin(a) * 0.2);
    }
    parasol(k, rng, 0.1, 0);
  },
  // Boutique-conteneur en tôle peinte, ouverte côté rue, enseigne au-dessus.
  conteneur(k, rng) {
    const col = rng.pick(['#b5422d', '#2f5f8a', '#3c7a4f', '#d58a2a', '#7a4a2c']);
    k.add(new THREE.BoxGeometry(2.9, 2.5, 1.4), col, 0, 1.25, -0.25);
    k.add(new THREE.BoxGeometry(1.9, 2.0, 0.06), '#1f2326', 0, 1.05, 0.47);
    for (let i = 0; i < 9; i++) k.add(new THREE.BoxGeometry(0.03, 2.4, 0.04), '#1b1b1b', -1.4 + i * 0.35, 1.25, 0.46);
    k.sign(rng.pick(['COUTURE', 'COIFFURE', 'FRIPERIE', 'CABINE', 'SOUDURE'] as const), 2.4, 0.5, 0, 2.8, 0.47);
  },
};

function parasol(k: Kit, rng: Rng, x: number, z: number): void {
  k.add(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 5), '#555555', x, 1.15, z);
  k.add(new THREE.ConeGeometry(1.4, 0.5, 10, 1, true), rng.pick(['#c8382f', '#2f6fb0', '#e9b62c', '#2f8a4a', '#f2efe6']), x, 2.4, z);
}

export interface StreetView {
  group: THREE.Group;
  /** Kiosques (pour la réplique « Dépôt, retrait ! » quand Koffi passe). */
  kiosks: THREE.Vector3[];
  dispose(): void;
}

/** Objets posés sur les trottoirs, côté immeubles, jamais devant une porte, un lampadaire ou un passage. */
export function buildStreet(m: Market): StreetView {
  const rng = mulberry32(m.seed ^ 0x57ee7);
  const kit = new Kit();
  const doorCells = new Set(m.doors.map((d) => idx(d.x, d.y)));
  const taken = new Set<number>();
  const kiosks: THREE.Vector3[] = [];
  const kinds = ['kiosque', 'kpayo', 'vulca', 'etal', 'conteneur', 'etal', 'kpayo'];
  for (let y = 1; y < GRID - 1; y++)
    for (let x = 1; x < GRID - 1; x++) {
      const i = idx(x, y);
      if (m.cells[i] !== Cell.Sidewalk || doorCells.has(i)) continue;
      // Mêmes règles que les lampadaires et arbres de city.ts : on n'y touche pas.
      if ((x * 7 + y * 13) % 11 === 0 || (x * 5 + y * 3) % 17 === 0) continue;
      let road = -1;
      let wall = -1;
      DIRS.forEach(([dx, dy], d) => {
        const c = inside(x + dx, y + dy) ? m.cells[idx(x + dx, y + dy)] : -1;
        if (c === Cell.Road) road = d;
        if (c === Cell.Building) wall = d;
      });
      if (road < 0 || wall < 0 || (road + 2) % 4 !== wall) continue;
      // Ni près d'une porte de cliente, ni près d'un autre objet, ni d'un passage piéton.
      let near = false;
      for (let a = -2; a <= 2 && !near; a++)
        for (let b = -2; b <= 2 && !near; b++) {
          const j = idx(x + a, y + b);
          if (doorCells.has(j) || taken.has(j) || m.crossings.includes(j)) near = true;
        }
      if (near || !rng.chance(0.16)) continue;
      taken.add(i);
      const [dx, dy] = DIRS[road];
      const kind = rng.pick(kinds);
      // Collé au mur, tourné vers la rue.
      const px = cellCenter(x) - dx * (CELL / 2 - 0.75);
      const pz = cellCenter(y) - dy * (CELL / 2 - 0.75);
      const base = new THREE.Matrix4().compose(new THREE.Vector3(px, 0, pz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dx, dy)), new THREE.Vector3(1, 1, 1));
      FAB[kind](kit.at(base), rng);
      if (kind === 'kiosque') kiosks.push(new THREE.Vector3(px, 0, pz));
    }
  const group = new THREE.Group();
  const own: { dispose(): void }[] = [];
  if (kit.parts.length) {
    const g = mergeGeometries(kit.parts)!;
    for (const p of kit.parts) p.dispose();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    own.push(g, mat);
  }
  if (kit.signs.length) {
    const g = mergeGeometries(kit.signs)!;
    for (const p of kit.signs) p.dispose();
    const tex = signAtlas();
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
    group.add(new THREE.Mesh(g, mat));
    own.push(g, mat, tex);
  }
  return {
    group,
    kiosks,
    dispose() {
      for (const o of own) o.dispose();
    },
  };
}
