// Maisons de Cotonou, faites en code d'après Benin3D : murs en crépi peint (enduit photo), atlas de façades
// (boutiques à rideau métallique, portails en tôle, persiennes, balcons à balustres), dalle de toit à acrotère,
// citernes noires, cages d'escalier, fers à béton des maisons inachevées, petites maisons à toit de tôle rouillée.
// Toute la ville tient en quelques maillages fusionnés (carrés de 48 m) : un appel de dessin par carré visible.
import * as THREE from 'three';
import { mulberry32, type Rng } from '../../core/rng';
import type { Building } from '../generator';
import { CELL, GRID, cellCenter } from '../grid';
import type { BeninTextures } from './benin';

/** Hauteur d'un niveau et largeur d'une case de l'atlas (m). */
const LEVEL = 3.15;
const BAY = 3.3;
const CHUNK = 48;

// Peintures relevées par Benin3D (drone, 2026) : béton brut, crème, saumon, bleu pâle, ocre, vert d'eau.
const WALLS = ['#f2efe8', '#ebe7df', '#efe4d2', '#e6e2da', '#b6b3ab', '#a8a69f', '#c3c0b7', '#e2b6a0', '#d9a28c', '#e9c4b2', '#b7cfd8', '#9fbecb', '#dcb57c', '#c9d2bb', '#e8cf86', '#ecc58f'];
// Tôles surtout rouillées, quelques grises neuves, une bleue de temps en temps.
const TINS = ['#9aa1a4', '#8c9396', '#a0684a', '#8f5f47', '#7a4a36', '#8b5a3c', '#9a6b4f', '#4f7fae'];
const SLAB = ['#b9b5ab', '#aba79e', '#c4c0b6', '#9f9c94'];

/** Genres de surfaces (aFac.w) lus par le shader. */
const enum Kind {
  Facade = 0,
  Plain = 2,
  Slab = 3,
  Tin = 4,
  Bare = 5,
  /** Portail en tôle (photo en gris, teinte du sommet). */
  Gate = 6,
}

const GATES = ['#3d7fb8', '#3f9a5c', '#b03a32', '#aab0b4', '#4a5058', '#2a8fb5', '#d1a53a'];

class Chunk {
  pos: number[] = [];
  nrm: number[] = [];
  col: number[] = [];
  fac: number[] = [];
  idx: number[] = [];
  vert(x: number, y: number, z: number, n: THREE.Vector3, c: THREE.Color, f: [number, number, number, number]): number {
    this.pos.push(x, y, z);
    this.nrm.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
    this.fac.push(...f);
    return this.pos.length / 3 - 1;
  }
  /** Quadrilatère a b c d dans le sens trigonométrique vu de devant. */
  quad(v: number[]): void {
    this.idx.push(v[0], v[1], v[2], v[0], v[2], v[3]);
  }
  /** Ajoute une géométrie Three (tournée et posée) d'une seule couleur. */
  geo(g: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.Color, kind: Kind): void {
    g.applyMatrix4(m);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const base = this.pos.length / 3;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) this.vert(p.getX(i), p.getY(i), p.getZ(i), v.set(n.getX(i), n.getY(i), n.getZ(i)), c, [p.getX(i), p.getZ(i), 0, kind]);
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose();
  }
  mesh(mat: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aFac', new THREE.Float32BufferAttribute(this.fac, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  }
}

const up = new THREE.Vector3(0, 1, 0);

/**
 * Mur vertical de a à b (vus du dehors : a à gauche), de y0 à y1, normale n.
 * Façade : aFac.x compte les cases de l'atlas (un nombre entier par mur, pas de fenêtre coupée).
 */
function wall(ch: Chunk, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, n: THREE.Vector3, c: THREE.Color, kind: Kind, seed: number, floors: number): void {
  const len = Math.hypot(bx - ax, bz - az);
  const bays = kind === Kind.Facade ? Math.max(1, Math.round(len / BAY)) : len / BAY;
  ch.quad([
    ch.vert(ax, y0, az, n, c, [0, seed, floors, kind]),
    ch.vert(bx, y0, bz, n, c, [bays, seed, floors, kind]),
    ch.vert(bx, y1, bz, n, c, [bays, seed, floors, kind]),
    ch.vert(ax, y1, az, n, c, [0, seed, floors, kind]),
  ]);
}

interface HouseSpec {
  x: number;
  z: number;
  rot: number;
  /** Côté du carré au sol (m). */
  w: number;
  floors: number;
  /** Bâtiment de rue (acrotère, citerne, fers…) ou simple remplissage. */
  dressed: boolean;
  /** Concession : mur de clôture et portail, maison en retrait. */
  compound?: boolean;
}

