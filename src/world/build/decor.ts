// Décor de soirée et de Noël : ampoules nues (halo + tache au sol, en sprites additifs), guirlandes
// qui clignotent, sapins en plastique, grands panneaux de zone. Aucune vraie lumière ici.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng';
import { ZONES } from '../catalog';
import type { Market } from '../generator';
import { Cell, DIRS, GRID, cellCenter, idx, isWalkableCell } from '../grid';
import { iconImage } from '../../ui/icons';

export interface DecorView {
  group: THREE.Group;
  /** night : 0 jour → 1 nuit. blink : les guirlandes clignotent (à partir de 20h). */
  update(dt: number, night: number, blink: boolean): void;
  dispose(): void;
}

/** Dégradé radial blanc → transparent, pour les halos et les taches de lumière. */
export function radialTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function colored(g: THREE.BufferGeometry, c: THREE.ColorRepresentation): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const col = new THREE.Color(c);
  const n = geo.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  return geo;
}

/** Sapin de Noël en plastique : trois étages, tronc, boules et étoile. */
function treeGeometry(): THREE.BufferGeometry {
  const parts = [colored(new THREE.CylinderGeometry(0.05, 0.06, 0.25, 6).translate(0, 0.12, 0), '#5c3d1e')];
  const layers: [number, number, number][] = [
    [0.42, 0.5, 0.45],
    [0.33, 0.45, 0.78],
    [0.22, 0.4, 1.06],
  ];
  for (const [r, h, y] of layers) parts.push(colored(new THREE.ConeGeometry(r, h, 9).translate(0, y, 0), '#2b8a3e'));
  const balls = ['#e03131', '#fcc419', '#1c7ed6', '#f8f9fa', '#e64980'];
  for (let k = 0; k < 9; k++) {
    const a = k * 2.3;
    const y = 0.32 + (k % 3) * 0.3;
    const r = 0.36 - (k % 3) * 0.09;
    parts.push(colored(new THREE.SphereGeometry(0.035, 6, 4).translate(Math.cos(a) * r, y, Math.sin(a) * r), balls[k % balls.length]));
  }
  parts.push(colored(new THREE.OctahedronGeometry(0.07).translate(0, 1.3, 0), '#ffd43b'));
  return mergeGeometries(parts)!;
}

/** Billboards additifs instanciés (halos d'ampoules). */
export function haloMesh(tex: THREE.Texture, points: THREE.Vector3[], size: number, color: string): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  const arr = new Float32Array(points.length * 3);
  points.forEach((p, i) => p.toArray(arr, i * 3));
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(arr, 3));
  geo.instanceCount = points.length;
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, color: { value: new THREE.Color(color) }, intensity: { value: 0 }, size: { value: size } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 iPos; uniform float size; varying vec2 vUv;
      void main(){ vec4 mv = modelViewMatrix * vec4(iPos, 1.0); mv.xy += position.xy * size; vUv = uv; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 color; uniform float intensity; varying vec2 vUv;
      void main(){ float a = texture2D(map, vUv).r; gl_FragColor = vec4(color * a * intensity, 1.0); }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, mat };
}

