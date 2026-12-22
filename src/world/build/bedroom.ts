// Chambre de Koffi (début de partie) : pièce fermée construite en code, meublée avec les modèles Mint (CC0).
// Placée sous le sol de la ville, elle n'est visible que pendant l'intro. Aucune vraie lumière ajoutée :
// les matériaux ont un léger émissif (lumière d'une ampoule et du couchant par la fenêtre).
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

const W = 4.4; // largeur (x)
const D = 4; // profondeur (z)
const H = 2.7;

export interface BedroomView {
  group: THREE.Group;
  /** Où Koffi est assis (local), et son cap. */
  seat: THREE.Vector3;
  seatHeading: number;
  /** Seuil de la porte (local). */
  door: THREE.Vector3;
  /** Caméra fixe (local) et point visé. */
  cam: THREE.Vector3;
  look: THREE.Vector3;
  update(t: number): void;
  dispose(): void;
}

/** Carrelage beige à joints, dessiné sur un canvas. */
function tileTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const l = 78 + ((x * 7 + y * 13) % 5) * 2;
      g.fillStyle = `hsl(34, 30%, ${l}%)`;
      g.fillRect(x * 64, y * 64, 64, 64);
      // Petites taches d'usure.
      g.fillStyle = 'rgba(120, 90, 60, 0.08)';
      for (let k = 0; k < 6; k++) g.fillRect(x * 64 + ((k * 37 + y * 11) % 56), y * 64 + ((k * 23 + x * 17) % 56), 6, 4);
    }
  g.strokeStyle = 'rgba(90, 70, 50, 0.5)';
  g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    g.beginPath();
    g.moveTo(i * 64, 0);
    g.lineTo(i * 64, 256);
    g.moveTo(0, i * 64);
    g.lineTo(256, i * 64);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(W / 1.2, D / 1.2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Pagne à motifs (rideau, couverture). */
function pagneTexture(a: string, b: string, c2: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = a;
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const cx = x * 32 + 16;
      const cy = y * 32 + 16;
      g.fillStyle = b;
      g.beginPath();
      g.arc(cx, cy, 12, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = c2;
      g.beginPath();
      g.arc(cx, cy, 5, 0, Math.PI * 2);
      g.fill();
      g.fillRect(cx - 16, cy + 14, 32, 3);
    }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Affiche de foot au mur. */
function posterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 180;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 180);
  grad.addColorStop(0, '#1e8f4e');
  grad.addColorStop(0.5, '#f2c200');
  grad.addColorStop(1, '#d6202a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 180);
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(64, 80, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#222';
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    g.beginPath();
    g.arc(64 + Math.cos(a) * 18, 80 + Math.sin(a) * 18, 6, 0, Math.PI * 2);
    g.fill();
  }
  g.font = 'bold 22px sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#fff';
  g.fillText('ÉCUREUILS', 64, 150);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildBedroom(props: GLTF, plaster: THREE.Texture): BedroomView {
  const group = new THREE.Group();
  group.visible = false;
  const own: { dispose(): void }[] = [];
  const mat = (o: THREE.MeshStandardMaterialParameters, glow = 0.22): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
    // Lumière d'appoint « cuite » : la pièce reste lisible sans lampe réelle.
    m.emissive = new THREE.Color(o.color ?? '#ffffff').multiplyScalar(glow);
    if (o.map) m.emissiveMap = o.map;
    own.push(m);
    return m;
  };
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const g = new THREE.BoxGeometry(w, h, d);
    own.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  // ---------- Pièce ----------
  const tiles = tileTexture();
  own.push(tiles);
  box(W, 0.05, D, mat({ map: tiles, roughness: 0.6 }, 0.18), 0, -0.025, 0);
  const wallTex = plaster.clone();
  wallTex.repeat.set(2, 1.2);
  wallTex.needsUpdate = true;
  own.push(wallTex);
  const wall = mat({ map: wallTex, color: '#a9cfe0' }, 0.28);
  const low = mat({ color: '#3f6f8a' }, 0.2); // soubassement peint plus foncé
  box(W, H, 0.1, wall, 0, H / 2, -D / 2 - 0.05); // fond
  box(0.1, H, D, wall, -W / 2 - 0.05, H / 2, 0); // gauche
  box(W, H, 0.1, wall, 0, H / 2, D / 2 + 0.05); // devant (derrière la caméra)
  // Mur droit avec la porte (z de 0,6 à 1,5).
  box(0.1, H, 2.6, wall, W / 2 + 0.05, H / 2, -0.7);
  box(0.1, H, 0.5, wall, W / 2 + 0.05, H / 2, 1.75);
  box(0.1, 0.6, 0.9, wall, W / 2 + 0.05, H - 0.3, 1.05);
  box(W, 0.8, 0.02, low, 0, 0.4, -D / 2 + 0.01);
  box(0.02, 0.8, D, low, -W / 2 + 0.01, 0.4, 0);
  box(W + 0.2, 0.08, D + 0.2, mat({ color: '#e9e4da' }, 0.3), 0, H + 0.04, 0); // plafond
  // Porte en bois entrouverte, lumière du dehors dans l'encadrement.
  const doorMat = mat({ color: '#7a4a28', roughness: 0.8 }, 0.15);
  const doorLeaf = box(0.05, 2.05, 0.88, doorMat, 0, 1.025, 0.44);
  const hinge = new THREE.Group();
  hinge.position.set(W / 2 + 0.02, 0, 0.61);
  hinge.add(doorLeaf);
  hinge.rotation.y = -0.5;
  group.add(hinge);
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.1), new THREE.MeshBasicMaterial({ color: '#ffcf8a' }));
  own.push(outside.geometry, outside.material);
  outside.position.set(W / 2 + 0.11, 1.05, 1.05);
  outside.rotation.y = -Math.PI / 2;
  group.add(outside);

  // Fenêtre au couchant (fond), rideau en pagne.
  const sunset = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 0.9),
    new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'varying vec2 vUv; void main(){ vec3 c = mix(vec3(1.0, 0.55, 0.25), vec3(0.45, 0.55, 0.85), smoothstep(0.2, 1.0, vUv.y)); float roofs = step(vUv.y, 0.22 + 0.05 * step(0.5, fract(vUv.x * 3.0))); c = mix(c, vec3(0.25, 0.18, 0.2), roofs); gl_FragColor = vec4(c, 1.0); }',
    }),
  );
  own.push(sunset.geometry, sunset.material as THREE.Material);
  sunset.position.set(0.9, 1.55, -D / 2 + 0.005);
  group.add(sunset);
  const frame = mat({ color: '#5b3a22' }, 0.15);
  box(1.2, 0.06, 0.06, frame, 0.9, 1.1, -D / 2 + 0.03);
  box(1.2, 0.06, 0.06, frame, 0.9, 2.0, -D / 2 + 0.03);
  box(0.04, 0.9, 0.04, frame, 0.9, 1.55, -D / 2 + 0.03);
  for (const i of [0, 1, 2, 3]) box(1.1, 0.02, 0.02, mat({ color: '#444' }, 0.1), 0.9, 1.22 + i * 0.22, -D / 2 + 0.05); // barreaux
  const curtainTex = pagneTexture('#e85d04', '#1d3fa6', '#ffd23f');
  own.push(curtainTex);
  const curtain = box(0.5, 1.15, 0.02, mat({ map: curtainTex, side: THREE.DoubleSide }, 0.3), 0.18, 1.5, -D / 2 + 0.08);
  curtain.rotation.y = 0.1;
  box(1.5, 0.03, 0.03, mat({ color: '#888' }, 0.2), 0.9, 2.12, -D / 2 + 0.1);

  // Affiche de foot et calendrier.
  const posterTex = posterTexture();
  own.push(posterTex);
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), mat({ map: posterTex }, 0.35));
  own.push(poster.geometry);
  poster.position.set(-W / 2 + 0.01, 1.65, 0.9);
  poster.rotation.y = Math.PI / 2;
  group.add(poster);

  // ---------- Meubles Mint ----------
  const pick = (name: string, paint?: string): THREE.Object3D | null => {
    const src = props.scene.getObjectByName(name);
    if (!src) return null;
    const o = src.clone();
    o.position.set(0, 0, 0);
    o.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(o);
    const holder = new THREE.Group();
    o.position.y = -b.min.y;
    holder.add(o);
    // Un peu d'émissif sur les meubles aussi (même éclairage d'appoint que les murs).
    o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src2 = mesh.material as THREE.MeshStandardMaterial;
      const mm = src2.clone();
      // Pas de reflets métalliques (l'environnement de la ville n'a rien à faire dans la chambre).
      mm.metalness = 0;
      mm.roughness = Math.max(0.7, mm.roughness);
      mm.envMapIntensity = 0;
      if (paint) {
        // Texture trop bruitée après simplification : peinture unie.
        mm.map = null;
        mm.color.set(paint);
      }
      mm.emissive = new THREE.Color(paint ?? '#ffffff').multiplyScalar(0.12);
      mm.emissiveMap = mm.map;
      own.push(mm);
      mesh.material = mm;
    });
    group.add(holder);
    return holder;
  };
  const place = (name: string, x: number, z: number, rot = 0, y = 0, paint?: string): THREE.Object3D | null => {
    const o = pick(name, paint);
    o?.position.set(x, y, z);
    if (o) o.rotation.y = rot;
    return o;
  };
  // Lit contre le mur de gauche, tête au fond.
  const bedX = -W / 2 + 0.65;
  const bedZ = -D / 2 + 1.05;
  place('single-metal-bed-frame', bedX, bedZ, 0, 0, '#6d8fa8');
  // Matelas et couverture en pagne (le cadre n'a que le sommier).
  const blanketTex = pagneTexture('#2b9348', '#f2c200', '#d00000');
  blanketTex.repeat.set(2, 3);
  own.push(blanketTex);
  box(1.08, 0.16, 1.9, mat({ color: '#f1ece2' }, 0.25), bedX, 0.5, bedZ);
  const blanket = box(1.12, 0.05, 1.15, mat({ map: blanketTex }, 0.3), bedX + 0.02, 0.6, bedZ + 0.35);
  blanket.rotation.z = 0.03;
  place('bed-pillow', bedX, bedZ - 0.72, 0, 0.58);
  place('wooden-side-table', bedX + 0.95, -D / 2 + 0.35);
  place('enamel-camping-kettle', bedX + 0.9, -D / 2 + 0.3, 0.6, 0.55);
  place('plastic-stacking-chair', 1.35, -1.1, -2.3, 0, '#f1f1ee');
  place('blue-plastic-bucket', 1.75, 1.75, 0.4);
  place('three-legged-wooden-stool', -0.3, 1.2, 0.8);
  place('low-poly-wooden-supply-crate', -1.65, 1.6, 0.2);
  // Ampoule nue au plafond (halo).
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff3c4' }));
  own.push(bulb.geometry, bulb.material);
  bulb.position.set(0, H - 0.35, 0);
  group.add(bulb);
  box(0.01, 0.3, 0.01, mat({ color: '#222' }, 0), 0, H - 0.17, 0);
  // Vêtements posés sur la chaise (t-shirt orange de Koffi).
  box(0.42, 0.04, 0.35, mat({ color: '#ff6a00' }, 0.3), 1.35, 0.47, -1.1).rotation.y = -0.3;

  group.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
    o.frustumCulled = false;
  });

  return {
    group,
    seat: new THREE.Vector3(bedX + 0.5, 0, bedZ + 0.25),
    seatHeading: Math.PI / 2,
    door: new THREE.Vector3(W / 2 - 0.1, 0, 1.05),
    cam: new THREE.Vector3(1.3, 1.65, 1.75),
    look: new THREE.Vector3(bedX + 0.3, 0.85, bedZ + 0.1),
    update(t) {
      // Rideau qui ondule un peu (air du ventilateur).
      curtain.rotation.y = 0.1 + Math.sin(t * 1.3) * 0.05;
    },
    dispose() {
      for (const o of own) o.dispose();
    },
  };
}