/**
 * Concession : mur de clôture peint (2,4 m) avec un portail en tôle côté rue, la maison en retrait derrière,
 * un manguier dans la cour. Comme la plupart des maisons de Cotonou.
 */
function compound(ch: Chunk, h: HouseSpec, rng: Rng): void {
  const wallCol = new THREE.Color(rng.pick(WALLS)).convertSRGBToLinear();
  const seed = Math.floor(rng.next() * 97) + 1;
  const half = h.w / 2;
  const WH = 2.4;
  const n = new THREE.Vector3();
  for (let k = 0; k < 4; k++) {
    const a = h.rot + (k * Math.PI) / 2;
    n.set(Math.sin(a), 0, Math.cos(a));
    const rx = n.z;
    const rz = -n.x;
    const cx = h.x + n.x * half;
    const cz = h.z + n.z * half;
    const shade = wallCol.clone().multiplyScalar(k % 2 ? 0.94 : 1);
    wall(ch, cx - rx * half, cz - rz * half, cx + rx * half, cz + rz * half, 0, WH, n, shade, Kind.Plain, seed, 1);
    const ix = n.x * 0.2;
    const iz = n.z * 0.2;
    wall(ch, cx + rx * half - ix, cz + rz * half - iz, cx - rx * half - ix, cz - rz * half - iz, 0, WH, n.clone().negate(), shade, Kind.Plain, seed, 1);
    // Chaperon gris sur le mur.
    const cap = new THREE.Matrix4().compose(new THREE.Vector3(cx - ix / 2, WH + 0.04, cz - iz / 2), new THREE.Quaternion().setFromAxisAngle(up, a), new THREE.Vector3(1, 1, 1));
    ch.geo(new THREE.BoxGeometry(h.w, 0.08, 0.3), cap, new THREE.Color('#8f8b84').convertSRGBToLinear(), Kind.Bare);
    if (k === 0) {
      // Portail à deux battants, posé juste devant le mur (3 m sur 2,2 m).
      const gw = 1.5;
      const gc = new THREE.Color(rng.pick(GATES)).convertSRGBToLinear();
      const ox = cx + n.x * 0.03;
      const oz = cz + n.z * 0.03;
      const v = (s: number, y: number, u: number, t: number): number => ch.vert(ox + rx * s, y, oz + rz * s, n, gc, [u, t, 0, Kind.Gate]);
      ch.quad([v(-gw, 0, 0, 0), v(gw, 0, 1, 0), v(gw, 2.2, 1, 1), v(-gw, 2.2, 0, 1)]);
    }
  }
  // La maison, en retrait au fond de la cour.
  const f = new THREE.Vector3(Math.sin(h.rot), 0, Math.cos(h.rot));
  const inner = h.w - 2.4;
  house(ch, { ...h, x: h.x - f.x * 0.6, z: h.z - f.z * 0.6, w: inner, compound: false }, rng);
  // Manguier dans un coin de la cour.
  const r = new THREE.Vector3(f.z, 0, -f.x);
  const side = rng.chance(0.5) ? 1 : -1;
  const tx = h.x + f.x * (half - 0.7) + r.x * side * (half - 0.7);
  const tz = h.z + f.z * (half - 0.7) + r.z * side * (half - 0.7);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  ch.geo(new THREE.CylinderGeometry(0.12, 0.18, 2.6, 6), m.compose(new THREE.Vector3(tx, 1.3, tz), q, new THREE.Vector3(1, 1, 1)), new THREE.Color('#5a4330').convertSRGBToLinear(), Kind.Bare);
  ch.geo(new THREE.IcosahedronGeometry(1.4, 1), m.compose(new THREE.Vector3(tx, 3.3, tz), q, new THREE.Vector3(1, 0.75, 1)), new THREE.Color('#5a9a4c').convertSRGBToLinear(), Kind.Bare);
}

