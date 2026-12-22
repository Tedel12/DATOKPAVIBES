// Personnages : base humanoïde Quaternius (CC0), un seul squelette, animations partagées.
// Au chargement, les morceaux d'un personnage (peau, haut, bas…) sont fusionnés en un seul maillage
// à couleurs par sommet : 1 draw call par personnage, ombrage lissé.
import * as THREE from 'three';
import { BIKE_POSE, MOTO_POSE, bicycleGeometry, zemGeometry, type RiderPose } from '../render/vehicles';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Rng } from '../core/rng';

export const CHARACTER_HEIGHT = 1.75;

/** Rôle d'un morceau de vêtement : 0 garde sa couleur, 1 peau, 2 haut, 3 bas, 4 cheveux. */
const KIND: Record<string, number> = {
  Skin: 1,
  Shirt: 2,
  Clothes: 2,
  Vest: 2,
  Hat: 2,
  Pants: 3,
  DarkClothes: 3,
  Band: 3,
  Hair: 4,
};

export interface Look {
  skin: string;
  top: string;
  bottom: string;
  hair: string;
}

export const KOFFI_LOOK: Look = { skin: '#6e4028', top: '#ff6a00', bottom: '#2f3e6e', hair: '#140d0a' };

const SKINS = ['#3d2416', '#4a2c1a', '#5c3a24', '#6b4329', '#7a4a2e', '#8d5a3b'];
/** Couleurs de pagne saturées pour la foule. */
const PAGNE = ['#e03131', '#f08c00', '#fcc419', '#2f9e44', '#1c7ed6', '#7048e8', '#d6336c', '#0ca678', '#9c36b5', '#e8590c', '#ffffff', '#ffd8a8'];
const DARK = ['#2b2f6b', '#343a40', '#5c3d1e', '#1d4d3a', '#4a1d3a'];

export function randomLook(rng: Rng): Look {
  return {
    skin: rng.pick(SKINS),
    top: rng.pick(PAGNE),
    bottom: rng.chance(0.55) ? rng.pick(PAGNE) : rng.pick(DARK),
    hair: '#140d0a',
  };
}

/** Base prête à cloner : un seul SkinnedMesh avec attributs color et aKind. */
export interface CharacterBase {
  scene: THREE.Object3D;
}

/** pagne : motifs de pagne sur les vêtements (faux pour Koffi, t-shirt orange uni). */
export function prepareBase(gltf: GLTF, pagne = true): CharacterBase {
  const scene = gltf.scene;
  const skinned: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
  });
  if (!skinned.length) return { scene };
  const parts = skinned.map((m) => {
    const g = m.geometry.clone();
    const mat = m.material as THREE.MeshStandardMaterial;
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    const kind = new Float32Array(n).fill(KIND[mat.name] ?? 0);
    const c = mat.color.clone();
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    for (const name of Object.keys(g.attributes))
      if (!['position', 'skinIndex', 'skinWeight', 'color', 'aKind'].includes(name)) g.deleteAttribute(name);
    // Poids de peau en flottants pour une fusion homogène.
    const sw = g.getAttribute('skinWeight');
    if (sw.normalized || !(sw.array instanceof Float32Array)) {
      const f = new Float32Array(sw.count * 4);
      for (let i = 0; i < sw.count; i++) for (let k = 0; k < 4; k++) f[i * 4 + k] = sw.getComponent(i, k);
      g.setAttribute('skinWeight', new THREE.BufferAttribute(f, 4));
    }
    const si = g.getAttribute('skinIndex');
    if (!(si.array instanceof Uint16Array)) {
      const u = new Uint16Array(si.count * 4);
      for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) u[i * 4 + k] = si.getComponent(i, k);
      g.setAttribute('skinIndex', new THREE.BufferAttribute(u, 4));
    }
    return g.index ? g : (g.setIndex([...Array(n).keys()]), g);
  });
  let merged = mergeGeometries(parts)!;
  merged = mergeVertices(merged, 1e-4);
  merged.computeVertexNormals();
  merged.computeBoundingBox();
  const bb = merged.boundingBox!;
  const toMeters = CHARACTER_HEIGHT / Math.max(1e-6, bb.max.y - bb.min.y);
  const first = skinned[0];
  const mesh = new THREE.SkinnedMesh(merged, skinnedMaterial(pagne, toMeters));
  mesh.name = 'Body';
  mesh.bind(first.skeleton, first.bindMatrix);
  first.parent!.add(mesh);
  for (const m of skinned) m.removeFromParent();
  return { scene };
}

/**
 * Motifs de pagne dessinés dans le shader (aucune texture) : ronds, losanges, vagues ou carreaux,
 * dans la couleur du vêtement et sa complémentaire. Style choisi d'après la couleur de base,
 * donc stable pour une personne. p : position de repos en mètres.
 */
