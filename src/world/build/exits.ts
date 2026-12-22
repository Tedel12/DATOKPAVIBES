// Portails des 4 sorties (nom + icône) et colonnes de lumière pour la livraison.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXIT_NAMES, type ExitId } from '../catalog';
import type { Market } from '../generator';
import { cellCenter, DIRS } from '../grid';
import { iconImage } from '../../ui/icons';

export interface ExitsView {
  group: THREE.Group;
  /** Allume la colonne de lumière d'une sortie (ready = commande complète). */
  setBeacon(id: ExitId | null, ready: boolean): void;
  update(dt: number): void;
  dispose(): void;
}

export async function buildExits(m: Market): Promise<ExitsView> {
  const group = new THREE.Group();
  // Atlas des 4 panneaux (512 x 128 chacun).
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  for (const [k, e] of m.exits.entries()) {
    const y = k * 128;
    ctx.fillStyle = '#2b2f6b';
    ctx.fillRect(0, y, 512, 128);
    ctx.fillStyle = '#ff6a00';
    ctx.fillRect(0, y + 116, 512, 12);
    ctx.drawImage(await iconImage(e.id, 88), 14, y + 16, 88, 88);
    ctx.fillStyle = '#fff';
    ctx.font = '900 40px ui-rounded, "Trebuchet MS", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const name = EXIT_NAMES[e.id];
    const words = name.split(' ');
    if (ctx.measureText(name).width > 380 && words.length > 1) {
      const half = Math.ceil(words.length / 2);
      ctx.font = '900 32px ui-rounded, "Trebuchet MS", system-ui, sans-serif';
      ctx.fillText(words.slice(0, half).join(' '), 116, y + 42);
      ctx.fillText(words.slice(half).join(' '), 116, y + 80);
    } else ctx.fillText(name, 116, y + 60);
  }
  const atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;

  const posts: THREE.BufferGeometry[] = [];
  const panels: THREE.BufferGeometry[] = [];
  const beacons = new Map<ExitId, THREE.Mesh>();
  const beaconGeo = new THREE.CylinderGeometry(2.2, 2.6, 14, 20, 1, true).translate(0, 7, 0);
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  m.exits.forEach((e, k) => {
    const [dx, dy] = DIRS[e.inward];
    const rot = Math.atan2(dx, dy);
    const cx = cellCenter(e.x);
    const cz = cellCenter(e.y);
    const place = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(rot).translate(cx, 0, cz);
    for (const s of [-1, 1]) posts.push(place(new THREE.BoxGeometry(0.3, 4.6, 0.3).translate(s * 3.2, 2.3, 0)));
    posts.push(place(new THREE.BoxGeometry(6.7, 0.3, 0.3).translate(0, 4.6, 0)));
    const panel = new THREE.PlaneGeometry(4.2, 1.05);
    const uv = panel.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (k + 1) / 4 + uv.getY(i) / 4);
    // Face vers l'intérieur du marché (+z local = inward).
    panels.push(place(panel.translate(0, 3.85, 0.17)));
    const b = new THREE.Mesh(beaconGeo, beaconMat.clone());
    b.position.set(cx + dx * 2, 0, cz + dy * 2);
    b.visible = false;
    group.add(b);
    beacons.set(e.id, b);
  });
  const postMesh = new THREE.Mesh(mergeGeometries(posts.map((g) => g.toNonIndexed()).map((g) => (g.deleteAttribute('uv'), g)))!, new THREE.MeshStandardMaterial({ color: '#ff6a00', roughness: 0.6 }));
  postMesh.castShadow = true;
  const panelMesh = new THREE.Mesh(mergeGeometries(panels)!, new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide }));
  group.add(postMesh, panelMesh);
  let t = 0;
  let active: { id: ExitId | null; ready: boolean } = { id: null, ready: false };
  return {
    group,
    setBeacon(id, ready) {
      active = { id, ready };
      for (const [k, b] of beacons) b.visible = k === id;
    },
    update(dt) {
      t += dt;
      if (!active.id) return;
      const b = beacons.get(active.id)!;
      const mat = b.material as THREE.MeshBasicMaterial;
      mat.opacity = active.ready ? 0.35 + Math.sin(t * 6) * 0.12 : 0.12;
      mat.color.set(active.ready ? '#7bff9a' : '#ffb347');
    },
    dispose() {
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
      });
      atlas.dispose();
    },
  };
}
