// Véhicules construits en code : zem (moto-taxi + conducteur). Couleurs par sommet, 1 draw call.
// Avant = +z, roues au sol (y = 0).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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

/** Tube le long d'une courbe (cadre, échappement, guidon, membres). */
function tube(points: [number, number, number][], r: number, color: string, seg = 12): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return paint(new THREE.TubeGeometry(curve, seg, r, 8, false), color);
}

/** Roue à rayons : pneu, jante, moyeu et 8 rayons. */
function wheel(z: number, parts: THREE.BufferGeometry[]): void {
  const R = 0.3;
  parts.push(paint(new THREE.TorusGeometry(R, 0.065, 10, 28).rotateY(Math.PI / 2).translate(0, R + 0.02, z), '#161616'));
  parts.push(paint(new THREE.TorusGeometry(R - 0.07, 0.018, 6, 28).rotateY(Math.PI / 2).translate(0, R + 0.02, z), '#c8ccd2'));
  parts.push(paint(new THREE.CylinderGeometry(0.05, 0.05, 0.13, 12).rotateZ(Math.PI / 2).translate(0, R + 0.02, z), '#9aa0a6'));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI;
    parts.push(paint(new THREE.CylinderGeometry(0.006, 0.006, (R - 0.07) * 2, 4).rotateX(a).translate(0, R + 0.02, z), '#d0d4da'));
  }
}

/** Zem (moto) ; rider = false pour la moto de Koffi, sans conducteur. */
export function zemGeometry(body = '#b0141e', shirt = '#f5c518', rider = true): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  wheel(0.66, parts);
  wheel(-0.62, parts);

  // Garde-boues (portions de tore).
  parts.push(paint(new THREE.TorusGeometry(0.36, 0.06, 6, 16, Math.PI * 0.75).scale(1, 1, 0.9).rotateY(Math.PI / 2).rotateX(-Math.PI * 0.05).translate(0, 0.33, 0.66), body));
  parts.push(paint(new THREE.TorusGeometry(0.37, 0.06, 6, 16, Math.PI * 0.7).rotateY(Math.PI / 2).rotateX(Math.PI * 0.3).translate(0, 0.33, -0.62), body));

  // Fourche, cadre, moteur.
  for (const s of [-1, 1]) parts.push(tube([[s * 0.07, 0.33, 0.66], [s * 0.07, 0.75, 0.5], [s * 0.06, 1.0, 0.42]], 0.022, '#c8ccd2', 6));
  parts.push(tube([[0, 1.0, 0.42], [0, 0.78, 0.2], [0, 0.48, -0.05], [0, 0.35, -0.62]], 0.035, '#2b2b2b', 10));
  parts.push(paint(new THREE.BoxGeometry(0.24, 0.24, 0.34).translate(0, 0.42, 0.05), '#3a3d42'));
  parts.push(paint(new THREE.CylinderGeometry(0.1, 0.1, 0.26, 12).rotateZ(Math.PI / 2).translate(0, 0.38, 0.08), '#6c7178'));

  // Réservoir galbé (ovoïde) et selle rembourrée.
  const tank = new THREE.SphereGeometry(0.17, 16, 10);
  tank.scale(0.85, 0.7, 1.55).rotateX(0.18).translate(0, 0.83, 0.24);
  parts.push(paint(tank, body));
  parts.push(paint(new THREE.CapsuleGeometry(0.12, 0.55, 4, 10).rotateX(Math.PI / 2 - 0.06).scale(1, 0.55, 1).translate(0, 0.84, -0.3), '#1b1b1b'));
  // Porte-bagages arrière.
  parts.push(paint(new THREE.BoxGeometry(0.26, 0.03, 0.26).translate(0, 0.8, -0.78), '#2b2b2b'));
  // Capot latéral.
  for (const s of [-1, 1]) parts.push(paint(new THREE.BoxGeometry(0.03, 0.16, 0.32).translate(s * 0.12, 0.66, -0.25), body));

  // Échappement chromé.
  parts.push(tube([[0.12, 0.38, 0.1], [0.17, 0.3, -0.15], [0.18, 0.4, -0.55], [0.18, 0.45, -0.78]], 0.035, '#c8ccd2', 10));
  parts.push(paint(new THREE.CylinderGeometry(0.05, 0.045, 0.22, 10).rotateX(Math.PI / 2 - 0.1).translate(0.18, 0.45, -0.72), '#aeb4ba'));

  // Phare, compteur, guidon, rétroviseurs, feu arrière.
  parts.push(paint(new THREE.CylinderGeometry(0.085, 0.07, 0.08, 14).rotateX(Math.PI / 2).translate(0, 0.98, 0.52), '#2b2b2b'));
  parts.push(paint(new THREE.CircleGeometry(0.07, 14).translate(0, 0.98, 0.565), '#fff6cc'));
  parts.push(tube([[-0.32, 1.1, 0.32], [-0.15, 1.06, 0.4], [0.15, 1.06, 0.4], [0.32, 1.1, 0.32]], 0.016, '#2b2b2b', 10));
  for (const s of [-1, 1]) {
    parts.push(tube([[s * 0.2, 1.06, 0.38], [s * 0.24, 1.28, 0.36]], 0.008, '#2b2b2b', 3));
    parts.push(paint(new THREE.SphereGeometry(0.045, 8, 6).scale(1.3, 1, 0.4).translate(s * 0.25, 1.3, 0.36), '#9aa0a6'));
  }
  parts.push(paint(new THREE.BoxGeometry(0.12, 0.05, 0.03).translate(0, 0.78, -0.92), '#ff2d2d'));

  if (!rider) return mergeGeometries(parts)!;

  // Conducteur assis : jambes pliées, buste penché, bras vers le guidon, casque.
  const pants = '#2f2f45';
  const skin = '#5c3a24';
  for (const s of [-1, 1]) {
    parts.push(tube([[s * 0.13, 0.92, -0.25], [s * 0.17, 0.82, 0.08], [s * 0.18, 0.5, 0.12], [s * 0.2, 0.42, 0.2]], 0.07, pants, 10));
    parts.push(paint(new THREE.BoxGeometry(0.1, 0.08, 0.22).translate(s * 0.2, 0.38, 0.26), '#1f1f1f'));
  }
  const torso = new THREE.CapsuleGeometry(0.19, 0.38, 4, 12);
  torso.scale(1.1, 1, 0.75).rotateX(0.32).translate(0, 1.25, -0.18);
  parts.push(paint(torso, shirt));
  // Chasuble jaune des zémidjans, un ton plus soutenu que les manches.
  const vest = new THREE.CapsuleGeometry(0.2, 0.2, 4, 12);
  vest.scale(1.12, 1, 0.78).rotateX(0.32).translate(0, 1.2, -0.18);
  parts.push(paint(vest, '#e0a800'));
  for (const s of [-1, 1]) {
    parts.push(tube([[s * 0.24, 1.42, -0.12], [s * 0.3, 1.25, 0.12], [s * 0.3, 1.12, 0.32]], 0.055, shirt, 8));
    parts.push(paint(new THREE.SphereGeometry(0.05, 8, 6).translate(s * 0.3, 1.1, 0.35), skin));
  }
  parts.push(paint(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10).translate(0, 1.6, -0.08), skin));
  parts.push(paint(new THREE.SphereGeometry(0.13, 14, 10).scale(1, 1.1, 1.05).translate(0, 1.73, -0.05), skin));
  const helmet = new THREE.SphereGeometry(0.155, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
  helmet.translate(0, 1.76, -0.06);
  parts.push(paint(helmet, '#f1f3f5'));
  parts.push(paint(new THREE.BoxGeometry(0.22, 0.02, 0.1).rotateX(0.2).translate(0, 1.8, 0.1), '#1f1f1f'));

  return mergeGeometries(parts)!;
}

