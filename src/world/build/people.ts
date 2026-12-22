// Les gens du marché : vendeuses figées derrière les étals (instanciées, 1 draw call par variante)
// et passants animés près de Koffi.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng';
import { AnimationBank, bakePose, createNpc, crowdMaterial, randomLook, type CharacterBase, type Look, type NpcView } from '../../assets/characters';
import type { Crowd } from '../../entities/crowd';
import type { Market } from '../generator';
import { DIRS, cellCenter } from '../grid';

const VISIBLE = 38;

interface Vendor {
  x: number;
  z: number;
  rot: number;
  variant: number;
  look: Look;
  bonnet?: boolean;
  /** Animation dans le shader : phase, bras qui tend, buste qui se tourne. */
  anim: [number, number, number];
}

export interface PeopleView {
  group: THREE.Group;
  /** Foule dense : des gens figés regroupés dans chaque zone. */
  setDense(zones: { x: number; z: number; r: number }[]): void;
  update(dt: number, koffi: THREE.Vector3, cam?: THREE.Vector3): void;
  dispose(): void;
}

export function buildPeople(m: Market, bases: CharacterBase[], bank: AnimationBank, crowd: Crowd, looks: Look[], force: Set<number> = new Set()): PeopleView {
  const rng = mulberry32(m.seed ^ 0xface);
  const group = new THREE.Group();

  // ---------- Vendeuses : derrière la table d'un étal sur deux ----------
  // Devant un étal sur trois, une cliente achète : elle tend la main au moment où la vendeuse sert.
  const vendors: Vendor[] = [];
  for (const [k, s] of m.stalls.entries()) {
    if (s.face < 0 || (!force.has(k) && !rng.chance(0.6))) continue;
    const [dx, dy] = DIRS[s.face];
    const rot = Math.atan2(dx, dy);
    const side = (rng.next() - 0.5) * 0.9;
    const phase = rng.next();
    const buyer = rng.chance(0.35);
    vendors.push({
      x: cellCenter(s.x) - dx * 0.45 + side * dy,
      z: cellCenter(s.y) - dy * 0.45 + side * dx,
      rot: rot + (rng.next() - 0.5) * (buyer ? 0.15 : 0.5),
      variant: rng.int(0, bases.length - 1),
      look: randomLook(rng),
      bonnet: rng.chance(0.25),
      anim: [phase, buyer ? 1 : rng.chance(0.5) ? 0.6 : 0, buyer ? 0.25 : 1],
    });
    if (buyer) {
      const off = side + (rng.next() - 0.5) * 0.3;
      vendors.push({
        x: cellCenter(s.x) + dx * 1.18 + off * dy,
        z: cellCenter(s.y) + dy * 1.18 + off * dx,
        rot: rot + Math.PI + (rng.next() - 0.5) * 0.2,
        variant: rng.int(0, bases.length - 1),
        look: randomLook(rng),
        anim: [phase + 0.01, 1, 0.3],
      });
    }
  }
  const idle = bank.get('Idle');
  const mat = crowdMaterial();
  const meshes = bases.map((b, v) => {
    const geo = bakePose(b, idle, 0.3 + v * 0.37);
    const count = vendors.filter((x) => x.variant === v).length + 40;
    const iSkin = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const iTop = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const iBottom = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const iAnim = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    geo.setAttribute('iAnim', iAnim);
    geo.setAttribute('iSkin', iSkin);
    geo.setAttribute('iTop', iTop);
    geo.setAttribute('iBottom', iBottom);
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.count = 0;
    im.frustumCulled = false;
    group.add(im);
    return { im, iSkin, iTop, iBottom, iAnim, list: vendors.filter((x) => x.variant === v), extra: [] as Vendor[] };
  });
  // Bonnets de Noël rouges sur une vendeuse sur quatre.
  const bonnetGeo = (() => {
    const cone = new THREE.ConeGeometry(0.13, 0.3, 10).rotateZ(-0.35).translate(0.04, 0.15, 0);
    const brim = new THREE.TorusGeometry(0.12, 0.035, 6, 14).rotateX(Math.PI / 2);
    const pom = new THREE.SphereGeometry(0.045, 8, 6).translate(0.13, 0.27, 0);
    const paint = (g: THREE.BufferGeometry, col: string): THREE.BufferGeometry => {
      const n = g.getAttribute('position').count;
      const c = new THREE.Color(col);
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(a, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return g.index ? g.toNonIndexed() : g;
    };
    return mergeGeometries([paint(cone, '#e03131'), paint(brim, '#ffffff'), paint(pom, '#ffffff')].map((g) => (g.deleteAttribute('uv'), g)))!;
  })();
  const bonnetMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const bonnets = new THREE.InstancedMesh(bonnetGeo, bonnetMat, Math.max(1, vendors.filter((v) => v.bonnet).length));
  bonnets.frustumCulled = false;
  bonnets.count = 0;
  group.add(bonnets);
  const tmp = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  let cullTimer = 0;
  // Seuls les gens devant la caméra (ou à moins de 4 m derrière Koffi) et à moins de VISIBLE mètres sont dessinés.
  const look = { x: 0, z: 1 };
  const seen = (v: Vendor, k: THREE.Vector3): boolean => {
    const ox = v.x - k.x;
    const oz = v.z - k.z;
    return Math.hypot(ox, oz) < VISIBLE && ox * look.x + oz * look.z > -4;
  };
  const cull = (k: THREE.Vector3): void => {
    let nb = 0;
    for (const v of vendors) {
      if (!v.bonnet || !seen(v, k)) continue;
      bonnets.setMatrixAt(nb++, tmp.compose(p.set(v.x + Math.sin(v.rot) * 0.03, 1.6, v.z + Math.cos(v.rot) * 0.03), q.setFromAxisAngle(up, v.rot), one));
    }
    bonnets.count = nb;
    bonnets.instanceMatrix.needsUpdate = true;
    for (const mm of meshes) {
      let n = 0;
      for (const v of [...mm.list, ...mm.extra]) {
        if (n >= mm.im.instanceMatrix.count) break;
        if (!seen(v, k)) continue;
        mm.im.setMatrixAt(n, tmp.compose(p.set(v.x, 0, v.z), q.setFromAxisAngle(up, v.rot), one));
        c.set(v.look.skin).toArray(mm.iSkin.array, n * 3);
        c.set(v.look.top).toArray(mm.iTop.array, n * 3);
        c.set(v.look.bottom).toArray(mm.iBottom.array, n * 3);
        mm.iAnim.array.set(v.anim, n * 3);
        n++;
      }
      mm.im.count = n;
      mm.im.instanceMatrix.needsUpdate = true;
      mm.iSkin.needsUpdate = mm.iTop.needsUpdate = mm.iBottom.needsUpdate = mm.iAnim.needsUpdate = true;
    }
  };

  // ---------- Passants animés ----------
  const npcs: NpcView[] = crowd.walkers.map((w) => {
    const npc = createNpc(bases[w.variant], bank, looks[w.look]);
    group.add(npc.object);
    return npc;
  });

  return {
    group,
    setDense(zones) {
      for (const mm of meshes) mm.extra = [];
      for (const z of zones)
        for (let i = 0; i < 9; i++) {
          const a = rng.next() * Math.PI * 2;
          const r = (0.5 + rng.next() * 0.45) * z.r; // le centre reste praticable
          const variant = rng.int(0, bases.length - 1);
          meshes[variant].extra.push({ x: z.x + Math.cos(a) * r, z: z.z + Math.sin(a) * r, rot: rng.next() * Math.PI * 2, variant, look: randomLook(rng), anim: [rng.next(), 0, 0.6] });
        }
      cullTimer = 0;
    },
    update(dt, k, cam) {
      (mat.userData.uTime as { value: number }).value += dt;
      cullTimer -= dt;
      if (cam) {
        const lx = k.x - cam.x;
        const lz = k.z - cam.z;
        const l = Math.hypot(lx, lz) || 1;
        // Recalcul anticipé si la caméra a beaucoup tourné.
        if ((lx / l) * look.x + (lz / l) * look.z < 0.9) cullTimer = 0;
        if (cullTimer <= 0) {
          look.x = lx / l;
          look.z = lz / l;
        }
      }
      if (cullTimer <= 0) {
        cullTimer = 0.4;
        cull(k);
      }
      crowd.walkers.forEach((w, i) => {
        const o = npcs[i].object;
        o.position.set(w.x, 0, w.z);
        o.rotation.y = w.heading;
        npcs[i].update(dt, w.speed);
      });
    },
    dispose() {
      for (const mm of meshes) {
        mm.im.geometry.dispose();
        mm.im.dispose();
      }
      mat.dispose();
      bonnetGeo.dispose();
      bonnetMat.dispose();
      bonnets.dispose();
      for (const n of npcs)
        n.object.traverse((o) => {
          const sm = o as THREE.SkinnedMesh;
          // Le matériau est partagé avec la base : seule la géométrie clonée est libérée.
          if (sm.isSkinnedMesh) sm.geometry.dispose();
        });
    },
  };
}