const PAGNE_GLSL = `
vec3 pagneMotif(vec3 p, vec3 base) {
  float h = fract(dot(base, vec3(7.13, 3.71, 5.37)) * 3.17);
  if (h > 0.82 || dot(base, vec3(0.3, 0.59, 0.11)) < 0.02) return base;
  float style = floor(h * 4.0 / 0.82);
  vec3 b2 = mix(vec3(1.0) - base * 0.9, vec3(1.0, 0.8, 0.15), 0.35);
  vec2 q = vec2(p.x + p.z * 0.7, p.y) * 9.0;
  vec2 f = fract(q) - 0.5;
  float m;
  float ring = 0.0;
  if (style < 1.0) { m = step(length(f), 0.3); ring = step(length(f), 0.12); }
  else if (style < 2.0) { m = step(abs(f.x) + abs(f.y), 0.34); ring = step(abs(f.x) + abs(f.y), 0.12); }
  else if (style < 3.0) { m = step(0.55, fract(q.y * 0.5 + 0.22 * sin(q.x * 1.4))); }
  else { m = min(1.0, step(abs(f.x), 0.13) + step(abs(f.y), 0.13)); }
  vec3 c = mix(base, b2, m);
  return mix(c, base * 0.22, ring);
}`;

/** Matériau des personnages : peau légèrement satinée, tissus mats, pagnes à motifs (sauf Koffi). */
function skinnedMaterial(pagne: boolean, toMeters: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind;\nvarying float vKind;\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvKind = aKind;\nvRest = position * ${toMeters.toFixed(6)};`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vKind;\nvarying vec3 vRest;\n${PAGNE_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${pagne ? 'if (vKind > 1.5 && vKind < 3.5) diffuseColor.rgb = pagneMotif(vRest, diffuseColor.rgb);' : ''}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vKind > 0.5 && vKind < 1.5) roughnessFactor = 0.52;');
  };
  mat.customProgramCacheKey = () => `chr-${pagne}-${toMeters.toFixed(6)}`;
  return mat;
}

/** Écrit les couleurs d'un look dans un attribut color (selon aKind). */
function applyLook(g: THREE.BufferGeometry, look: Look): void {
  const kind = g.getAttribute('aKind');
  const col = g.getAttribute('color');
  const map: Record<number, THREE.Color> = {
    1: new THREE.Color(look.skin),
    2: new THREE.Color(look.top),
    3: new THREE.Color(look.bottom),
    4: new THREE.Color(look.hair),
  };
  for (let i = 0; i < kind.count; i++) {
    const c = map[kind.getX(i)];
    if (c) col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
}

/** Animations partagées par tous les personnages (venues de koffi.glb). */
export class AnimationBank {
  readonly clips = new Map<string, THREE.AnimationClip>();
  constructor(gltf: GLTF) {
    for (const c of gltf.animations) this.clips.set(c.name, c);
  }
  get(name: string): THREE.AnimationClip | undefined {
    return this.clips.get(name);
  }
}

/** Clone une base, applique un look et la taille réelle. Renvoie un groupe (pieds à y = 0). */
export function instantiate(base: CharacterBase, look: Look, castShadow = true): { holder: THREE.Group; model: THREE.Object3D; body: THREE.SkinnedMesh } {
  const model = SkeletonUtils.clone(base.scene);
  let body!: THREE.SkinnedMesh;
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.geometry = m.geometry.clone();
    applyLook(m.geometry, look);
    m.castShadow = castShadow;
    m.frustumCulled = false;
    body = m;
  });
  applyProportions(model);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true);
  const h = box.max.y - box.min.y;
  model.scale.multiplyScalar(CHARACTER_HEIGHT / h);
  model.position.y = (-box.min.y * CHARACTER_HEIGHT) / h;
  const holder = new THREE.Group();
  holder.add(model);
  return { holder, model, body };
}

/**
 * Pose figée pour la foule lointaine : géométrie statique (peau calculée une fois)
 * à la taille réelle, pieds au sol, prête pour un InstancedMesh.
 */
export function bakePose(base: CharacterBase, clip: THREE.AnimationClip | undefined, time: number): THREE.BufferGeometry {
  const { holder, model, body } = instantiate(base, { skin: '#000', top: '#000', bottom: '#000', hair: '#000' }, false);
  if (clip) {
    const mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(clip).play();
    mixer.update(time);
  }
  holder.updateMatrixWorld(true);
  body.skeleton.update();
  const src = body.geometry;
  const n = src.getAttribute('position').count;
  const pos = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(src.getAttribute('position') as THREE.BufferAttribute, i);
    body.applyBoneTransform(i, v);
    v.applyMatrix4(body.matrixWorld);
    v.toArray(pos, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', src.getAttribute('color').clone());
  g.setAttribute('aKind', src.getAttribute('aKind').clone());
  // Position de repos en mètres, pour que les motifs de pagne restent collés au tissu.
  src.computeBoundingBox();
  const k = CHARACTER_HEIGHT / Math.max(1e-6, src.boundingBox!.max.y - src.boundingBox!.min.y);
  const rest = (src.getAttribute('position').array as Float32Array).map((x) => x * k);
  g.setAttribute('aRest', new THREE.BufferAttribute(rest, 3));
  g.setIndex(src.index!.clone());
  g.computeVertexNormals();
  return g;
}

/** Matériau de foule instanciée : couleurs de peau et de pagne par instance. */
export function crowdMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  // Horloge partagée : les figées « vivent » (buste qui se tourne, bras qui tend la marchandise).
  const uTime = { value: 0 };
  mat.userData.uTime = uTime;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind;\nattribute vec3 aRest;\nattribute vec3 iSkin;\nattribute vec3 iTop;\nattribute vec3 iBottom;\nattribute vec3 iAnim;\nuniform float uTime;\nvarying float vKind;\nvarying vec3 vRest;')
      // iAnim = (phase, amplitude du bras droit, amplitude du buste). Sélection des parties par la pose de repos
      // (bras en T : |x| > 0,2 m à hauteur d'épaule), pivot de l'épaule droite dans la pose figée.
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float anPh = iAnim.x;
        float anCyc = fract(uTime / 7.0 + anPh);
        float anGive = smoothstep(0.0, 0.08, anCyc) * (1.0 - smoothstep(0.24, 0.34, anCyc));
        float anArm = -(anGive * 1.2 + 0.1 * (1.0 - anGive) * (0.5 + 0.5 * sin(uTime * 2.1 + anPh * 40.0))) * iAnim.y;
        anArm *= smoothstep(0.18, 0.4, -aRest.x) * step(-0.1, aRest.y) * step(aRest.y, 0.45);
        float anTw = iAnim.z * (0.4 * sin(uTime * 0.43 + anPh * 6.2832) + 0.15 * sin(uTime * 1.3 + anPh * 17.0));
        anTw *= smoothstep(-0.25, 0.1, aRest.y);
        float anCa = cos(anArm);
        float anSa = sin(anArm);
        mat3 anRx = mat3(1.0, 0.0, 0.0, 0.0, anCa, anSa, 0.0, -anSa, anCa);
        float anCt = cos(anTw);
        float anSt = sin(anTw);
        mat3 anRy = mat3(anCt, 0.0, -anSt, 0.0, 1.0, 0.0, anSt, 0.0, anCt);
        objectNormal = anRy * (anRx * objectNormal);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 anPiv = vec3(-0.17, 1.1, 0.0);
        transformed = anRy * (anRx * (transformed - anPiv) + anPiv);`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vKind = aKind;
        vRest = aRest;
        if (aKind > 0.5 && aKind < 1.5) vColor.rgb = iSkin;
        else if (aKind > 1.5 && aKind < 2.5) vColor.rgb = iTop;
        else if (aKind > 2.5 && aKind < 3.5) vColor.rgb = iBottom;
        else if (aKind > 3.5) vColor.rgb = vec3(0.006, 0.004, 0.003);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vKind;\nvarying vec3 vRest;\n${PAGNE_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vKind > 1.5 && vKind < 3.5) diffuseColor.rgb = pagneMotif(vRest, diffuseColor.rgb);');
  };
  return mat;
}

