// Clientes qui attendent devant leur porte (une par commande active), colonne de lumière
// sur la commande suivie : orange tant qu'il manque des articles, verte quand Koffi peut livrer.
import * as THREE from 'three';
import { createNpc, randomLook, type AnimationBank, type CharacterBase, type NpcView } from '../../assets/characters';
import { createTripoNpc, type TripoCast } from '../../assets/tripo';
import { mulberry32 } from '../../core/rng';
import { doorPoint, type Order } from '../../game/orders';
import type { Market } from '../generator';
import { DIRS } from '../grid';

const MAX = 4;
const VISIBLE = 70;

export interface DoorsView {
  group: THREE.Group;
  update(dt: number, orders: Order[], tracked: number | null, koffi: THREE.Vector3): void;
  /** Remise du sac : k de 0 à 1 (le sac passe de Koffi à la cliente), -1 pour cacher. */
  handoff(k: number, koffi: THREE.Vector3, orderId: number): void;
  /** Remplace les clientes Rocketbox par les personnages de Benin3D (maman, vendeuse) une fois chargés. */
  useTripo(cast: TripoCast): void;
  dispose(): void;
}

export function buildDoors(m: Market, bases: CharacterBase[], bank: AnimationBank): DoorsView {
  const group = new THREE.Group();
  const rng = mulberry32(m.seed ^ 0xd00);
  const clients: { npc: NpcView; order: number }[] = [];
  for (let k = 0; k < MAX; k++) {
    const npc = createNpc(bases[k % bases.length], bank, randomLook(rng, 'f'));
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
  // Bulle « Koffi, c'est ici ! » au-dessus de la cliente suivie.
  const label = (() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ffffff';
    x.strokeStyle = '#2b2f6b';
    x.lineWidth = 6;
    x.beginPath();
    x.roundRect(6, 6, 244, 64, 26);
    x.moveTo(110, 70);
    x.lineTo(128, 92);
    x.lineTo(146, 70);
    x.fill();
    x.stroke();
    x.fillStyle = '#2b2f6b';
    x.font = '900 30px ui-rounded, "Trebuchet MS", system-ui, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText('Koffi, ici !', 128, 39);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, fog: false }));
    sp.scale.set(1.6, 0.6, 1);
    sp.renderOrder = 6;
    sp.visible = false;
    return sp;
  })();
  // Le sac remis : cabas tissé aux couleurs vives, avec ses anses.
  const bag = (() => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.18), new THREE.MeshStandardMaterial({ color: '#e8590c', roughness: 0.8 }));
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.345, 0.06, 0.185), new THREE.MeshStandardMaterial({ color: '#1c7ed6', roughness: 0.8 }));
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.015, 6, 14, Math.PI), new THREE.MeshStandardMaterial({ color: '#2b2140' }));
    handle.position.y = 0.16;
    g.add(body, stripe, handle);
    g.visible = false;
    return g;
  })();
  group.add(label, bag);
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
        // La cliente attendue fait signe à Koffi quand il arrive (entre 3 et 14 m).
        const d = Math.hypot(p.x - koffi.x, p.z - koffi.z);
        c.npc.gesture(o.id === tracked && d < 14 && d > 3 ? 'Wave' : null);
        c.npc.update(dt, 0);
      }
      const o = tracked === null ? undefined : orders.find((x) => x.id === tracked);
      beam.visible = ring.visible = label.visible = !!o;
      if (o) {
        const p = doorPoint(m, o.door);
        label.position.set(p.x, 2.35 + Math.sin(t * 3) * 0.06, p.z);
        // Bulle cachée quand Koffi est loin (la colonne de lumière suffit).
        label.visible = Math.hypot(p.x - koffi.x, p.z - koffi.z) < 30;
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
    handoff(k, koffi, orderId) {
      const c = clients.find((x) => x.order === orderId);
      if (k < 0 || !c) {
        bag.visible = false;
        return;
      }
      bag.visible = true;
      const cp = c.npc.object.position;
      // Koffi tend le sac (0 → 0,45), il vole jusqu'aux mains de la cliente (0,45 → 0,7), elle le garde.
      const a = Math.min(1, Math.max(0, (k - 0.2) / 0.5));
      const e = a * a * (3 - 2 * a);
      const fx = koffi.x + (cp.x - koffi.x) * 0.25;
      const fz = koffi.z + (cp.z - koffi.z) * 0.25;
      const tx = cp.x + (koffi.x - cp.x) * 0.22;
      const tz = cp.z + (koffi.z - cp.z) * 0.22;
      bag.position.set(fx + (tx - fx) * e, 0.95 + Math.sin(e * Math.PI) * 0.35 + (k > 0.7 ? 0.05 : 0), fz + (tz - fz) * e);
      bag.rotation.y = Math.atan2(cp.x - koffi.x, cp.z - koffi.z);
      c.npc.object.rotation.y = Math.atan2(koffi.x - cp.x, koffi.z - cp.z);
    },
    useTripo(cast) {
      if (!cast.people.length) return;
      clients.forEach((c, k) => {
        const npc = createTripoNpc(cast.people[k % cast.people.length], 1.6 + rng.next() * 0.1, rng.next() * 5);
        npc.object.visible = c.npc.object.visible;
        npc.object.position.copy(c.npc.object.position);
        group.remove(c.npc.object);
        group.add(npc.object);
        c.npc = npc;
      });
    },
    dispose() {
      beamGeo.dispose();
      beamMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}