function house(ch: Chunk, h: HouseSpec, rng: Rng): void {
  if (h.compound) return compound(ch, h, rng);
  const wallCol = new THREE.Color(rng.pick(WALLS)).convertSRGBToLinear();
  const seed = Math.floor(rng.next() * 97) + 1;
  const H = h.floors * LEVEL;
  const half = h.w / 2;
  const tin = h.dressed && h.floors === 1 && rng.chance(0.6);
  const unfinished = h.dressed && !tin && h.floors >= 2 && rng.chance(0.25);
  const n = new THREE.Vector3();
  const corners: [number, number][] = [];
  // Les 4 murs : k = 0 côté rue.
  for (let k = 0; k < 4; k++) {
    const a = h.rot + (k * Math.PI) / 2;
    n.set(Math.sin(a), 0, Math.cos(a));
    const rx = n.z;
    const rz = -n.x;
    const cx = h.x + n.x * half;
    const cz = h.z + n.z * half;
    const ax = cx - rx * half;
    const az = cz - rz * half;
    const bx = cx + rx * half;
    const bz = cz + rz * half;
    corners.push([ax, az]);
    const shade = wallCol.clone().multiplyScalar(k % 2 ? 0.94 : 1);
    wall(ch, ax, az, bx, bz, 0, H, n, shade, Kind.Facade, seed + k * 0.37, h.floors);
    if (h.dressed && !tin && !unfinished) {
      // Acrotère : 0,6 m au-dessus de la dalle, faces extérieure et intérieure.
      wall(ch, ax, az, bx, bz, H, H + 0.6, n, shade, Kind.Plain, seed, h.floors);
      const ix = n.x * 0.15;
      const iz = n.z * 0.15;
      wall(ch, bx - ix, bz - iz, ax - ix, az - iz, H, H + 0.6, n.clone().negate(), shade, Kind.Plain, seed, h.floors);
    }
  }
  if (tin) {
    // Toit de tôle à un pan : haut à l'arrière, débord de 0,3 m, pignons triangulaires sur les côtés.
    const f = new THREE.Vector3(Math.sin(h.rot), 0, Math.cos(h.rot));
    const r = new THREE.Vector3(f.z, 0, -f.x);
    const o = half + 0.3;
    const yF = H + 0.15;
    const yB = H + 0.85;
    const tinCol = new THREE.Color(rng.pick(TINS)).convertSRGBToLinear();
    const slope = new THREE.Vector3(f.x * 0.7, 2 * o, f.z * 0.7).normalize();
    const p = (s: number, t: number, y: number): [number, number, number] => [h.x + r.x * s + f.x * t, y, h.z + r.z * s + f.z * t];
    const v = (s: number, t: number, y: number, down: number): number => {
      const q = p(s, t, y);
      return ch.vert(q[0], q[1], q[2], slope, tinCol, [s + o, down, 0, Kind.Tin]);
    };
    ch.quad([v(-o, o, yF, 2 * o), v(o, o, yF, 2 * o), v(o, -o, yB, 0), v(-o, -o, yB, 0)]);
    // Pignons (côtés gauche et droit), de la couleur du mur ; les deux sens, pour ne pas dépendre de l'ordre.
    const yTop = (t: number): number => yF + ((yB - yF) * (o - t)) / (2 * o);
    for (const s of [-1, 1]) {
      const nn = new THREE.Vector3(r.x * s, 0, r.z * s);
      const a = p(s * half, half, H);
      const b = p(s * half, -half, H);
      const c = p(s * half, -half, yTop(-half));
      const i0 = ch.vert(a[0], a[1], a[2], nn, wallCol, [0, seed, 1, Kind.Plain]);
      const i1 = ch.vert(b[0], b[1], b[2], nn, wallCol, [1, seed, 1, Kind.Plain]);
      const i2 = ch.vert(c[0], c[1], c[2], nn, wallCol, [1, seed, 1, Kind.Plain]);
      ch.idx.push(i0, i1, i2, i0, i2, i1);
    }
    return;
  }
  // Dalle de toit.
  const slabCol = new THREE.Color(rng.pick(SLAB)).convertSRGBToLinear();
  const y = H + 0.02;
  ch.quad(
    corners.map(([x, z]) => ch.vert(x, y, z, up, slabCol, [x, z, 0, Kind.Slab])),
  );
  if (!h.dressed) return;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(up, h.rot);
  const local = (s: number, t: number, yy: number): THREE.Vector3 =>
    new THREE.Vector3(s, yy, t).applyQuaternion(q).add(new THREE.Vector3(h.x, 0, h.z));
  if (unfinished) {
    // Fers à béton qui attendent l'étage suivant, aux angles et au milieu des murs.
    const rust = new THREE.Color('#6b4a32').convertSRGBToLinear();
    for (const s of [-1, 0, 1])
      for (const t of [-1, 0, 1]) {
        if (s === 0 && t === 0) continue;
        for (const d of [-0.08, 0.08])
          ch.geo(new THREE.BoxGeometry(0.03, 1.1, 0.03), m.compose(local(s * (half - 0.2) + d, t * (half - 0.2), H + 0.55), q, new THREE.Vector3(1, 1, 1)), rust, Kind.Bare);
      }
    return;
  }
  if (rng.chance(0.55)) {
    // Citerne noire (polytank) sur son socle.
    const s = (rng.chance(0.5) ? 1 : -1) * (half - 1.1);
    const t = -(half - 1.1);
    ch.geo(new THREE.CylinderGeometry(0.55, 0.6, 1.2, 10), m.compose(local(s, t, H + 1.1), q, new THREE.Vector3(1, 1, 1)), new THREE.Color('#1b1d20').convertSRGBToLinear(), Kind.Bare);
    ch.geo(new THREE.BoxGeometry(1.3, 0.5, 1.3), m.compose(local(s, t, H + 0.25), q, new THREE.Vector3(1, 1, 1)), slabCol, Kind.Bare);
  }
  if (h.floors >= 2 && rng.chance(0.4)) {
    // Cage d'escalier qui dépasse sur le toit, porte en tôle.
    const s = (rng.chance(0.5) ? 1 : -1) * (half - 1.1);
    ch.geo(new THREE.BoxGeometry(1.8, 2.4, 1.8), m.compose(local(s, half - 1.2, H + 1.2), q, new THREE.Vector3(1, 1, 1)), wallCol, Kind.Plain);
  }
}

