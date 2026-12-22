// Les gens du marché : vendeuses et clientes figées devant les étals (instanciées, gestes dans le shader)
// et passants animés près de Koffi. Deux niveaux de détail pour les figées : LOD (~3 000 triangles)
// à moins de NEAR mètres, version lointaine (~900) au-delà. 1 draw call par variante et par niveau.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../core/rng';
import { AnimationBank, bakePose, createNpc, crowdMaterial, lookAttributes, randomLook, writeLook, type CharacterBase, type Look, type LookAttributes, type NpcView } from '../../assets/characters';
import type { Crowd } from '../../entities/crowd';
import type { Market } from '../generator';
import { DIRS, cellCenter } from '../grid';

const VISIBLE = 34;
const NEAR = 14;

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

/**
 * near / far : mêmes avatars en deux niveaux de détail (pour les figées).
 * walkers : bases animées des passants (LOD).
 */
export function buildPeople(
  m: Market,
  near: CharacterBase[],
  far: CharacterBase[],
  walkers: CharacterBase[],
  bank: AnimationBank,
  crowd: Crowd,
  force: Set<number> = new Set(),
): PeopleView {
  const rng = mulberry32(m.seed ^ 0xface);
  const group = new THREE.Group();
  const women = near.map((b, i) => (b.sex === 'f' ? i : -1)).filter((i) => i >= 0);
  const pickWoman = (): number => (women.length ? rng.pick(women) : rng.int(0, near.length - 1));

  // Vendeuses derrière les tables ; devant un étal sur trois, une cliente tend la main quand la vendeuse sert.
  const vendors: Vendor[] = [];
  for (const [k, s] of m.stalls.entries()) {
    if (s.face < 0 || (!force.has(k) && !rng.chance(0.6))) continue;
    const [dx, dy] = DIRS[s.face];
    const rot = Math.atan2(dx, dy);
    const side = (rng.next() - 0.5) * 0.9;
    const phase = rng.next();
    const buyer = rng.chance(0.35);
    const v = rng.chance(0.85) ? pickWoman() : rng.int(0, near.length - 1);
    vendors.push({
      x: cellCenter(s.x) - dx * 0.45 + side * dy,
      z: cellCenter(s.y) - dy * 0.45 + side * dx,
      rot: rot + (rng.next() - 0.5) * (buyer ? 0.15 : 0.5),
      variant: v,
      look: randomLook(rng, near[v].sex),
      bonnet: rng.chance(0.2),
      anim: [phase, buyer ? 1 : rng.chance(0.5) ? 0.6 : 0, buyer ? 0.25 : 1],
    });
    if (buyer) {
      const off = side + (rng.next() - 0.5) * 0.3;
      const c = rng.int(0, near.length - 1);
      vendors.push({
        x: cellCenter(s.x) + dx * 1.18 + off * dy,
        z: cellCenter(s.y) + dy * 1.18 + off * dx,
        rot: rot + Math.PI + (rng.next() - 0.5) * 0.2,
        variant: c,
        look: randomLook(rng, near[c].sex),
        anim: [phase + 0.01, 1, 0.3],
      });
    }
  }

  // Une InstancedMesh par variante et par niveau ; capacité = toutes les figées de la variante.
  interface Tier {
    im: THREE.InstancedMesh;
    attrs: LookAttributes;
    mat: THREE.MeshStandardMaterial;
  }
  const tiers: { near: Tier; far: Tier; list: Vendor[]; extra: Vendor[] }[] = near.map((b, v) => {
    const count = vendors.filter((x) => x.variant === v).length + 40;
    const make = (base: CharacterBase): Tier => {
      const geo = bakePose(base, bank.get('Idle', base.sex), 0.5 + v * 0.61);
      const attrs = lookAttributes(geo, count);
      let map: THREE.Texture | null = null;
      base.scene.traverse((o) => {
        const mm = o as THREE.SkinnedMesh;
        if (mm.isSkinnedMesh) map = (mm.material as THREE.MeshStandardMaterial).map;
      });
      const mat = crowdMaterial(map);
      const im = new THREE.InstancedMesh(geo, mat, count);
      im.count = 0;
      im.frustumCulled = false;
      group.add(im);
      return { im, attrs, mat };
    };
    return { near: make(b), far: make(far[v] ?? b), list: vendors.filter((x) => x.variant === v), extra: [] };
  });

  // Bonnets de Noël rouges sur une vendeuse sur cinq.
  const bonnetGeo = (() => {
    const cone = new THREE.ConeGeometry(0.12, 0.28, 10).rotateZ(-0.35).translate(0.04, 0.14, 0);
    const brim = new THREE.TorusGeometry(0.11, 0.032, 6, 14).rotateX(Math.PI / 2);
    const pom = new THREE.SphereGeometry(0.042, 8, 6).translate(0.12, 0.25, 0);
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
  const sc = new THREE.Vector3();
  const p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let cullTimer = 0;
  // Seuls les gens devant la caméra (ou à moins de 4 m derrière Koffi) et à moins de VISIBLE mètres sont dessinés.
  const look = { x: 0, z: 1 };
  const seen = (v: Vendor, k: THREE.Vector3): number => {
    const ox = v.x - k.x;
    const oz = v.z - k.z;
    const d = Math.hypot(ox, oz);
    return d < VISIBLE && ox * look.x + oz * look.z > -4 ? d : -1;
  };
  const cull = (k: THREE.Vector3): void => {
    let nb = 0;
    for (const v of vendors) {
      if (!v.bonnet || seen(v, k) < 0) continue;
      const h = (near[v.variant].sex === 'f' ? 1.66 : 1.75) * v.look.scale * 0.95;
      bonnets.setMatrixAt(nb++, tmp.compose(p.set(v.x + Math.sin(v.rot) * 0.02, h, v.z + Math.cos(v.rot) * 0.02), q.setFromAxisAngle(up, v.rot), one));
    }
    bonnets.count = nb;
    bonnets.instanceMatrix.needsUpdate = true;
    for (const t of tiers) {
      const n = { near: 0, far: 0 };
      for (const v of [...t.list, ...t.extra]) {
        const d = seen(v, k);
        if (d < 0) continue;
        const key = d < NEAR ? 'near' : 'far';
        const tier = t[key];
        if (n[key] >= tier.im.instanceMatrix.count) continue;
        tier.im.setMatrixAt(n[key], tmp.compose(p.set(v.x, 0, v.z), q.setFromAxisAngle(up, v.rot), sc.setScalar(v.look.scale)));
        writeLook(tier.attrs, n[key], v.look, v.anim);
        n[key]++;
      }
      for (const key of ['near', 'far'] as const) {
        const tier = t[key];
        tier.im.count = n[key];
        tier.im.instanceMatrix.needsUpdate = true;
        for (const a of Object.values(tier.attrs)) a.needsUpdate = true;
      }
    }
  };

  // ---------- Passants animés ----------
  const npcs: NpcView[] = crowd.walkers.map((w) => {
    const b = walkers[w.variant % walkers.length];
    const npc = createNpc(b, bank, randomLook(rng, b.sex));
    group.add(npc.object);
    return npc;
  });

  let time = 0;
  return {
    group,
    setDense(zones) {
      for (const t of tiers) t.extra = [];
      for (const z of zones)
        for (let i = 0; i < 9; i++) {
          const a = rng.next() * Math.PI * 2;
          const r = (0.5 + rng.next() * 0.45) * z.r; // le centre reste praticable
          const variant = rng.int(0, near.length - 1);
          tiers[variant].extra.push({ x: z.x + Math.cos(a) * r, z: z.z + Math.sin(a) * r, rot: rng.next() * Math.PI * 2, variant, look: randomLook(rng, near[variant].sex), anim: [rng.next(), 0, 0.6] });
        }
      cullTimer = 0;
    },
    update(dt, k, cam) {
      time += dt;
      for (const t of tiers) for (const tier of [t.near, t.far]) (tier.mat.userData.uTime as { value: number }).value = time;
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
      for (const t of tiers)
        for (const tier of [t.near, t.far]) {
          tier.im.geometry.dispose();
          tier.im.dispose();
          tier.mat.dispose();
        }
      bonnetGeo.dispose();
      bonnetMat.dispose();
      bonnets.dispose();
      for (const n of npcs)
        n.object.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) (mesh.material as THREE.Material).dispose();
        });
    },
  };
}