// ---------- Voiture ----------
// Attributs : color (couleur de base), aTint (1 = carrosserie, prend la teinte de l'instance),
// aGlow (1 = phare, 2 = feu arrière : s'allument la nuit).

function carPart(g: THREE.BufferGeometry, color: string, tint: number, glow: number, out: THREE.BufferGeometry[]): void {
  const geo = paint(g, color);
  const n = geo.getAttribute('position').count;
  geo.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(tint), 1));
  geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1));
  out.push(geo);
}

/** Profil latéral (z, y) extrudé sur la largeur, avec chanfrein : carrosserie arrondie. */
function profile(points: [number, number][], width: number, bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 4 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2); // x du profil -> z monde
  g.computeVertexNormals();
  return g;
}

export type CarKind = 'berline' | 'minibus';

/** Voiture en code, avant = +z. Berline (4,2 m) ou minibus (4,8 m, plus haut). */
export function carGeometry(kind: CarKind = 'berline'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bus = kind === 'minibus';
  const L = bus ? 2.4 : 2.1;
  const W = bus ? 1.86 : 1.78;
  // Caisse basse : capot qui descend vers l'avant, coffre à l'arrière.
  const body: [number, number][] = bus
    ? [[-L, 0.32], [L, 0.32], [L, 0.8], [L - 0.25, 1.0], [-L, 1.0]]
    : [[-L, 0.32], [L, 0.32], [L, 0.72], [L - 0.18, 0.86], [0.95, 0.96], [-1.55, 0.98], [-L + 0.05, 0.92], [-L, 0.7]];
  carPart(profile(body, W, 0.08), '#ffffff', 1, 0, parts);
  // Habitacle vitré.
  const cabin: [number, number][] = bus
    ? [[L - 0.3, 0.98], [L - 0.95, 1.9], [-L + 0.05, 1.9], [-L + 0.05, 0.98]]
    : [[0.95, 0.94], [0.28, 1.42], [-1.0, 1.44], [-1.6, 0.96]];
  carPart(profile(cabin, W - 0.14, 0.05), '#1d2a36', 0, 0, parts);
  // Toit et montants peints comme la caisse.
  if (bus) {
    carPart(new THREE.BoxGeometry(W - 0.08, 0.08, 2 * L - 1.0).translate(0, 1.93, -0.45), '#ffffff', 1, 0, parts);
    for (const z of [-0.6, 0.6]) carPart(new THREE.BoxGeometry(W - 0.1, 0.9, 0.1).translate(0, 1.45, z), '#ffffff', 1, 0, parts);
    carPart(new THREE.BoxGeometry(W - 0.1, 0.06, 0.06).translate(0, 1.97, -0.4).scale(1, 1, 1), '#2b2b2b', 0, 0, parts);
    // Galerie de toit chargée de sacs.
    carPart(new THREE.BoxGeometry(W - 0.4, 0.3, 1.3).translate(0, 2.13, -0.6), '#5b6f8f', 0, 0, parts);
  } else {
    carPart(new THREE.BoxGeometry(W - 0.18, 0.06, 1.15).translate(0, 1.45, -0.36), '#ffffff', 1, 0, parts);
    carPart(new THREE.BoxGeometry(W - 0.12, 0.5, 0.08).translate(0, 1.2, -0.32), '#ffffff', 1, 0, parts);
  }
  // Pare-chocs, calandre, plaques.
  carPart(new THREE.BoxGeometry(W + 0.04, 0.18, 0.14).translate(0, 0.42, L + 0.02), '#2b2d31', 0, 0, parts);
  carPart(new THREE.BoxGeometry(W + 0.04, 0.18, 0.14).translate(0, 0.42, -L - 0.02), '#2b2d31', 0, 0, parts);
  carPart(new THREE.BoxGeometry(0.9, 0.16, 0.04).translate(0, 0.64, L + 0.01), '#15171a', 0, 0, parts);
  carPart(new THREE.BoxGeometry(0.46, 0.13, 0.03).translate(0, 0.44, L + 0.1), '#f1f3f5', 0, 0, parts);
  carPart(new THREE.BoxGeometry(0.46, 0.13, 0.03).translate(0, 0.6, -L - 0.05), '#f8d24a', 0, 0, parts);
  // Phares et feux.
  for (const s of [-1, 1]) {
    carPart(new THREE.BoxGeometry(0.34, 0.13, 0.05).translate(s * (W / 2 - 0.26), bus ? 0.72 : 0.66, L + 0.01), '#fff8e0', 0, 1, parts);
    carPart(new THREE.BoxGeometry(0.3, 0.14, 0.05).translate(s * (W / 2 - 0.22), bus ? 0.82 : 0.76, -L - 0.01), '#b3121b', 0, 2, parts);
    // Rétroviseurs.
    carPart(new THREE.BoxGeometry(0.16, 0.12, 0.08).translate(s * (W / 2 + 0.06), bus ? 1.15 : 1.0, bus ? L - 0.6 : 0.8), '#ffffff', 1, 0, parts);
    // Poignées et bas de caisse.
    carPart(new THREE.BoxGeometry(0.03, 0.12, 2 * L - 1.2).translate(s * (W / 2 + 0.005), 0.4, 0), '#2b2d31', 0, 0, parts);
    for (const z of [0.35, -0.75]) carPart(new THREE.BoxGeometry(0.03, 0.04, 0.18).translate(s * (W / 2 + 0.01), 0.86, z), '#c8ccd2', 0, 0, parts);
  }
  // Roues : pneu, jante claire, passage de roue sombre.
  const wz = bus ? 1.55 : 1.32;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      carPart(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18).rotateZ(Math.PI / 2).translate(sx * (W / 2 - 0.1), 0.34, sz * wz), '#151515', 0, 0, parts);
      carPart(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 12).rotateZ(Math.PI / 2).translate(sx * (W / 2 - 0.09), 0.34, sz * wz), '#b8bec6', 0, 0, parts);
    }
  const geo = mergeGeometries(parts)!;
  geo.computeBoundingSphere();
  return geo;
}