/** Cherche un os. Three.js retire les points des noms (« Foot.L » devient « FootL »). */
function findBone(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  const alt = THREE.PropertyBinding.sanitizeNodeName(name);
  let found: THREE.Object3D | undefined;
  root.traverse((o) => {
    if (!found && (o as THREE.Bone).isBone && (o.name === name || o.name === alt)) found = o;
  });
  return found;
}

/** Proportions plus réalistes que la base « figurine » : tête et poings réduits. */
const PROPORTIONS: Record<string, number> = { Head: 0.82, 'Fist.L': 0.82, 'Fist.R': 0.82 };
function applyProportions(model: THREE.Object3D): void {
  for (const [name, s] of Object.entries(PROPORTIONS)) findBone(model, name)?.scale.setScalar(s);
}

/** Attache un objet à un os, posé à une position monde et orienté comme le personnage. */
function attach(bone: THREE.Object3D, obj: THREE.Object3D, worldPos: THREE.Vector3, holder: THREE.Object3D): void {
  holder.updateMatrixWorld(true);
  const ws = new THREE.Vector3();
  bone.getWorldScale(ws);
  const bq = new THREE.Quaternion();
  bone.getWorldQuaternion(bq);
  const hq = new THREE.Quaternion();
  holder.getWorldQuaternion(hq);
  bone.add(obj);
  obj.position.copy(bone.worldToLocal(worldPos.clone()));
  obj.quaternion.copy(bq.invert().multiply(hq));
  obj.scale.setScalar(1 / ws.x);
}

