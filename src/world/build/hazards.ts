// Rendu des obstacles : flaques, cercles des vendeuses insistantes, zems et leurs flèches d'alerte,
// porteuses. Lit l'état des obstacles, ne le modifie pas.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createPorteuse, randomLook, type AnimationBank, type CharacterBase, type PorteuseView } from '../../assets/characters';
import { mulberry32 } from '../../core/rng';
import type { Obstacles } from '../../game/obstacles';
import { ZemSystem } from '../../entities/zem';
import { HALF } from '../grid';
import { PUSHY_RADIUS } from '../../entities/vendeuse';

const VISIBLE = 32;

function colored(g: THREE.BufferGeometry, c: THREE.ColorRepresentation): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const col = new THREE.Color(c);
  const n = geo.getAttribute('position').count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  geo.deleteAttribute('uv');
  return geo;
}

/** Zem : moto + conducteur en chemise jaune (tenue des zémidjans), construit en code. Avant = +z. */
function zemGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const wheel = (z: number): void => {
    parts.push(colored(new THREE.TorusGeometry(0.27, 0.08, 8, 16).rotateY(Math.PI / 2).translate(0, 0.33, z), '#1a1a1a'));
    parts.push(colored(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 8).rotateZ(Math.PI / 2).translate(0, 0.33, z), '#adb5bd'));
  };
  wheel(0.62);
  wheel(-0.6);
  parts.push(colored(new THREE.BoxGeometry(0.28, 0.3, 0.9).translate(0, 0.62, 0), '#c92a2a'));
  parts.push(colored(new THREE.BoxGeometry(0.3, 0.12, 0.7).translate(0, 0.83, -0.2), '#212529'));
  parts.push(colored(new THREE.BoxGeometry(0.22, 0.4, 0.2).translate(0, 0.82, 0.55), '#c92a2a'));
  parts.push(colored(new THREE.BoxGeometry(0.75, 0.04, 0.04).translate(0, 1.05, 0.55), '#343a40'));
  parts.push(colored(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10).rotateX(Math.PI / 2).translate(0, 0.9, 0.67), '#fff3bf'));
  // Conducteur.
  parts.push(colored(new THREE.BoxGeometry(0.2, 0.18, 0.5).translate(-0.17, 0.95, -0.05), '#2b2f6b'));
  parts.push(colored(new THREE.BoxGeometry(0.2, 0.18, 0.5).translate(0.17, 0.95, -0.05), '#2b2f6b'));
  parts.push(colored(new THREE.BoxGeometry(0.46, 0.62, 0.3).translate(0, 1.35, -0.2), '#fcc419'));
  parts.push(colored(new THREE.BoxGeometry(0.12, 0.45, 0.12).rotateX(-0.9).translate(-0.25, 1.32, 0.12), '#fcc419'));
  parts.push(colored(new THREE.BoxGeometry(0.12, 0.45, 0.12).rotateX(-0.9).translate(0.25, 1.32, 0.12), '#fcc419'));
  parts.push(colored(new THREE.SphereGeometry(0.15, 12, 8).translate(0, 1.82, -0.15), '#5c3a24'));
  parts.push(colored(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI / 1.8).translate(0, 1.85, -0.16), '#2f9e44'));
  return mergeGeometries(parts)!;
}

function arrowGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.9);
  s.lineTo(0.7, 0.1);
  s.lineTo(0.3, 0.1);
  s.lineTo(0.3, -0.8);
  s.lineTo(-0.3, -0.8);
  s.lineTo(-0.3, 0.1);
  s.lineTo(-0.7, 0.1);
  s.closePath();
  // Pointe vers +z une fois couchée au sol.
  return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2).rotateY(Math.PI);
}

export interface HazardsView {
  group: THREE.Group;
  update(dt: number, koffi: THREE.Vector3, night: number): void;
  /** Positions monde des têtes des vendeuses insistantes (pour les bulles). */
  vendeuseHeads(): THREE.Vector3[];
  dispose(): void;
}