/** Matériau des voitures : teinte d'instance sur la carrosserie seule, phares allumés la nuit. */
export function carMaterial(night: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.25 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uNight = night;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTint;\nattribute float aGlow;\nvarying float vGlow;')
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        // La teinte d'instance ne s'applique qu'à la carrosserie (aTint = 1).
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb, aTint);
        #endif
        vGlow = aGlow;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vGlow;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (vGlow > 0.5) totalEmissiveRadiance += (vGlow > 1.5 ? vec3(1.0, 0.08, 0.05) * (0.5 + uNight) : vec3(1.0, 0.95, 0.8) * uNight * 2.5);`,
      );
  };
  return mat;
}

/** Points d'appui du pilote (repère du véhicule, avant = +z). */
export interface RiderPose {
  seat: THREE.Vector3;
  grip: THREE.Vector3;
  /** Pédalier (vélo) ou repose-pieds (moto). */
  feet: THREE.Vector3;
  pedal: boolean;
}

export const BIKE_POSE: RiderPose = { seat: new THREE.Vector3(0, 0.98, -0.3), grip: new THREE.Vector3(0.27, 1.08, 0.36), feet: new THREE.Vector3(0.12, 0.32, 0.02), pedal: true };
export const MOTO_POSE: RiderPose = { seat: new THREE.Vector3(0, 0.88, -0.28), grip: new THREE.Vector3(0.3, 1.1, 0.32), feet: new THREE.Vector3(0.2, 0.42, 0.18), pedal: false };

/** Vélo de livreur : cadre bleu, panier avant, porte-bagages, pédalier. */
export function bicycleGeometry(frame = '#1c7ed6'): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const z of [0.55, -0.55]) {
    parts.push(paint(new THREE.TorusGeometry(0.33, 0.03, 8, 28).rotateY(Math.PI / 2).translate(0, 0.34, z), '#161616'));
    parts.push(paint(new THREE.TorusGeometry(0.3, 0.01, 4, 28).rotateY(Math.PI / 2).translate(0, 0.34, z), '#c8ccd2'));
    for (let k = 0; k < 6; k++) parts.push(paint(new THREE.CylinderGeometry(0.004, 0.004, 0.6, 3).rotateX((k / 6) * Math.PI).translate(0, 0.34, z), '#d0d4da'));
    parts.push(paint(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8).rotateZ(Math.PI / 2).translate(0, 0.34, z), '#9aa0a6'));
  }
  // Cadre en losange.
  const P = {
    bb: [0, 0.34, 0] as [number, number, number],
    seat: [0, 0.9, -0.22] as [number, number, number],
    head: [0, 0.88, 0.4] as [number, number, number],
    rear: [0, 0.34, -0.55] as [number, number, number],
    front: [0, 0.34, 0.55] as [number, number, number],
  };
  parts.push(tube([P.bb, P.seat], 0.022, frame, 2));
  parts.push(tube([P.bb, P.head], 0.024, frame, 2));
  parts.push(tube([P.seat, P.head], 0.02, frame, 2));
  for (const sx of [-0.05, 0.05]) {
    parts.push(tube([[sx, 0.34, 0], [sx, 0.34, -0.55]], 0.012, frame, 2));
    parts.push(tube([[sx, 0.9, -0.22], [sx, 0.34, -0.55]], 0.012, frame, 2));
    parts.push(tube([[sx, 0.88, 0.4], [sx, 0.34, 0.55]], 0.014, '#c8ccd2', 2));
  }
  // Selle, tige, guidon.
  parts.push(tube([P.seat, [0, 0.98, -0.26]], 0.014, '#c8ccd2', 2));
  parts.push(paint(new THREE.CapsuleGeometry(0.07, 0.14, 3, 8).rotateX(Math.PI / 2).scale(1, 0.5, 1).translate(0, 1.0, -0.28), '#1b1b1b'));
  parts.push(tube([[0, 0.88, 0.4], [0, 1.04, 0.38]], 0.016, '#c8ccd2', 2));
  parts.push(tube([[-0.3, 1.08, 0.32], [-0.15, 1.05, 0.38], [0.15, 1.05, 0.38], [0.3, 1.08, 0.32]], 0.014, '#2b2b2b', 8));
  // Pédalier et pédales.
  parts.push(paint(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 14).rotateZ(Math.PI / 2).translate(0.06, 0.34, 0), '#9aa0a6'));
  for (const s of [-1, 1]) parts.push(paint(new THREE.BoxGeometry(0.09, 0.02, 0.06).translate(s * 0.13, 0.34 + s * 0.12, s * 0.06), '#2b2b2b'));
  // Panier avant en osier et porte-bagages.
  parts.push(paint(new THREE.BoxGeometry(0.34, 0.2, 0.26).translate(0, 0.98, 0.62), '#c08457'));
  parts.push(paint(new THREE.BoxGeometry(0.3, 0.02, 0.36).translate(0, 0.72, -0.5), '#2b2b2b'));
  // Garde-boues.
  for (const z of [0.55, -0.55]) parts.push(paint(new THREE.TorusGeometry(0.37, 0.02, 4, 16, Math.PI * 0.6).rotateY(Math.PI / 2).rotateX(z > 0 ? -0.2 : 0.9).translate(0, 0.34, z), frame));
  return mergeGeometries(parts)!;
}
