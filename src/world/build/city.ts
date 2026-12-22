// La ville autour du marché : chaussées, trottoirs, marquages, immeubles (fenêtres éclairées la nuit),
// petits bâtiments en crépi, lampadaires, arbres, portes des clientes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng';
import type { QualitySettings } from '../../core/quality';
import type { Market } from '../generator';
import { CELL, Cell, DIRS, GRID, cellCenter, idx, inside } from '../grid';
import type { Piece } from '../kit';
import { haloMesh, radialTexture } from './decor';
import { weatherPlaster } from '../pagne-textures';

const VISIBLE = 85;
const CITY_TYPES = ['building-a', 'building-b', 'building-c', 'building-d', 'building-e', 'building-f', 'building-g', 'building-h', 'building-i', 'building-j'];
const TALL_TYPES = ['building-skyscraper-a', 'building-skyscraper-b', 'building-skyscraper-c'];
const TINTS = ['#f2d6a2', '#f4b8a8', '#a9d1ec', '#b8e2d2', '#f6ecd8', '#e8c3df', '#f8dc96', '#d9dde3'];
const DOOR_COLORS = ['#1c7ed6', '#2f9e44', '#c92a2a', '#7048e8', '#e8590c', '#0ca678'];

/** Uniforme partagé : fenêtres allumées selon la nuit. */
export const windowNight = { value: 0 };

/**
 * Fenêtres éclairées : sur la texture Kenney, les vitres sont bleu clair. La nuit, une partie
 * d'entre elles s'allument (lumière chaude, parfois bleutée comme une télé), choisies par un hachage
 * de la position : chaque fenêtre garde son état, la façade a l'air habitée.
 */
export function patchWindows(mat: THREE.Material): void {
  const m = mat as THREE.MeshStandardMaterial;
  if (m.userData.windows) return;
  m.userData.windows = true;
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = windowNight;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vWPos = (modelMatrix * wp).xyz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying vec3 vWPos;\nfloat wHash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #ifdef USE_MAP
        {
          vec3 tx = texture2D(map, vMapUv).rgb;
          if (uNight > 0.01 && tx.b > tx.r + 0.12 && tx.b > 0.45) {
            vec3 cellId = floor(vWPos * vec3(0.9, 0.75, 0.9));
            float h = wHash(cellId);
            if (h > 0.38) {
              vec3 warm = mix(vec3(1.0, 0.72, 0.38), vec3(1.0, 0.86, 0.6), wHash(cellId + 7.0));
              vec3 tv = vec3(0.45, 0.65, 1.0);
              vec3 col = h > 0.9 ? tv : warm;
              // Rideau : la moitié basse un peu plus sombre.
              float curtain = mix(0.65, 1.0, step(0.5, fract(vWPos.y * 0.75)));
              totalEmissiveRadiance += col * uNight * 1.7 * curtain;
            }
          }
        }
        #endif`,
      );
  };
  m.needsUpdate = true;
}

function canvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function grain(ctx: CanvasRenderingContext2D, s: number, amount: number, seed: number): void {
  const r = mulberry32(seed);
  const img = ctx.getImageData(0, 0, s, s);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r.next() - 0.5) * amount;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

/** Asphalte usé : gris sombre granuleux, taches et fissures. */
function asphalt(): THREE.CanvasTexture {
  return canvasTex(512, (ctx, s) => {
    const r = mulberry32(8);
    ctx.fillStyle = '#4a4a50';
    ctx.fillRect(0, 0, s, s);
    for (let k = 0; k < 220; k++) {
      ctx.fillStyle = r.pick(['rgba(30,30,34,0.25)', 'rgba(110,105,100,0.18)', 'rgba(90,70,55,0.15)']);
      ctx.beginPath();
      ctx.ellipse(r.next() * s, r.next() * s, 6 + r.next() * 40, 4 + r.next() * 30, r.next() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(20,20,22,0.5)';
    for (let k = 0; k < 10; k++) {
      ctx.beginPath();
      let x = r.next() * s;
      let y = r.next() * s;
      ctx.moveTo(x, y);
      for (let q = 0; q < 6; q++) ctx.lineTo((x += (r.next() - 0.5) * 50), (y += (r.next() - 0.5) * 50));
      ctx.stroke();
    }
    grain(ctx, s, 30, 3);
  });
}

/** Pavés autobloquants gris et ocre du trottoir. */
function pavers(): THREE.CanvasTexture {
  return canvasTex(256, (ctx, s) => {
    const r = mulberry32(4);
    ctx.fillStyle = '#8f8a83';
    ctx.fillRect(0, 0, s, s);
    const b = s / 8;
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        ctx.fillStyle = r.pick(['#b9b2a7', '#c4bcae', '#ad9f8c', '#bfae94']);
        const off = y % 2 ? b / 2 : 0;
        ctx.fillRect(((x * b + off) % s) + 2, y * b + 2, b - 4, b - 4);
      }
    grain(ctx, s, 22, 5);
  });
}

function paint(g: THREE.BufferGeometry, c: THREE.ColorRepresentation): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const col = new THREE.Color(c);
  const n = geo.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}