/** Basket modélisée : semelle épaisse, empeigne arrondie, bout relevé, virgule orange. */
function sneakerMesh(): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.6 });
  const sole = new THREE.MeshStandardMaterial({ color: '#2b2140', roughness: 0.9 });
  const accent = new THREE.MeshStandardMaterial({ color: '#ff6a00', roughness: 0.5 });
  // Semelle : profil arrondi extrudé.
  const shape = new THREE.Shape();
  shape.moveTo(-0.045, -0.11);
  shape.quadraticCurveTo(0, -0.13, 0.045, -0.11);
  shape.lineTo(0.05, 0.08);
  shape.quadraticCurveTo(0.04, 0.16, 0, 0.165);
  shape.quadraticCurveTo(-0.045, 0.16, -0.052, 0.08);
  shape.closePath();
  const soleGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.028, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
  soleGeo.rotateX(Math.PI / 2);
  soleGeo.translate(0, 0.034, 0);
  g.add(new THREE.Mesh(soleGeo, sole));
  // Empeigne : demi-ovoïde allongé.
  const upper = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), white);
  upper.scale.set(0.95, 1.05, 2.25);
  upper.position.set(0, 0.034, 0.02);
  g.add(upper);
  // Col de la cheville.
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.05, 14), white);
  collar.position.set(0, 0.075, -0.06);
  g.add(collar);
  // Bandes orange sur les côtés.
  for (const s of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.022, 0.09), accent);
    band.position.set(s * 0.056, 0.06, 0.0);
    band.rotation.x = -0.35;
    g.add(band);
  }
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return g;
}

export interface KoffiView {
  object: THREE.Group;
  setBagFill(n: number, capacity: number): void;
  /** Réaction jouée une fois : chute puis relève (zem), bousculade (porteuse), ramassage. */
  react(kind: 'down' | 'bump' | 'pick'): void;
  update(dt: number, speed: number, turnRate: number): void;
  /** Accessoires achetés (casquette en wax, lunettes, bracelet). */
  setCosmetics(owned: string[]): void;
  /** À pied, à vélo ou à moto. */
  setVehicle(kind: 'pied' | 'velo' | 'moto'): void;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _qp = new THREE.Quaternion();

/** Tourne `bone` pour que la direction os -> `child` pointe vers `target` (monde). */
function aimAt(bone: THREE.Object3D, child: THREE.Object3D, target: THREE.Vector3): void {
  bone.updateWorldMatrix(true, false);
  bone.getWorldPosition(_a);
  child.updateWorldMatrix(false, false);
  child.getWorldPosition(_b);
  const from = _b.sub(_a).normalize();
  const to = target.clone().sub(_a).normalize();
  _qa.setFromUnitVectors(from, to);
  bone.getWorldQuaternion(_qb);
  _qb.premultiply(_qa);
  bone.parent!.getWorldQuaternion(_qp);
  bone.quaternion.copy(_qp.invert().multiply(_qb));
  bone.updateWorldMatrix(false, true);
}

/**
 * Cinématique inverse à deux os (cuisse-tibia, bras-avant-bras) : place l'extrémité sur `goal`,
 * le genou ou le coude plié vers `bend` (direction monde).
 */
function twoBone(root: THREE.Object3D, mid: THREE.Object3D, end: THREE.Object3D, goal: THREE.Vector3, bend: THREE.Vector3, l1: number, l2: number): void {
  const h = new THREE.Vector3();
  root.getWorldPosition(h);
  const v = goal.clone().sub(h);
  const d = Math.min(v.length(), l1 + l2 - 1e-3);
  const u = v.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const n = bend.clone().sub(u.clone().multiplyScalar(bend.dot(u))).normalize();
  const knee = h.clone().add(u.clone().multiplyScalar(a)).add(n.multiplyScalar(hh));
  aimAt(root, mid, knee);
  aimAt(mid, end, h.add(u.multiplyScalar(d)));
}

/** Motif wax peint en Canvas pour la casquette achetée. */
function waxTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f08c00';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      const cx = x * 32 + 16 + (y % 2) * 16;
      const cy = y * 32 + 16;
      ctx.fillStyle = '#1c7ed6';
      ctx.beginPath();
      ctx.arc(cx, cy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd43b';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2b8a3e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0.3, 2.5);
      ctx.stroke();
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 1);
  return t;
}

