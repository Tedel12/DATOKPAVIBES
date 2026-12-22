// Clientes qui attendent devant leur porte (une par commande active), colonne de lumière
// sur la commande suivie : orange tant qu'il manque des articles, verte quand Koffi peut livrer.
import * as THREE from 'three';
import { createNpc, randomLook, type AnimationBank, type CharacterBase, type NpcView } from '../../assets/characters';
import { mulberry32 } from '../../core/rng';
import { doorPoint, type Order } from '../../game/orders';
import type { Market } from '../generator';
import { DIRS } from '../grid';

const MAX = 3;
const VISIBLE = 70;

export interface DoorsView {
  group: THREE.Group;
  update(dt: number, orders: Order[], tracked: number | null, koffi: THREE.Vector3): void;
  dispose(): void;
}

export function buildDoors(m: Market, bases: CharacterBase[], bank: AnimationBank): DoorsView {
  const group = new THREE.Group();
  const rng = mulberry32(m.seed ^ 0xd00);
  const clients: { npc: NpcView; order: number }[] = [];
  for (let k = 0; k < MAX; k++) {
    const npc = createNpc(bases[k % bases.length], bank, randomLook(rng));
    npc.object.visible = false;
    group.add(npc.object);
    clients.push({ npc, order: -1 });
  }
  const beamGeo = new THREE.CylinderGeometry(0.9, 0.9, 40, 20, 1, true).translate(0, 20, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.visible = false;
  const ringGeo = new THREE.RingGeometry(2.1, 2.6, 40).rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.6, depthWrite: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.05;
  ring.visible = false;
  group.add(beam, ring);
  let t = 0;

  return {
    group,
    update(dt, orders, tracked, koffi) {
      t += dt;
      // Une cliente par commande active, gardée tant que la commande existe.
      for (const c of clients) if (c.order >= 0 && !orders.some((o) => o.id === c.order)) c.order = -1;
      for (const o of orders.slice(0, MAX)) {
        if (clients.some((c) => c.order === o.id)) continue;
        const free = clients.find((c) => c.order < 0);
        if (free) free.order = o.id;
      }
      for (const c of clients) {
        const o = orders.find((x) => x.id === c.order);
        if (!o) {
          c.npc.object.visible = false;
          continue;
        }
        const p = doorPoint(m, o.door);
        const near = Math.hypot(p.x - koffi.x, p.z - koffi.z) < VISIBLE;
        c.npc.object.visible = near;
        if (!near) continue;
        const [dx, dy] = DIRS[m.doors[o.door].face];
        // Dos à la porte, elle regarde la rue ; elle se tourne vers Koffi quand il approche.
        const toK = Math.atan2(koffi.x - p.x, koffi.z - p.z);
        const close = Math.hypot(p.x - koffi.x, p.z - koffi.z) < 10;
        c.npc.object.position.set(p.x, 0, p.z);
        c.npc.object.rotation.y = close ? toK : Math.atan2(-dx, -dy);
        c.npc.update(dt, 0);
      }
      const o = tracked === null ? undefined : orders.find((x) => x.id === tracked);
      beam.visible = ring.visible = !!o;
      if (o) {
        const p = doorPoint(m, o.door);
        const ready = o.items.every((i) => i.picked);
        beam.position.set(p.x, 0, p.z);
        ring.position.set(p.x, 0.05, p.z);
        const col = ready ? '#7bff9a' : '#ffb347';
        beamMat.color.set(col);
        ringMat.color.set(col);
        beamMat.opacity = ready ? 0.35 + Math.sin(t * 6) * 0.12 : 0.14;
        ringMat.opacity = ready ? 0.55 + Math.sin(t * 6) * 0.25 : 0.35;
      }
    },
    dispose() {
      beamGeo.dispose();
      beamMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}
