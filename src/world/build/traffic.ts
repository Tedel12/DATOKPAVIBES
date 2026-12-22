// Affichage de la circulation : voitures instanciées (berlines et minibus), faisceaux des phares,
// policiers sur leur podium aux carrefours (les plus proches de Koffi sont animés).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createPolice, type AnimationBank, type CharacterBase, type PoliceView } from '../../assets/characters';
import type { Traffic } from '../../entities/traffic';
import { carGeometry, carMaterial } from '../../render/vehicles';

/** Palette des carrosseries (même nombre que CAR_COLORS) : beaucoup de blanc et de gris, comme en vrai. */
const PALETTE = ['#f4f4f2', '#c3c7cc', '#24272c', '#b3202a', '#1f4e9c', '#f2c230', '#e9e4d6', '#3d6b47'];

export interface TrafficView {
  group: THREE.Group;
  update(dt: number, koffi: THREE.Vector3, night: number): void;
  dispose(): void;
}

export function buildTraffic(tr: Traffic, policeBase: CharacterBase, bank: AnimationBank, policeCount: number): TrafficView {
  const group = new THREE.Group();
  const night = { value: 0 };
  const mat = carMaterial(night);
  const kinds = [carGeometry('berline'), carGeometry('minibus')];
  const kindOf = tr.cars.map((_, i) => (i % 4 === 3 ? 1 : 0));
  const meshes = kinds.map((g, k) => {
    const n = Math.max(1, kindOf.filter((x) => x === k).length);
    const im = new THREE.InstancedMesh(g, mat, n);
    im.castShadow = true;
    im.frustumCulled = false;
    group.add(im);
    return im;
  });
  const colors = PALETTE.map((c) => new THREE.Color(c));
  const slot: number[] = [];
  const counts = [0, 0];
  tr.cars.forEach((c, i) => {
    const k = kindOf[i];
    slot.push(counts[k]);
    // Minibus : souvent jaune et vert, comme les taxis-brousse.
    meshes[k].setColorAt(counts[k]++, k === 1 && i % 8 === 3 ? colors[5] : colors[c.color % colors.length]);
  });
  meshes.forEach((im, k) => (im.count = counts[k]));

  // Faisceaux de phares au sol, la nuit.
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.7, 0.05, 2.2, 0.7, 0.05, 2.2, -3.2, 0.05, 13, 3.2, 0.05, 13], 3));
  beamGeo.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.95, 0.8, 1, 0.95, 0.8, 0, 0, 0, 0, 0, 0], 3));
  beamGeo.setIndex([0, 2, 1, 1, 2, 3]);
  const beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, side: THREE.DoubleSide });
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, Math.max(1, tr.cars.length));
  beams.count = tr.cars.length;
  beams.frustumCulled = false;
  beams.renderOrder = 2;
  group.add(beams);

  // Podiums rayés rouge et blanc + parasol, à chaque carrefour.
  const podParts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, c: string): THREE.BufferGeometry => {
    const geo = g.index ? g.toNonIndexed() : g;
    const col = new THREE.Color(c);
    const n = geo.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    geo.deleteAttribute('uv');
    return geo;
  };
  for (const s of tr.signals) {
    for (let k = 0; k < 3; k++) podParts.push(paint(new THREE.CylinderGeometry(0.62, 0.66, 0.1, 20).translate(s.x, 0.05 + k * 0.1, s.z), k % 2 ? '#f1f3f5' : '#d6336c'));
    podParts.push(paint(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6).translate(s.x + 0.45, 1.3 + 0.3, s.z + 0.45), '#adb5bd'));
    podParts.push(paint(new THREE.ConeGeometry(1.1, 0.45, 12, 1, true).translate(s.x + 0.45, 2.9 + 0.3, s.z + 0.45), '#f1f3f5'));
  }
  const podGeo = podParts.length ? mergeGeometries(podParts)! : new THREE.BufferGeometry();
  const podMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  const podium = new THREE.Mesh(podGeo, podMat);
  podium.castShadow = true;
  group.add(podium);

  // Policiers animés, posés sur les carrefours les plus proches de Koffi.
  const police: { view: PoliceView; signal: number; heading: number }[] = [];
  for (let k = 0; k < Math.min(policeCount, tr.signals.length); k++) {
    const view = createPolice(policeBase, bank);
    group.add(view.object);
    police.push({ view, signal: -1, heading: 0 });
  }
  let assignTimer = 0;

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);

  return {
    group,
    update(dt, koffi, nightLevel) {
      night.value = nightLevel;
      beamMat.opacity = nightLevel * 0.55;
      tr.cars.forEach((c, i) => {
        q.setFromAxisAngle(up, c.heading);
        // Légère plongée au freinage.
        m4.compose(p.set(c.x, 0, c.z), q, one);
        meshes[kindOf[i]].setMatrixAt(slot[i], m4);
        beams.setMatrixAt(i, m4);
      });
      for (const im of meshes) im.instanceMatrix.needsUpdate = true;
      beams.instanceMatrix.needsUpdate = true;

      assignTimer -= dt;
      if (assignTimer <= 0) {
        assignTimer = 1;
        const order = tr.signals.map((s, i) => ({ i, d: Math.hypot(s.x - koffi.x, s.z - koffi.z) })).sort((a, b) => a.d - b.d);
        police.forEach((pv, k) => {
          const s = order[k];
          pv.signal = s && s.d < 90 ? s.i : -1;
          pv.view.object.visible = pv.signal >= 0;
        });
      }
      const green = tr.green;
      // Il fait face à l'axe arrêté, bras tendus vers celui qui passe.
      const want = green === 0 ? 0 : Math.PI / 2;
      for (const pv of police) {
        if (pv.signal < 0) continue;
        const s = tr.signals[pv.signal];
        let dh = want - pv.heading;
        dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        pv.heading += dh * Math.min(1, dt * 3);
        pv.view.object.position.set(s.x, 0.3, s.z);
        pv.view.object.rotation.y = pv.heading;
        pv.view.update(dt, tr.changing ? 'change' : 'flow');
      }
    },
    dispose() {
      kinds.forEach((g) => g.dispose());
      mat.dispose();
      meshes.forEach((m) => m.dispose());
      beamGeo.dispose();
      beamMat.dispose();
      beams.dispose();
      podGeo.dispose();
      podMat.dispose();
    },
  };
}
