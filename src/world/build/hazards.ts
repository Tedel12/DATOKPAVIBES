// Rendu des obstacles : flaques, cercles des vendeuses insistantes, zems et leurs flèches d'alerte,
// porteuses. Lit l'état des obstacles, ne le modifie pas.
import * as THREE from 'three';
import { zemGeometry } from '../../render/vehicles';
import { createPorteuse, randomLook, type AnimationBank, type CharacterBase, type PorteuseView } from '../../assets/characters';
import { mulberry32 } from '../../core/rng';
import type { Obstacles } from '../../game/obstacles';
import { ZemSystem } from '../../entities/zem';
import { MHALF } from '../grid';
import { PUSHY_RADIUS } from '../../entities/vendeuse';

const VISIBLE = 32;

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
  /** Bassines de fruits de Benin3D sur la tête des porteuses, une fois chargées. */
  setBasins(models: THREE.Object3D[]): void;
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
  // Reflet simple la nuit : le rayon réfléchi touche un « plafond » d'ampoules à 3 m (motif périodique),
  // plus un léger bleu nuit. Aucune vraie lumière.
  const uPudNight = { value: 0 };
  pudMat.onBeforeCompile = (sh) => {
    sh.uniforms.uPudNight = uPudNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPudW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPudW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPudW;\nuniform float uPudNight;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  vec3 pudRd = reflect(normalize(vPudW - cameraPosition), vec3(0.0, 1.0, 0.0));
  vec2 pudSp = vPudW.xz + pudRd.xz / max(pudRd.y, 0.08) * 3.0;
  float pudB = pow(max(0.0, sin(pudSp.x * 1.57) * sin(pudSp.y * 1.57)), 10.0);
  float pudRip = 0.85 + 0.15 * sin(vPudW.x * 9.0 + vPudW.z * 7.0);
  totalEmissiveRadiance += uPudNight * (vec3(1.0, 0.72, 0.38) * pudB * 1.8 * pudRip + vec3(0.05, 0.07, 0.14));`,
      );
  };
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
  const arrowsPer = 27;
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
  const female = bases.map((b, i) => (b.sex === 'f' ? i : -1)).filter((i) => i >= 0);
  const porteuses: PorteuseView[] = o.porteuses.list.map(() => {
    const v = createPorteuse(bases[female.length ? rng.pick(female) : 0], bank, randomLook(rng, 'f'));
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
      uPudNight.value = night;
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
            const s = -z.dir * (MHALF - 5) + z.dir * a * 4;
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
    setBasins(models) {
      if (models.length) porteuses.forEach((p, i) => p.setBasin(models[i % models.length]));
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