export function createKoffi(base: CharacterBase, bank: AnimationBank): KoffiView {
  const { holder, model } = instantiate(base, KOFFI_LOOK);
  holder.updateMatrixWorld(true);

  // Casquette : calotte indigo et visière orange.
  const capMat = new THREE.MeshStandardMaterial({ color: '#3b2f8f', roughness: 0.7 });
  let wax: THREE.CanvasTexture | null = null;
  const glasses = new THREE.Group();
  glasses.visible = false;
  const bracelet = new THREE.Group();
  bracelet.visible = false;
  const head = findBone(model, 'Head');
  const neck = findBone(model, 'Neck');
  const box = new THREE.Box3().setFromObject(model, true);
  if (head && neck) {
    const hp = new THREE.Vector3();
    head.getWorldPosition(hp);
    const np = new THREE.Vector3();
    neck.getWorldPosition(np);
    const top = box.max.y;
    const headH = top - np.y;
    const cap = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(headH * 0.48, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
    dome.scale.set(1.02, 0.62, 1.06);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(headH * 0.36, headH * 0.36, 0.02, 18, 1, false, -Math.PI / 2, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#ff8c1a', roughness: 0.6 }),
    );
    visor.position.set(0, 0.005, headH * 0.36);
    visor.rotation.x = 0.12;
    cap.add(dome, visor);
    cap.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    attach(head, cap, new THREE.Vector3(hp.x, top - headH * 0.24, hp.z + headH * 0.02), holder);
    // Lunettes de soleil : deux verres sombres et une monture.
    const lensMat = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.1, metalness: 0.6 });
    for (const sx of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(headH * 0.12, headH * 0.12, 0.012, 14).rotateX(Math.PI / 2), lensMat);
      lens.position.set(sx * headH * 0.15, 0, 0);
      glasses.add(lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(headH * 0.62, 0.012, 0.012), lensMat);
    bridge.position.y = headH * 0.07;
    glasses.add(bridge);
    attach(head, glasses, new THREE.Vector3(hp.x, top - headH * 0.52, hp.z + headH * 0.43), holder);
  }
  // Bracelet en perles au poignet gauche.
  const wrist = findBone(model, 'Fist.L');
  if (wrist) {
    const beadGeo = new THREE.SphereGeometry(0.014, 6, 4);
    const beadMats = ['#ffd43b', '#2f9e44'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 }));
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const bead = new THREE.Mesh(beadGeo, beadMats[k % 2]);
      bead.position.set(Math.cos(a) * 0.045, 0, Math.sin(a) * 0.045);
      bracelet.add(bead);
    }
    const wp = new THREE.Vector3();
    wrist.getWorldPosition(wp);
    attach(wrist, bracelet, wp, holder);
  }

  // Baskets : les pieds d'origine (en bloc) sont écrasés, une basket suit chaque os de pied.
  const feet: { foot: THREE.Object3D; proxy: THREE.Object3D }[] = [];
  for (const name of ['Foot.L', 'Foot.R']) {
    const foot = findBone(model, name);
    if (!foot || !foot.parent) continue;
    const proxy = new THREE.Object3D();
    foot.parent.add(proxy);
    proxy.position.copy(foot.position);
    proxy.quaternion.copy(foot.quaternion);
    holder.updateMatrixWorld(true);
    const fp = new THREE.Vector3();
    foot.getWorldPosition(fp);
    const shoe = sneakerMesh();
    attach(proxy, shoe, new THREE.Vector3(fp.x, 0, fp.z + 0.035), holder);
    feet.push({ foot, proxy });
  }

  // Sac en bandoulière, sur la hanche droite.
  const torso = findBone(model, 'Torso') ?? findBone(model, 'Abdomen');
  const bag = new THREE.Group();
  const bagBody = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.12), new THREE.MeshStandardMaterial({ color: '#d9a531', roughness: 0.85 }));
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.1, 0.13), new THREE.MeshStandardMaterial({ color: '#9c6b16', roughness: 0.85 }));
  flap.position.y = 0.1;
  bagBody.add(flap);
  bagBody.castShadow = true;
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.018, 4, 20), new THREE.MeshStandardMaterial({ color: '#5c3d1e' }));
  strap.rotation.y = Math.PI / 2;
  strap.rotation.x = 0.7;
  strap.scale.set(1, 1.25, 1);
  strap.position.set(-0.17, 0.32, 0);
  bag.add(bagBody, strap);
  if (torso) {
    const tp = new THREE.Vector3();
    torso.getWorldPosition(tp);
    attach(torso, bag, new THREE.Vector3(tp.x + 0.27, 0.95, tp.z + 0.02), holder);
  }

  // Véhicule : le modèle est posé sur la selle, jambes et bras recalés à chaque image.
  const ride = new THREE.Group();
  holder.add(ride);
  const rideMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 });
  const rideMeshes: Partial<Record<'velo' | 'moto', THREE.Mesh>> = {};
  let pose: RiderPose | null = null;
  let pedal = 0;
  const limb = (a: string, b: string, c: string) => {
    const r = findBone(model, a);
    const m2 = findBone(model, b);
    const e = findBone(model, c);
    if (!r || !m2 || !e) return null;
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const p3 = new THREE.Vector3();
    r.getWorldPosition(p1);
    m2.getWorldPosition(p2);
    e.getWorldPosition(p3);
    return { r, m: m2, e, l1: p1.distanceTo(p2), l2: p2.distanceTo(p3) };
  };
  holder.updateMatrixWorld(true);
  const legs = [limb('UpperLeg.L', 'LowerLeg.L', 'Foot.L'), limb('UpperLeg.R', 'LowerLeg.R', 'Foot.R')];
  const armsIk = [limb('UpperArm.L', 'LowerArm.L', 'Fist.L'), limb('UpperArm.R', 'LowerArm.R', 'Fist.R')];
  const hipsBone = findBone(model, 'Hips');
  const hipsY0 = (() => {
    const p = new THREE.Vector3();
    hipsBone?.getWorldPosition(p);
    return p.y - holder.position.y;
  })();
  const goal = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const applyRide = (dt: number, speed: number): void => {
    if (!pose) return;
    holder.updateMatrixWorld(true);
    const fwd = new THREE.Vector3(0, 0, 1).transformDirection(holder.matrixWorld);
    const upW = new THREE.Vector3(0, 1, 0);
    if (pose.pedal) pedal += dt * speed * 1.6;
    legs.forEach((l, i) => {
      if (!l) return;
      const side = i === 0 ? 1 : -1; // gauche = +x pour un personnage qui regarde +z
      const ph = pedal + (i === 0 ? 0 : Math.PI);
      const r = pose!.pedal ? 0.12 : 0;
      goal.set(side * pose!.feet.x, pose!.feet.y + Math.cos(ph) * r, pose!.feet.z + Math.sin(ph) * r);
      ride.localToWorld(goal);
      bend.copy(fwd).addScaledVector(upW, 0.3);
      twoBone(l.r, l.m, l.e, goal, bend, l.l1, l.l2);
    });
    armsIk.forEach((l, i) => {
      if (!l) return;
      const side = i === 0 ? 1 : -1;
      goal.set(side * pose!.grip.x, pose!.grip.y, pose!.grip.z);
      ride.localToWorld(goal);
      bend.set(0, -1, 0).addScaledVector(fwd, -0.4);
      bend.x += side * 0.3;
      twoBone(l.r, l.m, l.e, goal, bend, l.l1, l.l2);
    });
  };

  const mixer = new THREE.AnimationMixer(model);
  const act = (name: string): THREE.AnimationAction | null => {
    const clip = bank.get(name);
    if (!clip) return null;
    const a = mixer.clipAction(clip);
    a.play();
    a.setEffectiveWeight(0);
    return a;
  };
  const idle = act('Idle');
  const walk = act('Walk');
  const run = act('Run');
  // Réactions : jouées une fois, elles prennent le dessus sur la locomotion.
  const once = (name: string): THREE.AnimationAction | null => {
    const clip = bank.get(name);
    if (!clip) return null;
    const a = mixer.clipAction(clip);
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    return a;
  };
  const fall = once('Death');
  const standUp = once('StandUp');
  const hit = once('RecieveHit');
  const pick = once('PickUp');
  let reaction: { steps: [THREE.AnimationAction | null, number][]; t: number } | null = null;
  let current: THREE.AnimationAction | null = null;
  let lean = 0;

  const startReaction = (a: THREE.AnimationAction | null, dur: number): void => {
    current?.fadeOut(0.15);
    current = a;
    if (a) {
      a.reset().setEffectiveWeight(1).fadeIn(0.12).play();
      a.timeScale = a.getClip().duration / dur;
    }
  };

  return {
    object: holder,
    setVehicle(kind) {
      for (const m2 of Object.values(rideMeshes)) m2.visible = false;
      if (kind === 'pied') {
        pose = null;
        model.position.set(0, 0, 0);
        return;
      }
      if (!rideMeshes[kind]) {
        const mesh = new THREE.Mesh(kind === 'velo' ? bicycleGeometry() : zemGeometry('#2b2f6b', '#ffffff', false), rideMat);
        mesh.castShadow = true;
        ride.add(mesh);
        rideMeshes[kind] = mesh;
      }
      rideMeshes[kind]!.visible = true;
      pose = kind === 'velo' ? BIKE_POSE : MOTO_POSE;
      // Hanches juste au-dessus de la selle.
      model.position.set(0, pose.seat.y + 0.05 - hipsY0, pose.seat.z + 0.02);
    },
    setCosmetics(owned) {
      const hasWax = owned.includes('casquette-wax');
      if (hasWax && !wax) wax = waxTexture();
      capMat.map = hasWax ? wax : null;
      capMat.color.set(hasWax ? '#ffffff' : '#3b2f8f');
      capMat.needsUpdate = true;
      glasses.visible = owned.includes('lunettes');
      bracelet.visible = owned.includes('bracelet');
    },
    setBagFill(n, capacity) {
      const s = 1 + (Math.min(n, capacity) / capacity) * 0.6;
      bagBody.scale.set(s, s, 1 + (s - 1) * 1.5);
    },
    react(kind) {
      const steps: [THREE.AnimationAction | null, number][] =
        kind === 'down' ? [[fall, 1.1], [standUp, 0.9]] : kind === 'bump' ? [[hit, 0.8]] : [[pick, 0.6]];
      reaction = { steps, t: steps[0][1] };
      startReaction(steps[0][0], steps[0][1]);
    },
    update(dt, rawSpeed, turnRate) {
      // Sur un véhicule, le corps reste en pose d'attente : jambes et bras sont recalés ensuite.
      const speed = pose ? 0 : rawSpeed;
      let loco = 1;
      if (reaction) {
        reaction.t -= dt;
        if (reaction.t <= 0) {
          reaction.steps.shift();
          if (reaction.steps.length) {
            reaction.t = reaction.steps[0][1];
            startReaction(reaction.steps[0][0], reaction.steps[0][1]);
          } else {
            current?.fadeOut(0.2);
            current = null;
            reaction = null;
          }
        }
        // Le ramassage se mélange à la marche ; chute et bousculade la remplacent.
        loco = reaction && current !== pick ? 0 : current === pick ? 0.4 : 1;
      }
      const wIdle = Math.max(0, 1 - speed / 1.2) * loco;
      const wRun = Math.min(1, Math.max(0, (speed - 2.2) / 1.6)) * loco;
      const wWalk = Math.max(0, loco - wIdle - wRun);
      idle?.setEffectiveWeight(wIdle);
      walk?.setEffectiveWeight(wWalk);
      run?.setEffectiveWeight(wRun);
      if (walk) walk.timeScale = Math.max(0.6, speed / 1.8);
      if (run) run.timeScale = Math.max(0.8, speed / 5);
      mixer.update(dt);
      for (const f of feet) {
        f.proxy.position.copy(f.foot.position);
        f.proxy.quaternion.copy(f.foot.quaternion);
        f.foot.scale.setScalar(0.05);
      }
      if (pose && !reaction) applyRide(dt, rawSpeed);
      const targetLean = Math.max(-0.25, Math.min(0.25, -turnRate * rawSpeed * (pose ? 0.04 : 0.025)));
      lean += (targetLean - lean) * Math.min(1, dt * 8);
      model.rotation.z = lean;
      ride.rotation.z = lean;
    },
  };
}