/** Quadrilatère au sol (une case), avec UV monde pour que la texture se répète. */
function cellQuad(x: number, y: number, h: number, scale: number, out: { pos: number[]; uv: number[] }): void {
  const x0 = cellCenter(x) - CELL / 2;
  const z0 = cellCenter(y) - CELL / 2;
  const x1 = x0 + CELL;
  const z1 = z0 + CELL;
  const v = [x0, h, z0, x0, h, z1, x1, h, z1, x0, h, z0, x1, h, z1, x1, h, z0];
  out.pos.push(...v);
  for (let i = 0; i < v.length; i += 3) out.uv.push(v[i] / scale, v[i + 2] / scale);
}

function groundMesh(data: { pos: number[]; uv: number[] }, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

export interface CityView {
  group: THREE.Group;
  update(dt: number, koffi: THREE.Vector3, night: number): void;
  dispose(): void;
}

export function buildCity(m: Market, kit: Map<string, Piece>, plaster: THREE.Texture, q: QualitySettings): CityView {
  const rng = mulberry32(m.seed ^ 0xc17);
  const group = new THREE.Group();
  const own: { dispose(): void }[] = [];
  const shadows = q.shadows;

  // ---------- Sol : chaussées, trottoirs, terre sous les immeubles ----------
  const roads = { pos: [] as number[], uv: [] as number[] };
  const walks = { pos: [] as number[], uv: [] as number[] };
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const c = m.cells[idx(x, y)];
      if (c === Cell.Road) cellQuad(x, y, 0.0, 6, roads);
      else if (c === Cell.Sidewalk) cellQuad(x, y, 0.0, 4, walks);
    }
  const asph = asphalt();
  const pav = pavers();
  const roadMat = new THREE.MeshStandardMaterial({ map: asph, roughness: 0.92 });
  const walkMat = new THREE.MeshStandardMaterial({ map: pav, roughness: 0.9 });
  const roadMesh = groundMesh(roads, roadMat);
  const walkMesh = groundMesh(walks, walkMat);
  group.add(roadMesh, walkMesh);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(GRID * CELL + 120, GRID * CELL + 120).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#6f6258' }));
  under.position.y = -0.04;
  group.add(under);
  own.push(asph, pav, roadMat, walkMat, roadMesh.geometry, walkMesh.geometry, under.geometry, under.material as THREE.Material);

  // ---------- Bordures de trottoir (peintes noir et blanc), marquages, passages piétons ----------
  const curbs: THREE.BufferGeometry[] = [];
  const marks: THREE.BufferGeometry[] = [];
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const i = idx(x, y);
      if (m.cells[i] === Cell.Sidewalk) {
        DIRS.forEach(([dx, dy], d) => {
          if (!inside(x + dx, y + dy) || m.cells[idx(x + dx, y + dy)] !== Cell.Road) return;
          const along = d % 2 === 0;
          for (let k = 0; k < 2; k++) {
            const off = -CELL / 4 + (k * CELL) / 2;
            const g = new THREE.BoxGeometry(along ? 0.18 : 1, 0.14, along ? 1 : 0.18);
            g.translate(cellCenter(x) + dx * (CELL / 2 - 0.09) + (along ? 0 : off), 0.07, cellCenter(y) + dy * (CELL / 2 - 0.09) + (along ? off : 0));
            curbs.push(paint(g, (x + y + k) % 2 ? '#f1f3f5' : '#2b2b30'));
          }
        });
      }
      // Ligne discontinue au milieu des chaussées.
      if (m.roadCenter[i]) {
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ]) {
          if (!inside(x + dx, y + dy) || !m.roadCenter[idx(x + dx, y + dy)]) continue;
          if (m.crossings.includes(i) || m.crossings.includes(idx(x + dx, y + dy))) continue;
          const g = new THREE.PlaneGeometry(dx ? 1.1 : 0.14, dx ? 0.14 : 1.1).rotateX(-Math.PI / 2);
          g.translate(cellCenter(x) + dx, 0.02, cellCenter(y) + dy);
          marks.push(paint(g, '#f1f3f5'));
        }
      }
    }
  // Passages piétons devant chaque portail du marché.
  for (const e of m.exits) {
    const [dx, dy] = DIRS[e.inward];
    for (let r = 2; r <= 4; r++) {
      const cx = e.x - dx * r;
      const cy = e.y - dy * r;
      for (let s = -1; s <= 1; s++)
        for (let k = 0; k < 3; k++) {
          const stripeOff = (k - 1) * 0.66;
          const w = dx ? 1.6 : 0.4;
          const h = dx ? 0.4 : 1.6;
          const g = new THREE.PlaneGeometry(dx ? w : 0.42, dx ? 0.42 : h).rotateX(-Math.PI / 2);
          g.translate(cellCenter(cx) + (dx ? 0 : s * CELL + stripeOff), 0.025, cellCenter(cy) + (dx ? s * CELL + stripeOff : 0));
          marks.push(paint(g, '#f8f9fa'));
        }
    }
  }
  const vcMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  own.push(vcMat);
  if (curbs.length) {
    const g = mergeGeometries(curbs)!;
    group.add(new THREE.Mesh(g, vcMat));
    own.push(g);
  }
  if (marks.length) {
    const g = mergeGeometries(marks)!;
    const mm = new THREE.Mesh(g, vcMat);
    mm.receiveShadow = true;
    group.add(mm);
    own.push(g);
  }

  // ---------- Immeubles (Kenney, teintés, fenêtres éclairées), culling par distance ----------
  interface Slot {
    x: number;
    z: number;
    rot: number;
    s: number;
    tint: THREE.Color;
  }
  const byType = new Map<string, Slot[]>();
  for (const b of m.buildings) {
    const type = b.tall && b.size === 3 ? rng.pick(TALL_TYPES) : rng.pick(CITY_TYPES);
    const piece = kit.get(type);
    if (!piece) continue;
    piece.geometry.computeBoundingBox();
    const bb = piece.geometry.boundingBox!;
    const width = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    const s = (b.size * CELL * 0.96) / width;
    if (!byType.has(type)) byType.set(type, []);
    byType.get(type)!.push({ x: b.x, z: b.z, rot: b.rot, s, tint: new THREE.Color(rng.pick(TINTS)) });
  }
  const tmp = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const buildingMeshes: { im: THREE.InstancedMesh; list: Slot[] }[] = [];
  for (const [type, list] of byType) {
    const piece = kit.get(type)!;
    patchWindows(piece.material);
    const im = new THREE.InstancedMesh(piece.geometry, piece.material, list.length);
    im.count = 0;
    im.receiveShadow = shadows;
    im.castShadow = false;
    im.frustumCulled = false;
    group.add(im);
    buildingMeshes.push({ im, list });
  }

  // Petits bâtiments de remplissage en crépi (cœur des pâtés de maisons).
  const fillGeo = new THREE.BoxGeometry(CELL, 1, CELL).translate(0, 0.5, 0);
  const worn = weatherPlaster(plaster, q.level === 'high' ? 1024 : 512);
  const fillMat = new THREE.MeshStandardMaterial({ map: worn, roughness: 0.95 });
  const fill = new THREE.InstancedMesh(fillGeo, fillMat, Math.max(1, m.fillers.length));
  m.fillers.forEach((c, k) => {
    const h = 3 + rng.next() * 5;
    fill.setMatrixAt(k, tmp.compose(pos.set(cellCenter(c % GRID), 0, cellCenter(Math.floor(c / GRID))), quat.identity(), scl.set(1, h, 1)));
    fill.setColorAt(k, new THREE.Color(rng.pick(TINTS)));
  });
  fill.count = m.fillers.length;
  group.add(fill);
  own.push(fillGeo, fillMat, worn);

  // ---------- Portes des clientes ----------
  const doorParts: THREE.BufferGeometry[] = [];
  for (const d of m.doors) {
    const [dx, dy] = DIRS[d.face];
    const rot = Math.atan2(-dx, -dy);
    const cx = cellCenter(d.x) + dx * (CELL / 2 + 0.04);
    const cz = cellCenter(d.y) + dy * (CELL / 2 + 0.04);
    const place = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(rot).translate(cx, 0, cz);
    doorParts.push(paint(place(new THREE.BoxGeometry(1.2, 2.3, 0.08).translate(0, 1.15, 0)), '#3b2f2f'));
    doorParts.push(paint(place(new THREE.BoxGeometry(1.0, 2.1, 0.1).translate(0, 1.05, 0)), rng.pick(DOOR_COLORS)));
    doorParts.push(paint(place(new THREE.BoxGeometry(0.06, 0.06, 0.14).translate(0.35, 1.05, 0)), '#ffd43b'));
    doorParts.push(paint(place(new THREE.BoxGeometry(0.34, 0.24, 0.12).translate(0, 2.5, 0)), '#1c7ed6'));
  }
  if (doorParts.length) {
    const g = mergeGeometries(doorParts)!;
    group.add(new THREE.Mesh(g, vcMat));
    own.push(g);
  }

  // ---------- Lampadaires, halos et taches de lumière ; arbres ----------
  const lampPts: THREE.Vector3[] = [];
  const lampMats: THREE.Matrix4[] = [];
  const treeMats: THREE.Matrix4[] = [];
  for (let y = 1; y < GRID - 1; y += 1)
    for (let x = 1; x < GRID - 1; x += 1) {
      const i = idx(x, y);
      if (m.cells[i] !== Cell.Sidewalk) continue;
      let roadDir = -1;
      DIRS.forEach(([dx, dy], d) => {
        if (m.cells[idx(x + dx, y + dy)] === Cell.Road) roadDir = d;
      });
      if (roadDir < 0) continue;
      const [dx, dy] = DIRS[roadDir];
      if ((x * 7 + y * 13) % 11 === 0) {
        const px = cellCenter(x) + dx * 0.7;
        const pz = cellCenter(y) + dy * 0.7;
        lampMats.push(new THREE.Matrix4().compose(new THREE.Vector3(px, 0, pz), new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(dx, dy)), new THREE.Vector3(1, 1, 1)));
        lampPts.push(new THREE.Vector3(px + dx * 1.1, 5.4, pz + dy * 1.1));
      } else if ((x * 5 + y * 3) % 17 === 0) {
        treeMats.push(new THREE.Matrix4().compose(new THREE.Vector3(cellCenter(x) - dx * 0.4, 0, cellCenter(y) - dy * 0.4), new THREE.Quaternion().setFromAxisAngle(up, x * 1.7), new THREE.Vector3(6.5, 6.5, 6.5)));
      }
    }
  const lampGeo = mergeGeometries([
    paint(new THREE.CylinderGeometry(0.07, 0.1, 5.6, 6).translate(0, 2.8, 0), '#5f6368'),
    paint(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 5).rotateX(Math.PI / 2).translate(0, 5.55, 0.6), '#5f6368'),
    paint(new THREE.BoxGeometry(0.35, 0.12, 0.5).translate(0, 5.5, 1.15), '#3a3d42'),
    paint(new THREE.BoxGeometry(0.28, 0.03, 0.4).translate(0, 5.43, 1.15), '#fff3c4'),
  ])!;
  const lamps = new THREE.InstancedMesh(lampGeo, vcMat, Math.max(1, lampMats.length));
  lampMats.forEach((mm, k) => lamps.setMatrixAt(k, mm));
  lamps.count = lampMats.length;
  lamps.castShadow = shadows;
  group.add(lamps);
  own.push(lampGeo);
  const radial = radialTexture();
  own.push(radial);
  const halo = haloMesh(radial, lampPts, 2.2, '#ffe2a8');
  group.add(halo.mesh);
  own.push(halo.mesh.geometry, halo.mat);
  const poolGeo = new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: radial, color: '#ffcf8a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, lampPts.length));
  lampPts.forEach((p, k) => pools.setMatrixAt(k, tmp.makeTranslation(p.x, 0.04, p.z)));
  pools.count = lampPts.length;
  pools.renderOrder = 2;
  group.add(pools);
  own.push(poolGeo, poolMat);
  const tree = kit.get('tree-large');
  if (tree && treeMats.length) {
    const im = new THREE.InstancedMesh(tree.geometry, tree.material, treeMats.length);
    treeMats.forEach((mm, k) => im.setMatrixAt(k, mm));
    im.castShadow = shadows;
    group.add(im);
  }

  let cullTimer = 0;
  const cull = (k: THREE.Vector3): void => {
    for (const { im, list } of buildingMeshes) {
      let n = 0;
      for (const b of list) {
        if (Math.hypot(b.x - k.x, b.z - k.z) > VISIBLE) continue;
        im.setMatrixAt(n, tmp.compose(pos.set(b.x, 0, b.z), quat.setFromAxisAngle(up, b.rot), scl.setScalar(b.s)));
        im.setColorAt(n, b.tint);
        n++;
      }
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  };

  return {
    group,
    update(dt, k, night) {
      cullTimer -= dt;
      if (cullTimer <= 0) {
        cullTimer = 0.5;
        cull(k);
      }
      const lit = Math.min(1, Math.max(0, (night - 0.1) / 0.5));
      halo.mat.uniforms.intensity.value = lit * 0.85;
      poolMat.opacity = lit * 0.5;
      windowNight.value = lit;
    },
    dispose() {
      for (const d of own) d.dispose();
      for (const { im } of buildingMeshes) im.dispose();
      fill.dispose();
      lamps.dispose();
      pools.dispose();
    },
  };
}