export async function buildDecor(m: Market): Promise<DecorView> {
  const rng = mulberry32(m.seed ^ 0xdec0);
  const group = new THREE.Group();
  const own: { dispose(): void }[] = [];
  const radial = radialTexture();
  own.push(radial);
  const up = new THREE.Vector3(0, 1, 0);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();

  // ---------- Ampoules nues au-dessus des étals ----------
  const bulbs: THREE.Vector3[] = [];
  const pools: THREE.Vector3[] = [];
  const garland: number[] = [];
  const garlandColor: number[] = [];
  const garlandPhase: number[] = [];
  const GCOL = ['#ff4d4d', '#51cf66', '#ffd43b', '#4dabf7', '#f783ac'].map((c) => new THREE.Color(c));
  const trees: THREE.Matrix4[] = [];
  for (const s of m.stalls) {
    if (s.face < 0) continue;
    const [dx, dy] = DIRS[s.face];
    const cx = cellCenter(s.x);
    const cz = cellCenter(s.y);
    if (rng.chance(0.55)) {
      bulbs.push(new THREE.Vector3(cx + dx * 0.75, 2.1, cz + dy * 0.75));
      pools.push(new THREE.Vector3(cx + dx * 1.6, 0.035, cz + dy * 1.6));
    }
    // Guirlande le long de la poutre avant.
    if (rng.chance(0.3)) {
      for (let k = 0; k < 9; k++) {
        const t = k / 8 - 0.5;
        const sag = Math.cos(t * Math.PI) * 0.12;
        garland.push(cx + dx * 0.95 + dy * t * 1.9, 2.25 - sag, cz + dy * 0.95 - dx * t * 1.9);
        const col = GCOL[(k + s.x) % GCOL.length];
        garlandColor.push(col.r, col.g, col.b);
        garlandPhase.push(k % 2);
      }
    }
    // Sapin en plastique devant certains étals, contre le poteau.
    if (rng.chance(0.07)) {
      const side = rng.chance(0.5) ? 1 : -1;
      trees.push(new THREE.Matrix4().compose(new THREE.Vector3(cx + dx * 0.8 + dy * side * 0.75, 0, cz + dy * 0.8 - dx * side * 0.75), q.setFromAxisAngle(up, rng.next() * 6).clone(), new THREE.Vector3(0.8, 0.8, 0.8)));
    }
  }
  // Guirlandes en travers des allées couvertes, sous les bâches.
  for (const c of m.overhead) {
    if (!rng.chance(0.3)) continue;
    const x = cellCenter(c % GRID);
    const z = cellCenter(Math.floor(c / GRID));
    const horiz = rng.chance(0.5);
    for (let k = 0; k < 7; k++) {
      const t = k / 6 - 0.5;
      garland.push(x + (horiz ? t * 2 : 0), 2.85 - Math.cos(t * Math.PI) * 0.2, z + (horiz ? 0 : t * 2));
      const col = GCOL[(k + c) % GCOL.length];
      garlandColor.push(col.r, col.g, col.b);
      garlandPhase.push((k + 1) % 2);
    }
  }

  const bulbGeo = new THREE.SphereGeometry(0.07, 8, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#888070' });
  const bulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, Math.max(1, bulbs.length));
  bulbs.forEach((b, i) => bulbMesh.setMatrixAt(i, m4.makeTranslation(b.x, b.y, b.z)));
  bulbMesh.count = bulbs.length;
  group.add(bulbMesh);
  own.push(bulbGeo, bulbMat);

  const halo = haloMesh(radial, bulbs, 1.3, '#ffcf7a');
  group.add(halo.mesh);
  own.push(halo.mesh.geometry, halo.mat);

  const poolGeo = new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({ map: radial, color: '#ffb347', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, pools.length));
  pools.forEach((p, i) => poolMesh.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z)));
  poolMesh.count = pools.length;
  poolMesh.renderOrder = 2;
  group.add(poolMesh);
  own.push(poolGeo, poolMat);

  // Guirlandes : points additifs, une moitié s'allume quand l'autre s'éteint.
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.Float32BufferAttribute(garland, 3));
  gGeo.setAttribute('color', new THREE.Float32BufferAttribute(garlandColor, 3));
  gGeo.setAttribute('phase', new THREE.Float32BufferAttribute(garlandPhase, 1));
  const gMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: radial }, time: { value: 0 }, night: { value: 0 }, blink: { value: 0 }, scale: { value: innerHeight / 2 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 color; attribute float phase; uniform float time; uniform float blink; uniform float night; uniform float scale; varying vec3 vCol;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float on = mix(1.0, step(0.5, fract(time * 0.8 + phase * 0.5)), blink);
        vCol = color * (0.25 + 0.75 * on) * (0.35 + night * 1.3);
        gl_PointSize = (0.22 + night * 0.25) * scale / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform sampler2D map; varying vec3 vCol; void main(){ float a = texture2D(map, gl_PointCoord).r; gl_FragColor = vec4(vCol * a, 1.0); }`,
  });
  const gPoints = new THREE.Points(gGeo, gMat);
  gPoints.frustumCulled = false;
  gPoints.renderOrder = 6;
  group.add(gPoints);
  own.push(gGeo, gMat);

  // Sapins.
  if (trees.length) {
    const tGeo = treeGeometry();
    const tMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
    const tMesh = new THREE.InstancedMesh(tGeo, tMat, trees.length);
    trees.forEach((t, i) => tMesh.setMatrixAt(i, t));
    tMesh.castShadow = true;
    group.add(tMesh);
    own.push(tGeo, tMat);
  }

  // ---------- Grands panneaux de zone, suspendus au-dessus des allées ----------
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 640;
  const ctx = c.getContext('2d')!;
  for (const [k, z] of ZONES.entries()) {
    const y = k * 128;
    ctx.fillStyle = z.color;
    ctx.fillRect(0, y, 512, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let s = 0; s < 512; s += 40) ctx.fillRect(s, y, 18, 10);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(66, y + 64, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(await iconImage(`zone-${z.id}`, 72), 30, y + 28, 72, 72);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px ui-rounded, "Trebuchet MS", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(z.name, 130, y + 66, 370);
  }
  const atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  own.push(atlas);
  const overhead = new Set(m.overhead);
  const panels: THREE.BufferGeometry[] = [];
  const ropes: number[] = [];
  for (const [zi] of ZONES.entries()) {
    // Cases d'allée (2 cases ou plus) bordées par cette zone, sans bâche au-dessus.
    const spots: { i: number; along: 'x' | 'z' }[] = [];
    for (let y = 2; y < GRID - 2; y++)
      for (let x = 2; x < GRID - 2; x++) {
        const i = idx(x, y);
        if (m.cells[i] !== Cell.Alley || m.lane[i] < 2 || overhead.has(i) || m.zone[i] !== zi) continue;
        const ew = isWalkableCell(m.cells[idx(x - 1, y)]) && isWalkableCell(m.cells[idx(x + 1, y)]);
        const ns = isWalkableCell(m.cells[idx(x, y - 1)]) && isWalkableCell(m.cells[idx(x, y + 1)]);
        if (ew !== ns) spots.push({ i, along: ew ? 'x' : 'z' });
      }
    rng.shuffle(spots);
    const chosen: typeof spots = [];
    for (const s of spots) {
      if (chosen.length >= 2) break;
      const sx = s.i % GRID;
      const sy = Math.floor(s.i / GRID);
      if (chosen.some((o) => Math.abs((o.i % GRID) - sx) + Math.abs(Math.floor(o.i / GRID) - sy) < 10)) continue;
      chosen.push(s);
    }
    for (const s of chosen) {
      const x = cellCenter(s.i % GRID);
      const z = cellCenter(Math.floor(s.i / GRID));
      const g = new THREE.PlaneGeometry(3.0, 0.75);
      const uv = g.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (zi + 1) / 5 + uv.getY(k) / 5);
      // Le panneau se lit en marchant dans l'allée : sa normale suit l'allée.
      // Deux faces dos à dos : le texte se lit à l'endroit des deux côtés.
      const back = g.clone();
      g.translate(0, 0, 0.01).rotateY(s.along === 'x' ? Math.PI / 2 : 0).translate(x, 3.4, z);
      back.translate(0, 0, 0.01).rotateY((s.along === 'x' ? Math.PI / 2 : 0) + Math.PI).translate(x, 3.4, z);
      panels.push(g, back);
      const half = 1.4;
      const ax = s.along === 'x' ? 0 : half;
      const az = s.along === 'x' ? half : 0;
      for (const sgn of [-1, 1]) ropes.push(x + ax * sgn, 3.77, z + az * sgn, x + ax * sgn * 1.6, 5.2, z + az * sgn * 1.6);
    }
  }
  if (panels.length) {
    const pGeo = mergeGeometries(panels)!;
    const pMat = new THREE.MeshBasicMaterial({ map: atlas });
    group.add(new THREE.Mesh(pGeo, pMat));
    const rGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ropes, 3));
    const rMat = new THREE.LineBasicMaterial({ color: '#2b2140' });
    group.add(new THREE.LineSegments(rGeo, rMat));
    own.push(pGeo, pMat, rGeo, rMat);
  }

  let time = 0;
  const off = new THREE.Color('#8a8273');
  const on = new THREE.Color('#fff1c9');
  return {
    group,
    update(dt, night, blink) {
      time += dt;
      const lit = Math.min(1, Math.max(0, (night - 0.1) / 0.5));
      bulbMat.color.copy(off).lerp(on, lit);
      halo.mat.uniforms.intensity.value = lit * 0.9;
      poolMat.opacity = lit * 0.55;
      gMat.uniforms.time.value = time;
      gMat.uniforms.night.value = night;
      gMat.uniforms.blink.value = blink ? 1 : 0;
      gMat.uniforms.scale.value = innerHeight / 2;
    },
    dispose() {
      for (const d of own) d.dispose();
      bulbMesh.dispose();
      poolMesh.dispose();
    },
  };
}
