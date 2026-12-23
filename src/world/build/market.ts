// Assemblage 3D du marché à partir de la grille et du kit. Lit l'état, ne le modifie pas.
import * as THREE from 'three';
import { addGroundDetail, type BeninTextures } from './benin';
import { buildHouses } from './houses';
import { windowNight } from './city';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng';
import type { QualitySettings } from '../../core/quality';
import { ZONES, type ZoneId } from '../catalog';
import { CELL, Cell, DIRS, GRID, MARKET, MHALF, MO, cellCenter, idx, toCell } from '../grid';
import type { Market } from '../generator';
import { mintDisplayGeometry, type MintKit } from './mint';
import { clutterGeometries, goodsGeometry, richGoodsGeometry, stallFrameGeometry, stallRoofGeometry, type Piece } from '../kit';
import { makeGroundTexture, makeSignAtlas, makeTarpTexture, makeWoodTexture, rustify, SIGN_TEXTS } from '../pagne-textures';

export interface MarketTextures {
  steel: THREE.Texture;
  steelNormal: THREE.Texture;
}

export interface MarketView {
  group: THREE.Group;
  /** Efface les bâches entre la caméra et Koffi. */
  update(dt: number, cam: THREE.Vector3, target: THREE.Vector3): void;
  dispose(): void;
}

const FACADE_TYPES = ['building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-f', 'building-g', 'building-h'];
const FACADE_TINTS = ['#e9c07a', '#f2a7a0', '#9ccbe8', '#a8dcc8', '#f3e1c0', '#e4b7d6', '#f6d38b'];
const TARP_COLORS = ['#1c7ed6', '#f76707', '#1971c2', '#e03131', '#0ca678', '#fab005'];

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function compose(x: number, y: number, z: number, rotY: number, s = 1): THREE.Matrix4 {
  tmpQ.setFromAxisAngle(UP, rotY);
  tmpS.set(s, s, s);
  tmpP.set(x, y, z);
  return tmpM.compose(tmpP, tmpQ, tmpS);
}

const tmpE = new THREE.Euler();
/** Comme compose, avec échelle par axe et inclinaisons (étals de travers, toits affaissés). */
function composeVar(x: number, y: number, z: number, rotY: number, sx: number, sy: number, sz: number, tiltX = 0, tiltZ = 0): THREE.Matrix4 {
  tmpQ.setFromEuler(tmpE.set(tiltX, rotY, tiltZ, 'YXZ'));
  return tmpM.compose(tmpP.set(x, y, z), tmpQ, tmpS.set(sx, sy, sz));
}

/** Rotation Y pour que la face +z regarde la direction DIRS[d]. */
const faceRot = (d: number): number => Math.atan2(DIRS[d][0], DIRS[d][1]);

/** Matériau dont l'opacité vient d'un attribut par instance (aFade). */
function fadeMaterial(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ ...params, transparent: true });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFade;\nvarying float vFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a *= vFade;');
  };
  return mat;
}

/**
 * Variation par étal : chaque instance décale ses UV (bois, bâche, tôle) pour que
 * deux étals voisins n'aient pas la même usure. Géométrie clonée (attribut par instance).
 */
function jitterUv(mesh: THREE.InstancedMesh, rng: { next(): number }): void {
  mesh.geometry = mesh.geometry.clone();
  const n = mesh.count;
  const arr = new Float32Array(n * 2);
  for (let i = 0; i < arr.length; i++) arr[i] = rng.next();
  mesh.geometry.setAttribute('iUv', new THREE.InstancedBufferAttribute(arr, 2));
  const mat = mesh.material as THREE.MeshStandardMaterial;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 iUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv += iUv;\n#endif');
  };
  mat.customProgramCacheKey = () => 'jitterUv';
}