/** Matériau partagé : enduit, atlas de façades (fenêtres allumées la nuit), dalle et tôle. */
function houseMaterial(tex: BeninTextures, night: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  mat.customProgramCacheKey = () => 'houses';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uFacade = { value: tex.facades };
    s.uniforms.uEnduit = { value: tex.enduit };
    s.uniforms.uTole = { value: tex.tole };
    s.uniforms.uDalle = { value: tex.dalle };
    s.uniforms.uPortail = { value: tex.portail };
    s.uniforms.uNight = night;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFac;\nvarying vec4 vFac;\nvarying vec3 vHPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFac = aFac;\nvHPos = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vFac;
        varying vec3 vHPos;
        uniform sampler2D uFacade, uEnduit, uTole, uDalle, uPortail;
        uniform float uNight;
        float hh(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float kind = vFac.w;
          // Coordonnées et dérivées calculées hors des branches (dérivées fiables aux bords des faces).
          vec2 gE = vec2(vFac.x * ${BAY.toFixed(2)}, vHPos.y) / 3.6;
          vec2 dEx = dFdx(gE), dEy = dFdy(gE);
          vec2 g = vec2(vFac.x, vHPos.y / ${LEVEL.toFixed(2)});
          vec2 dGx = dFdx(g), dGy = dFdy(g);
          vec2 gR = vFac.xy;
          vec2 dRx = dFdx(gR), dRy = dFdy(gR);
          if (kind < 2.5) {
            // Enduit : grain, coulures, fissures fines sur la peinture de chaque maison.
            diffuseColor.rgb *= max(vec3(0.0), 1.0 + (textureGrad(uEnduit, gE, dEx, dEy).rgb * 2.0 - 1.0) * 1.5);
          }
          if (kind < 0.5) {
            float seed = vFac.y;
            float floors = vFac.z;
            vec2 f = fract(g);
            vec2 cell = floor(g);
            float nearF = 1.0 - smoothstep(0.35, 0.95, length(fwidth(g)));
            float h1 = hh(vec3(cell, seed));
            float hb = hh(vec3(seed, 1.7, 3.1));
            float row = 0.0;
            float col = floor(h1 * 8.0);
            if (cell.y > 0.5) {
              row = hb < 0.55 ? 1.0 : 2.0;
              col = h1 > 0.8 ? mod(floor(h1 * 53.0), 8.0) : floor(hh(vec3(seed, 5.0, 1.0)) * 8.0);
            }
            if (cell.y < floors - 0.5) {
              vec2 uvA = (vec2(col, row) + f) / vec2(8.0, 3.0);
              vec4 tx = textureGrad(uFacade, uvA, dGx / vec2(8.0, 3.0), dGy / vec2(8.0, 3.0));
              diffuseColor.rgb = mix(diffuseColor.rgb, tx.rgb, tx.a * nearF);
              // La nuit, une partie des vitres s'allume (lumière chaude, parfois bleutée comme une télé).
              // Tout élément de l'atlas aux étages (fenêtre, persienne, balcon) s'éclaire, d'autant plus qu'il est sombre :
              // les vitres brillent, les cadres clairs restent presque éteints.
              float lum = dot(tx.rgb, vec3(0.299, 0.587, 0.114));
              float glass = tx.a * step(0.5, cell.y) * mix(0.35, 1.0, 1.0 - smoothstep(0.05, 0.6, lum));
              float on = step(0.45, hh(vec3(cell, seed + 3.0)));
              vec3 warm = mix(vec3(1.0, 0.64, 0.3), vec3(0.82, 0.9, 1.0), step(0.92, hh(vec3(cell.yx, seed + 7.1))));
              totalEmissiveRadiance += warm * mix(0.04, glass * on, nearF) * uNight * 1.4;
              // Dalle de chaque niveau, en léger relief.
              diffuseColor.rgb *= 1.0 - 0.12 * nearF * (1.0 - smoothstep(0.0, 0.03, f.y)) * step(0.5, cell.y);
            }
            // Éclaboussures de terre au pied des murs.
            diffuseColor.rgb *= mix(vec3(0.78, 0.66, 0.55), vec3(1.0), smoothstep(0.05, 0.85, vHPos.y));
          } else if (kind > 2.5 && kind < 3.5) {
            diffuseColor.rgb *= max(vec3(0.0), 1.0 + (textureGrad(uDalle, gR / 6.0, dRx / 6.0, dRy / 6.0).rgb * 2.0 - 1.0) * 1.1);
          } else if (kind > 3.5 && kind < 4.5) {
            diffuseColor.rgb *= max(vec3(0.0), 1.0 + (textureGrad(uTole, gR / 1.8, dRx / 1.8, dRy / 1.8).rgb * 2.0 - 1.0) * 1.1);
          } else if (kind > 5.5) {
            // Portail : la photo en gris (moyenne 0,8) module la peinture ; bas du portail un peu sali.
            diffuseColor.rgb *= pow(textureGrad(uPortail, gR, dRx, dRy).r / 0.8, 1.6) * 1.1;
            diffuseColor.rgb *= mix(0.75, 1.0, smoothstep(0.0, 0.25, gR.y));
          }
        }`,
      );
  };
  return mat;
}

export interface HousesView {
  group: THREE.Group;
  dispose(): void;
}

/**
 * Maisons de rue (immeubles du générateur qui ne sont pas des tours Kenney) et maisons de remplissage
 * (cœur des pâtés). `night` : uniforme partagé des fenêtres allumées.
 */
export interface HouseOptions {
  /** Étages (min, max) imposés ; sinon selon la taille et la hauteur du générateur. */
  floors?: [number, number];
  /** Part des maisons de 3 cases en concession (mur et portail) ; 0 par défaut. */
  compounds?: number;
  /** Cases des portes de clientes : pas de concession devant (la porte serait dans le mur). */
  doors?: { x: number; y: number }[];
}

export function buildHouses(buildings: Building[], fillers: number[], seed: number, tex: BeninTextures, night: { value: number }, opts: HouseOptions = {}): HousesView {
  const rng = mulberry32(seed ^ 0xb3a1);
  const group = new THREE.Group();
  const chunks = new Map<string, Chunk>();
  const chunkAt = (x: number, z: number): Chunk => {
    const k = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let c = chunks.get(k);
    if (!c) chunks.set(k, (c = new Chunk()));
    return c;
  };
  for (const b of buildings) {
    // Cotonou : surtout du R+1 au R+3 ; les « tours » du générateur deviennent des R+3 / R+4.
    const floors = opts.floors ? rng.int(...opts.floors) : b.tall ? rng.int(3, 5) : b.size === 2 ? rng.int(1, 2) : rng.int(1, 3);
    const nearDoor = (opts.doors ?? []).some((d) => Math.hypot(cellCenter(d.x) - b.x, cellCenter(d.y) - b.z) < (b.size * CELL) / 2 + CELL + 0.1);
    const compound = b.size === 3 && !nearDoor && rng.chance(opts.compounds ?? 0);
    house(chunkAt(b.x, b.z), { x: b.x, z: b.z, rot: b.rot, w: b.size * CELL - 0.12, floors: compound ? Math.min(floors, 2) : floors, dressed: true, compound }, rng);
  }
  for (const c of fillers) {
    const x = cellCenter(c % GRID);
    const z = cellCenter(Math.floor(c / GRID));
    house(chunkAt(x, z), { x, z, rot: 0, w: CELL, floors: rng.int(1, 2), dressed: false }, rng);
  }
  const mat = houseMaterial(tex, night);
  const meshes: THREE.Mesh[] = [];
  for (const c of chunks.values()) {
    const mesh = c.mesh(mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    meshes.push(mesh);
  }
  return {
    group,
    dispose() {
      for (const m of meshes) m.geometry.dispose();
      mat.dispose();
    },
  };
}