export function buildHazards(o: Obstacles, bases: CharacterBase[], bank: AnimationBank, seed: number): HazardsView {
  const group = new THREE.Group();
  const own: { dispose(): void }[] = [];

  // Flaques : disques irréguliers, très lisses, qui reflètent le ciel et les lumières.
  const pudGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  {
    const p = pudGeo.getAttribute('position');
    for (let i = 1; i < p.count; i++) {
      const k = 0.8 + Math.sin(i * 2.7) * 0.12 + Math.cos(i * 1.3) * 0.08;
      p.setXYZ(i, p.getX(i) * k, 0, p.getZ(i) * k);
    }
  }
  const pudMat = new THREE.MeshStandardMaterial({ color: '#2f3036', roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.88 });
  const puddles = new THREE.InstancedMesh(pudGeo, pudMat, Math.max(1, o.puddles.length));
  const m4 = new THREE.Matrix4();
  o.puddles.forEach((p, i) => puddles.setMatrixAt(i, m4.compose(new THREE.Vector3(p.x, 0.025, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i), new THREE.Vector3(p.r, 1, p.r * (0.8 + (i % 3) * 0.15)))));
  puddles.count = o.puddles.length;
  puddles.receiveShadow = true;
  group.add(puddles);
  own.push(pudGeo, pudMat);

  // Cercles orange autour des vendeuses insistantes.
  const ringGeo = new THREE.RingGeometry(PUSHY_RADIUS - 0.12, PUSHY_RADIUS, 48, 1).rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ff922b', transparent: true, opacity: 0.55, depthWrite: false });
  const rings = new THREE.InstancedMesh(ringGeo, ringMat, Math.max(1, o.vendeuses.list.length));
  o.vendeuses.list.forEach((v, i) => rings.setMatrixAt(i, m4.makeTranslation(v.x, 0.04, v.z)));
  rings.count = o.vendeuses.list.length;
  rings.renderOrder = 3;
  group.add(rings);
  own.push(ringGeo, ringMat);

  // Zems et flèches d'alerte sur leur voie.
  const zemGeo = zemGeometry();
  const zemMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  // Phare : halo additif et faisceau au sol, visibles la nuit.
  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.04, 0.7, -2.2, 0.04, 9, 2.2, 0.04, 9], 3));
  beamGeo.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 0.85, 0, 0, 0, 0, 0, 0], 3));
  const beamMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, color: '#fff4c2', blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 });
  own.push(glowTex, beamGeo, beamMat, glowMat);
  const zemMeshes = o.zems.zems.map(() => {
    const m = new THREE.Mesh(zemGeo, zemMat);
    m.castShadow = true;
    m.visible = false;
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(0, 0.9, 0.75);
    glow.scale.setScalar(1.6);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    m.add(glow, beam);
    group.add(m);
    return m;
  });
  const arrowsPer = 20;
  const arrowGeo = arrowGeometry();
  const arrowMat = new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.85, depthWrite: false, fog: false });
  const arrows = new THREE.InstancedMesh(arrowGeo, arrowMat, o.zems.zems.length * arrowsPer);
  arrows.count = 0;
  arrows.frustumCulled = false;
  arrows.renderOrder = 3;
  group.add(arrows);
  own.push(zemGeo, zemMat, arrowGeo, arrowMat);

  // Porteuses (variantes féminines de préférence).
  const rng = mulberry32(seed ^ 0xbab);
  const female = [0, 1, 2, 5, 6, 7].filter((i) => i < bases.length);
  const porteuses: PorteuseView[] = o.porteuses.list.map(() => {
    const v = createPorteuse(bases[rng.pick(female)], bank, randomLook(rng));
    group.add(v.object);
    return v;
  });

  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const pv = new THREE.Vector3();
  let t = 0;

  return {
    group,
    update(dt, k, night) {
      t += dt;
      glowMat.opacity = 0.25 + night * 0.75;
      beamMat.opacity = night * 0.8;
      // Zems et alertes.
      let n = 0;
      o.zems.zems.forEach((z, i) => {
        const mesh = zemMeshes[i];
        const pos = ZemSystem.pos(z);
        mesh.visible = z.state === 'ride';
        const rot = z.artery.axis === 'x' ? (z.dir > 0 ? 0 : Math.PI) : z.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        if (mesh.visible) {
          mesh.position.set(pos.x, 0, pos.z);
          mesh.rotation.set(0, rot, Math.sin(t * 20) * 0.02);
        }
        if (z.state === 'warn' || z.state === 'ride') {
          // Flèches devant le zem, le long de toute la voie restante, qui clignotent.
          q.setFromAxisAngle(up, rot);
          for (let a = 0; a < arrowsPer; a++) {
            const s = -z.dir * (HALF - 3) + z.dir * a * 4;
            if (z.state === 'ride' && (s - z.s) * z.dir < 2) continue;
            const x = z.artery.axis === 'x' ? z.lane : s;
            const zz = z.artery.axis === 'x' ? s : z.lane;
            arrows.setMatrixAt(n++, m4.compose(pv.set(x, 0.05, zz), q, one));
          }
        }
      });
      arrows.count = n;
      arrows.instanceMatrix.needsUpdate = true;
      arrowMat.opacity = 0.55 + Math.sin(t * 14) * 0.35;
      // Porteuses : visibles et animées seulement près de Koffi.
      o.porteuses.list.forEach((p, i) => {
        const v = porteuses[i];
        const near = Math.hypot(p.x - k.x, p.z - k.z) < VISIBLE;
        v.object.visible = near;
        if (!near) return;
        v.object.position.set(p.x, 0, p.z);
        v.object.rotation.y = p.heading;
        v.setDropped(p.dropped > 0);
        v.update(dt, p.dropped > 0 ? 0 : 0.9);
      });
      ringMat.opacity = 0.4 + Math.sin(t * 4) * 0.15;
    },
    vendeuseHeads() {
      return o.vendeuses.list.map((v) => new THREE.Vector3(v.x, 2.2, v.z));
    },
    dispose() {
      for (const d of own) d.dispose();
      puddles.dispose();
      rings.dispose();
      arrows.dispose();
      for (const p of porteuses)
        p.object.traverse((x) => {
          const sm = x as THREE.SkinnedMesh;
          if (sm.isSkinnedMesh) sm.geometry.dispose();
        });
    },
  };
}