export function buildMarket(m: Market, kit: Map<string, Piece>, tex: MarketTextures, q: QualitySettings, mint?: MintKit, benin?: BeninTextures): MarketView {
  const rng = mulberry32(m.seed ^ 0xbeef);
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(o: T): T => {
    disposables.push(o);
    return o;
  };
  const shadows = q.shadows;

  // ---------- Sol ----------
  const groundTex = own(makeGroundTexture(m, q.groundSize));
  const ground = new THREE.Mesh(
    own(new THREE.PlaneGeometry(MARKET * CELL, MARKET * CELL).rotateX(-Math.PI / 2)),
    own(new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95 })),
  );
  ground.receiveShadow = shadows;
  // Sable piétiné photographié (Poly Haven, CC0) par-dessus le plan des allées.
  if (benin) addGroundDetail(ground.material as THREE.Material, benin.sable, 2.1, 1.1);
  group.add(ground);

  // ---------- Étals ----------
  const wood = own(makeWoodTexture());
  const tarpTex = own(makeTarpTexture());
  const stalls = m.stalls;
  const frame = new THREE.InstancedMesh(
    own(stallFrameGeometry()),
    own(new THREE.MeshStandardMaterial({ map: wood, roughness: 0.9, vertexColors: true })),
    stalls.length,
  );
  const roofGeo = own(stallRoofGeometry());
  const tarpIdx: number[] = [];
  const steelIdx: number[] = [];
  const rot: number[] = [];
  // Chaque étal a sa taille, sa hauteur et son petit défaut d'aplomb.
  const vary = stalls.map(() => ({ sx: 0.9 + rng.next() * 0.16, sy: 0.9 + rng.next() * 0.2, sz: 0.94 + rng.next() * 0.1, tz: (rng.next() - 0.5) * 0.05, roofX: (rng.next() - 0.5) * 0.1, roofZ: (rng.next() - 0.5) * 0.08 }));
  const stallM = (k: number, roof = false): THREE.Matrix4 => {
    const s = stalls[k];
    const v = vary[k];
    return composeVar(cellCenter(s.x), 0, cellCenter(s.y), rot[k], v.sx, v.sy, v.sz, roof ? v.roofX : 0, v.tz + (roof ? v.roofZ : 0));
  };
  // Un étal sur dix s'abrite sous un parasol plutôt qu'un toit.
  const parasolIdx: number[] = [];
  stalls.forEach((s, k) => {
    const r = s.face >= 0 ? faceRot(s.face) : rng.int(0, 3) * (Math.PI / 2);
    rot.push(r);
    frame.setMatrixAt(k, stallM(k));
    frame.setColorAt(k, new THREE.Color().setHSL(0.08, 0.2, 0.75 + rng.next() * 0.25));
    if (s.face >= 0 && rng.chance(0.1)) parasolIdx.push(k);
    else (s.face >= 0 && rng.chance(0.78) ? tarpIdx : steelIdx).push(k);
  });
  jitterUv(frame, rng);
  own(frame.geometry);
  frame.castShadow = shadows;
  frame.receiveShadow = shadows;
  group.add(frame);

  const tarps = new THREE.InstancedMesh(roofGeo, own(new THREE.MeshStandardMaterial({ map: tarpTex, roughness: 0.85, side: THREE.DoubleSide, vertexColors: true, alphaTest: 0.5 })), tarpIdx.length);
  tarpIdx.forEach((k, j) => {
    const s = stalls[k];
    tarps.setMatrixAt(j, stallM(k, true));
    const zc = new THREE.Color(ZONES.find((z) => z.id === s.zone)!.color);
    const c = rng.chance(0.75) ? zc : new THREE.Color(rng.pick(TARP_COLORS));
    tarps.setColorAt(j, c.offsetHSL(0, 0, (rng.next() - 0.5) * 0.08));
  });
  jitterUv(tarps, rng);
  own(tarps.geometry);
  tarps.castShadow = shadows;
  group.add(tarps);

  const steelMat = own(
    new THREE.MeshStandardMaterial({ map: own(rustify(tex.steel, q.textureSize)), normalMap: q.level !== 'low' ? tex.steelNormal : null, roughness: 0.72, metalness: 0.3, side: THREE.DoubleSide, vertexColors: true }),
  );
  const steel = new THREE.InstancedMesh(roofGeo, steelMat, steelIdx.length);
  steelIdx.forEach((k, j) => {
    steel.setMatrixAt(j, stallM(k, true));
    steel.setColorAt(j, new THREE.Color().setHSL(0.07, 0.35, 0.55 + rng.next() * 0.3));
  });
  jitterUv(steel, rng);
  own(steel.geometry);
  steel.castShadow = shadows;
  group.add(steel);

  // Marchandises par zone : version détaillée (2 variantes) près de Koffi, version simple au-delà.
  // Les listes d'instances sont refaites quand Koffi change de case.
  const goodsMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  const kinds: (ZoneId | 'reserve')[] = [...ZONES.map((z) => z.id), 'reserve'];
  const goodsLod: { list: number[]; far: THREE.InstancedMesh; near: THREE.InstancedMesh[]; mint: (THREE.InstancedMesh | null)[] }[] = [];
  for (const kind of kinds) {
    const list = stalls.map((s, k) => [s, k] as const).filter(([s]) => (kind === 'reserve' ? s.face < 0 : s.face >= 0 && s.zone === kind)).map(([, k]) => k);
    if (!list.length) continue;
    const far = new THREE.InstancedMesh(own(goodsGeometry(kind, 1)), goodsMat, list.length);
    list.forEach((k, j) => far.setMatrixAt(j, stallM(k)));
    far.castShadow = shadows;
    group.add(far);
    const near = kind === 'reserve' ? [] : [0, 1].map((v) => {
      const im = new THREE.InstancedMesh(own(richGoodsGeometry(kind, v)), goodsMat, list.length);
      im.count = 0;
      im.castShadow = shadows;
      im.frustumCulled = false;
      group.add(im);
      return im;
    });
    // Présentoirs Mint (fruits, légumes, ustensiles), mêmes instances que la variante détaillée.
    const mintIm = kind === 'reserve' || !mint ? [] : [0, 1].map((v) => {
      const geo = mintDisplayGeometry(mint, kind, v);
      if (!geo) return null;
      const im = new THREE.InstancedMesh(own(geo), mint.material, list.length);
      im.count = 0;
      im.castShadow = shadows;
      im.frustumCulled = false;
      group.add(im);
      return im;
    });
    goodsLod.push({ list, far, near, mint: mintIm });
  }
  const NEAR_GOODS = q.rich ? 16 : 10;
  let goodsCell = -1;
  const updateGoods = (x: number, z: number): void => {
    const c = Math.floor(x / CELL) + Math.floor(z / CELL) * 1000;
    if (c === goodsCell) return;
    goodsCell = c;
    for (const g of goodsLod) {
      if (!g.near.length) continue;
      let nf = 0;
      const nn = [0, 0];
      for (const k of g.list) {
        const s = stalls[k];
        const d = Math.hypot(cellCenter(s.x) - x, cellCenter(s.y) - z);
        if (d < NEAR_GOODS) {
          const v = k % 2;
          g.mint[v]?.setMatrixAt(nn[v], stallM(k));
          g.near[v].setMatrixAt(nn[v]++, stallM(k));
        } else g.far.setMatrixAt(nf++, stallM(k));
      }
      g.far.count = nf;
      g.far.instanceMatrix.needsUpdate = true;
      g.near.forEach((im, v) => {
        im.count = nn[v];
        im.instanceMatrix.needsUpdate = true;
        const mi = g.mint[v];
        if (mi) {
          mi.count = nn[v];
          mi.instanceMatrix.needsUpdate = true;
        }
      });
    }
  };

  // ---------- Parasols ----------
  const parasolPiece = kit.get('parasol-a') ?? kit.get('parasol-b');
  if (parasolPiece && parasolIdx.length) {
    parasolPiece.geometry.computeBoundingBox();
    const bb = parasolPiece.geometry.boundingBox!;
    const ps = 2.5 / Math.max(0.01, bb.max.x - bb.min.x);
    const hs = 2.6 / Math.max(0.01, bb.max.y - bb.min.y);
    const im = new THREE.InstancedMesh(parasolPiece.geometry, parasolPiece.material, parasolIdx.length);
    parasolIdx.forEach((k, j) => {
      const s = stalls[k];
      im.setMatrixAt(j, composeVar(cellCenter(s.x), 0, cellCenter(s.y), rot[k] + rng.next(), ps, hs, ps, (rng.next() - 0.5) * 0.12, (rng.next() - 0.5) * 0.12));
      im.setColorAt(j, new THREE.Color(rng.pick(TARP_COLORS)));
    });
    im.castShadow = shadows;
    group.add(im);
  }

  // ---------- Cartons, bassines, sacs, bidons (sous les tables, sur les réserves, au pied des murs) ----------
  {
    const geos = clutterGeometries();
    const palette: Record<keyof typeof geos, string[]> = {
      carton: ['#b08355', '#9c7148', '#c49a6c'],
      bassine: ['#1c7ed6', '#e03131', '#2f9e44', '#f08c00', '#adb5bd', '#7048e8'],
      sac: ['#e9dcc0', '#f1f3f5', '#d8c3a5', '#5c940d'],
      bidon: ['#fcc419', '#1971c2', '#e8590c', '#2b8a3e'],
    };
    const spots: Record<keyof typeof geos, { x: number; z: number; r: number; y: number; s: number }[]> = { carton: [], bassine: [], sac: [], bidon: [] };
    const kinds = Object.keys(geos) as (keyof typeof geos)[];
    stalls.forEach((s, k) => {
      const cx = cellCenter(s.x);
      const cz = cellCenter(s.y);
      const c = Math.cos(rot[k]);
      const sn = Math.sin(rot[k]);
      const local = (lx: number, lz: number): [number, number] => [cx + lx * c + lz * sn, cz - lx * sn + lz * c];
      const n = s.face < 0 ? 3 : rng.int(0, 2);
      for (let q = 0; q < n; q++) {
        const kind = s.face < 0 ? rng.pick(['carton', 'carton', 'sac'] as const) : rng.pick(kinds);
        const [x, z] = s.face < 0 ? local((rng.next() - 0.5) * 1.4, (rng.next() - 0.5) * 1.2) : local((rng.next() - 0.5) * 1.4, 0.1 + rng.next() * 0.5);
        spots[kind].push({ x, z, r: rng.next() * 6, y: 0, s: 0.85 + rng.next() * 0.3 });
        // Cartons empilés sur les réserves.
        if (kind === 'carton' && s.face < 0 && rng.chance(0.5)) spots.carton.push({ x, z, r: rng.next() * 6, y: 0.38, s: 0.8 + rng.next() * 0.2 });
      }
    });
    for (const kind of kinds) {
      const list = spots[kind];
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(own(geos[kind]), own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'bassine' || kind === 'bidon' ? 0.45 : 0.9, side: kind === 'bassine' ? THREE.DoubleSide : THREE.FrontSide })), list.length);
      list.forEach((p, j) => {
        im.setMatrixAt(j, compose(p.x, p.y, p.z, p.r, p.s));
        im.setColorAt(j, new THREE.Color(rng.pick(palette[kind])));
      });
      im.castShadow = shadows && kind !== 'bassine';
      im.receiveShadow = shadows;
      group.add(im);
    }
  }

  // ---------- Bâches au-dessus des allées (s'effacent devant la caméra) ----------
  const overheadGeo = own(new THREE.PlaneGeometry(CELL * 1.04, CELL * 1.04, 2, 2).rotateX(-Math.PI / 2));
  {
    const p = overheadGeo.getAttribute('position');
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.1 && Math.abs(p.getZ(i)) < 0.1) p.setY(i, -0.18);
    overheadGeo.computeVertexNormals();
  }
  const fade = new Float32Array(m.overhead.length).fill(1);
  const fadeTarget = new Float32Array(m.overhead.length).fill(1);
  overheadGeo.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1));
  const overhead = new THREE.InstancedMesh(overheadGeo, own(fadeMaterial({ map: tarpTex, roughness: 0.9, side: THREE.DoubleSide })), m.overhead.length);
  const overheadAt = new Int32Array(GRID * GRID).fill(-1);
  const patchColor = new Map<number, THREE.Color>();
  m.overhead.forEach((c, j) => {
    const x = c % GRID;
    const y = (c / GRID) | 0;
    overheadAt[c] = j;
    overhead.setMatrixAt(j, compose(cellCenter(x), 3 + rng.next() * 0.15, cellCenter(y), 0));
    const key = Math.floor(y / 4) * 10 + Math.floor(x / 4);
    if (!patchColor.has(key)) patchColor.set(key, new THREE.Color(rng.pick(TARP_COLORS)));
    overhead.setColorAt(j, patchColor.get(key)!);
  });
  overhead.castShadow = shadows;
  overhead.renderOrder = 2;
  group.add(overhead);

  // ---------- Façades autour du marché ----------
  const placements: { x: number; z: number; rot: number }[] = [];
  const exitCells = new Set(m.exits.flatMap((e) => e.cells));
  const A = MO;
  const B = MO + MARKET - 1;
  for (let t = MO; t < MO + MARKET; t += 2) {
    const blocked = (a: number, b: number): boolean => exitCells.has(a) || exitCells.has(b);
    const along = cellCenter(t) + CELL / 2;
    if (!blocked(idx(t, A), idx(t + 1, A))) placements.push({ x: along, z: -MHALF, rot: 0 });
    if (!blocked(idx(t, B), idx(t + 1, B))) placements.push({ x: along, z: MHALF, rot: Math.PI });
    if (!blocked(idx(A, t), idx(A, t + 1))) placements.push({ x: -MHALF, z: along, rot: Math.PI / 2 });
    if (!blocked(idx(B, t), idx(B, t + 1))) placements.push({ x: MHALF, z: along, rot: -Math.PI / 2 });
  }
  const signsGeo: THREE.BufferGeometry[] = [];
  // Enseigne peinte sur une façade sur trois, au-dessus du rez-de-chaussée, côté marché.
  const addSign = (p: { x: number; z: number; rot: number }): void => {
    if (!rng.chance(0.4)) return;
    const nx = Math.sin(p.rot);
    const nz = Math.cos(p.rot);
    const k = rng.int(0, SIGN_TEXTS.length - 1);
    const g = new THREE.PlaneGeometry(3.2, 0.8);
    const uv = g.getAttribute('uv');
    const u0 = (k % 2) * 0.5;
    const v0 = 1 - (Math.floor(k / 2) + 1) * 0.25;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.25);
    g.rotateY(p.rot);
    g.translate(p.x + nx * (2 * CELL + 0.06), 2.6 + rng.next() * 0.5, p.z + nz * (2 * CELL + 0.06));
    signsGeo.push(g);
  };
  if (benin) {
    // Côté nord : le grand bâtiment du marché Dantokpa (photo de jbdodane, CC BY 2.0) ;
    // les trois autres côtés : maisons de Cotonou tournées vers les étals (houses.ts).
    const north = placements.filter((p) => p.rot === 0);
    const rest = placements.filter((p) => p.rot !== 0);
    group.add(dantokpaBuilding(north, benin, own));
    const border = buildHouses(
      rest.map((p) => ({ x: p.x + Math.sin(p.rot) * CELL, z: p.z + Math.cos(p.rot) * CELL, rot: p.rot, size: 2, tall: false })),
      [],
      m.seed ^ 0x3d,
      benin,
      windowNight,
      { floors: [2, 3] },
    );
    group.add(border.group);
    own(border);
    rest.forEach(addSign);
  } else {
    const byType = new Map<string, { x: number; z: number; rot: number; s: number }[]>();
    for (const p of placements) {
      const type = rng.pick(FACADE_TYPES);
      if (!byType.has(type)) byType.set(type, []);
      byType.get(type)!.push({ ...p, s: 4.3 + rng.next() * 0.3 });
    }
    for (const [type, list] of byType) {
      const piece = kit.get(type);
      if (!piece) continue;
      const im = new THREE.InstancedMesh(piece.geometry, piece.material, list.length);
      list.forEach((p, j) => {
        // Recul : la façade avant tombe au bord intérieur de la rangée de murs.
        const back = -2 * CELL + 0.47 * p.s;
        im.setMatrixAt(j, compose(p.x - Math.sin(p.rot) * back, 0, p.z - Math.cos(p.rot) * back, p.rot, p.s));
        im.setColorAt(j, new THREE.Color(rng.pick(FACADE_TINTS)));
        addSign(p);
      });
      im.castShadow = false;
      im.receiveShadow = shadows;
      group.add(im);
    }
  }
  if (signsGeo.length) {
    const atlas = own(makeSignAtlas());
    const signs = new THREE.Mesh(own(mergeGeometries(signsGeo)!), own(new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.8 })));
    group.add(signs);
  }

  // Immeubles lointains en silhouettes simples.
  const far = ['building-skyscraper-a', 'building-skyscraper-b', 'building-skyscraper-c', 'building-skyscraper-d', 'building-skyscraper-e'];
  for (const type of far) {
    const piece = kit.get(type);
    if (!piece) continue;
    const n = 7;
    const im = new THREE.InstancedMesh(piece.geometry, piece.material, n);
    for (let j = 0; j < n; j++) {
      const a = rng.next() * Math.PI * 2;
      const d = 125 + rng.next() * 50;
      im.setMatrixAt(j, compose(Math.cos(a) * d, 0, Math.sin(a) * d, rng.next() * 6, 5 + rng.next() * 3));
      im.setColorAt(j, new THREE.Color('#b8b4c8'));
    }
    group.add(im);
  }

  // ---------- Poteaux électriques et câbles le long des artères ----------
  const poleGeo = own(
    (() => {
      const pole = new THREE.CylinderGeometry(0.09, 0.12, 6.5, 6).translate(0, 3.25, 0);
      const bar = new THREE.BoxGeometry(1.3, 0.08, 0.08).translate(0, 6.1, 0);
      return mergeSimple([pole, bar]);
    })(),
  );
  const poles: THREE.Vector3[] = [];
  for (const a of m.arteries) {
    for (let t = MO + 3; t < MO + MARKET - 2; t += 5) {
      // Sur le bord de l'artère, côté étals.
      const along = cellCenter(t);
      const edge = cellCenter(a.at) - CELL / 2 - 0.15;
      const ci = a.axis === 'x' ? idx(a.at - 1, t) : idx(t, a.at - 1);
      if (m.cells[ci] !== Cell.Stall) continue;
      poles.push(a.axis === 'x' ? new THREE.Vector3(edge, 0, along) : new THREE.Vector3(along, 0, edge));
    }
  }
  if (poles.length) {
    const im = new THREE.InstancedMesh(poleGeo, own(new THREE.MeshLambertMaterial({ color: '#6b6158' })), poles.length);
    poles.forEach((p, j) => im.setMatrixAt(j, compose(p.x, 0, p.z, 0)));
    group.add(im);
  }
  // Câbles qui pendent : entre poteaux voisins et en travers du marché, d'une façade à l'autre.
  const wirePts: number[] = [];
  const sag = (a: THREE.Vector3, b: THREE.Vector3, drop: number): void => {
    const N = 10;
    for (let i = 0; i < N; i++) {
      for (const t of [i / N, (i + 1) / N]) {
        wirePts.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - Math.sin(Math.PI * t) * drop, a.z + (b.z - a.z) * t);
      }
    }
  };
  for (let i = 0; i + 1 < poles.length; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    if (a.distanceTo(b) > 12) continue;
    for (const off of [-0.5, 0, 0.5]) {
      const dx = Math.abs(a.x - b.x) < 0.01 ? off : 0;
      const dz = dx === 0 ? off : 0;
      sag(new THREE.Vector3(a.x + dx, 6.1, a.z + dz), new THREE.Vector3(b.x + dx, 6.1, b.z + dz), 0.5);
    }
  }
  for (let k = 0; k < 22; k++) {
    const t1 = -MHALF + 6 + rng.next() * (MHALF * 2 - 12);
    const t2 = t1 + (rng.next() - 0.5) * 30;
    const h1 = 4.5 + rng.next() * 1.2;
    const h2 = 4.5 + rng.next() * 1.2;
    if (k % 2) sag(new THREE.Vector3(-MHALF + 2 * CELL, h1, t1), new THREE.Vector3(MHALF - 2 * CELL, h2, t2), 1.6);
    else sag(new THREE.Vector3(t1, h1, -MHALF + 2 * CELL), new THREE.Vector3(t2, h2, MHALF - 2 * CELL), 1.6);
  }
  const wires = new THREE.LineSegments(
    own(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3))),
    own(new THREE.LineBasicMaterial({ color: '#1f1b1a' })),
  );
  group.add(wires);

  // ---------- Effacement des bâches entre caméra et Koffi ----------
  const fadeAttr = overheadGeo.getAttribute('aFade') as THREE.InstancedBufferAttribute;
  const update = (dt: number, cam: THREE.Vector3, target: THREE.Vector3): void => {
    updateGoods(target.x, target.z);
    fadeTarget.fill(1);
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = target.x + (cam.x - target.x) * t;
      const z = target.z + (cam.z - target.z) * t;
      for (const [ox, oz] of [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) {
        const cx = toCell(x + ox);
        const cz = toCell(z + oz);
        if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) continue;
        const j = overheadAt[idx(cx, cz)];
        if (j >= 0) fadeTarget[j] = 0.18;
      }
    }
    let changed = false;
    const k = Math.min(1, dt * 8);
    for (let j = 0; j < fade.length; j++) {
      const d = fadeTarget[j] - fade[j];
      if (Math.abs(d) > 0.002) {
        fade[j] += d * k;
        changed = true;
      }
    }
    if (changed) fadeAttr.needsUpdate = true;
  };

  return {
    group,
    update,
    dispose() {
      for (const d of disposables) d.dispose();
      group.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
    },
  };
}

function mergeSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
}

/**
 * Le grand bâtiment du marché (côté nord) : 4 m de profondeur sur la rangée de murs, 7,8 m de haut ;
 * la photo court le long de la façade (répétée en miroir), dalle et pignons en béton.
 */
function dantokpaBuilding(segs: { x: number; z: number; rot: number }[], benin: BeninTextures, own: <T extends { dispose(): void }>(o: T) => T): THREE.Group {
  const g = new THREE.Group();
  if (!segs.length) return g;
  const H = 7.8;
  const SPAN = 28; // largeur couverte par la photo (m), d'après ses proportions
  const pos: number[] = [];
  const uv: number[] = [];
  const nrm: number[] = [];
  const plain: THREE.BufferGeometry[] = [];
  const has = new Set(segs.map((p) => Math.round(p.x)));
  const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], u0: number, u1: number): void => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    for (let i = 0; i < 6; i++) nrm.push(...n);
  };
  for (const p of segs) {
    const x0 = p.x - CELL;
    const x1 = p.x + CELL;
    const zf = p.z + 2 * CELL; // façade côté marché
    const zb = p.z; // dos, côté ville
    quad([x0, 0, zf], [x1, 0, zf], [x1, H, zf], [x0, H, zf], [0, 0, 1], x0 / SPAN, x1 / SPAN);
    quad([x1, 0, zb], [x0, 0, zb], [x0, H, zb], [x1, H, zb], [0, 0, -1], -x1 / SPAN, -x0 / SPAN);
    plain.push(new THREE.PlaneGeometry(2 * CELL, 2 * CELL).rotateX(-Math.PI / 2).translate(p.x, H, p.z + CELL));
    // Pignon en béton là où le bâtiment s'arrête (sortie du marché).
    for (const s of [-1, 1])
      if (!has.has(Math.round(p.x + s * 2 * CELL)))
        plain.push(new THREE.PlaneGeometry(2 * CELL, H).rotateY((s * Math.PI) / 2).translate(p.x + s * CELL, H / 2, p.z + CELL));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const front = new THREE.Mesh(own(geo), own(new THREE.MeshStandardMaterial({ map: benin.dantokpa, roughness: 0.95 })));
  front.receiveShadow = true;
  g.add(front);
  const slabGeo = own(mergeGeometries(plain)!);
  for (const p of plain) p.dispose();
  g.add(new THREE.Mesh(slabGeo, own(new THREE.MeshStandardMaterial({ color: '#9b958b', roughness: 0.95, side: THREE.DoubleSide }))));
  return g;
}