/** Personnage animé de la foule (marche, attente). */
export interface NpcView {
  object: THREE.Group;
  update(dt: number, speed: number): void;
}

export function createNpc(base: CharacterBase, bank: AnimationBank, look: Look): NpcView {
  const { holder, model } = instantiate(base, look, false);
  const mixer = new THREE.AnimationMixer(model);
  const idle = bank.get('Idle') ? mixer.clipAction(bank.get('Idle')!) : null;
  const walk = bank.get('Walk') ? mixer.clipAction(bank.get('Walk')!) : null;
  idle?.play();
  walk?.play();
  walk?.setEffectiveTimeScale(1);
  mixer.update(Math.random() * 2);
  return {
    object: holder,
    update(dt, speed) {
      const w = Math.min(1, speed / 0.8);
      idle?.setEffectiveWeight(1 - w);
      walk?.setEffectiveWeight(w);
      if (walk) walk.timeScale = Math.max(0.5, speed / 1.4);
      mixer.update(dt);
    },
  };
}

/** Porteuse : passante qui marche lentement avec une bassine sur la tête. */
export interface PorteuseView extends NpcView {
  setDropped(on: boolean): void;
}

export function createPorteuse(base: CharacterBase, bank: AnimationBank, look: Look): PorteuseView {
  const npc = createNpc(base, bank, look);
  const holder = npc.object;
  const model = holder.children[0];
  holder.updateMatrixWorld(true);
  const basin = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide });
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.24, 0.14, 18, 1, true), metal);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.24, 18).rotateX(-Math.PI / 2), metal);
  bottom.position.y = -0.07;
  basin.add(bowl, bottom);
  // Oranges et tomates en tas.
  const fruitColors = ['#f76707', '#fd7e14', '#e03131'];
  const fruitGeo = new THREE.IcosahedronGeometry(0.075, 1);
  for (let k = 0; k < 11; k++) {
    const f = new THREE.Mesh(fruitGeo, new THREE.MeshStandardMaterial({ color: fruitColors[k % 3], roughness: 0.6 }));
    const a = (k / 7) * Math.PI * 2;
    const r = k < 7 ? 0.17 : 0.06;
    f.position.set(Math.cos(a) * r, k < 7 ? 0.04 : 0.12, Math.sin(a) * r);
    basin.add(f);
  }
  // Tortillon de tissu entre la tête et la bassine.
  const pad = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.035, 6, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: look.top, roughness: 0.9 }));
  pad.position.y = -0.1;
  basin.add(pad);
  const head = findBone(model, 'Head');
  const box = new THREE.Box3().setFromObject(model, true);
  if (head) attach(head, basin, new THREE.Vector3(0, box.max.y + 0.08, 0), holder);
  const fallen = basin.clone();
  fallen.scale.setScalar(1);
  fallen.rotation.set(1.4, 0, 0.3);
  fallen.position.set(0.5, 0.15, 0.3);
  fallen.visible = false;
  holder.add(fallen);
  return {
    ...npc,
    setDropped(on) {
      basin.visible = !on;
      fallen.visible = on;
    },
  };
}

