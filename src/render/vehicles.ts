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

export function zemGeometry(body = '#b0141e', shirt = '#f5c518'): THREE.BufferGeometry {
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