/** Policier de la circulation : gilet fluo, képi blanc, bras qui règlent le passage. */
export interface PoliceView {
  object: THREE.Group;
  /**
   * gesture : 'flow' = bras tendus vers l'axe qui passe (avec un geste d'appel),
   * 'change' = bras droit levé, on va changer.
   */
  update(dt: number, gesture: 'flow' | 'change'): void;
}

export const POLICE_LOOK: Look = { skin: '#5a3420', top: '#c6f432', bottom: '#1f2a44', hair: '#140d0a' };

export function createPolice(base: CharacterBase, bank: AnimationBank): PoliceView {
  const npc = createNpc(base, bank, POLICE_LOOK);
  const holder = npc.object;
  const model = holder.children[0];
  holder.updateMatrixWorld(true);
  const head = findBone(model, 'Head');
  const neck = findBone(model, 'Neck');
  const box = new THREE.Box3().setFromObject(model, true);
  if (head && neck) {
    const hp = new THREE.Vector3();
    head.getWorldPosition(hp);
    const np = new THREE.Vector3();
    neck.getWorldPosition(np);
    const headH = box.max.y - np.y;
    // Képi : calotte blanche, bandeau bleu nuit, visière noire.
    const kepi = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: '#f8f9fa', roughness: 0.6 });
    const top = new THREE.Mesh(new THREE.CylinderGeometry(headH * 0.5, headH * 0.44, headH * 0.22, 18), white);
    top.position.y = headH * 0.12;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(headH * 0.445, headH * 0.445, headH * 0.12, 18), new THREE.MeshStandardMaterial({ color: '#1b2a4e', roughness: 0.6 }));
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(headH * 0.36, headH * 0.36, 0.015, 18, 1, false, -Math.PI / 2, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.3 }),
    );
    visor.position.set(0, -headH * 0.05, headH * 0.32);
    visor.rotation.x = 0.25;
    kepi.add(top, band, visor);
    attach(head, kepi, new THREE.Vector3(hp.x, box.max.y - headH * 0.2, hp.z), holder);
  }
  // Bras : orientés en repère monde, quelle que soit l'animation de base.
  const arms = (['R', 'L'] as const).map((s) => ({ upper: findBone(model, `UpperArm.${s}`), lower: findBone(model, `LowerArm.${s}`), fist: findBone(model, `Fist.${s}`), side: s === 'R' ? -1 : 1 }));
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const t = new THREE.Vector3();
  const qa = new THREE.Quaternion();
  const qp = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const qh = new THREE.Quaternion();
  /** Fait pointer l'os `bone` (vers `child`) dans la direction `dir` (repère du personnage). */
  const aim = (bone: THREE.Object3D, child: THREE.Object3D, dir: THREE.Vector3, w: number): void => {
    holder.updateMatrixWorld(true);
    bone.getWorldPosition(a);
    child.getWorldPosition(b);
    holder.getWorldQuaternion(qh);
    t.copy(dir).applyQuaternion(qh).normalize();
    qa.setFromUnitVectors(b.sub(a).normalize(), t);
    bone.getWorldQuaternion(qb);
    qb.premultiply(qa);
    bone.parent!.getWorldQuaternion(qp);
    const local = qp.invert().multiply(qb);
    bone.quaternion.slerp(local, w);
  };
  let time = Math.random() * 3;
  let blend = 0;
  const dir = new THREE.Vector3();
  return {
    object: holder,
    update(dt, gesture) {
      time += dt;
      npc.update(dt, 0);
      blend = Math.min(1, blend + dt * 3);
      for (const arm of arms) {
        if (!arm.upper || !arm.lower || !arm.fist) continue;
        // Le personnage regarde +z ; son bras droit est du côté -x.
        if (gesture === 'change' && arm.side === -1) {
          dir.set(-0.25, 1, 0.1);
          aim(arm.upper, arm.lower, dir, blend);
          aim(arm.lower, arm.fist, dir, blend);
        } else {
          // Bras tendu sur le côté ; l'avant-bras fait signe d'avancer.
          const wave = gesture === 'flow' ? Math.sin(time * 4 + (arm.side > 0 ? 1.6 : 0)) : 0;
          dir.set(arm.side, 0.05, 0);
          aim(arm.upper, arm.lower, dir, blend);
          dir.set(arm.side * 0.75, 0.15 + Math.max(0, wave) * 0.5, 0.45 + wave * 0.3);
          aim(arm.lower, arm.fist, dir, blend);
        }
      }
    },
  };
}
