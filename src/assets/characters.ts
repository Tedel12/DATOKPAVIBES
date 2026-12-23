// Personnages Microsoft Rocketbox (MIT) : un maillage texturé par avatar (atlas 2x2), squelette « Bip01 »
// commun, animations partagées (anims.glb). La variété vient du shader : teinte des vêtements tournée,
// vêtements clairs teints, pagne à motifs sur le bas du corps, accessoires (foulard, casquette, bassine),
// taille légèrement variée. La peau est repérée par sa couleur (brun chaud) et n'est jamais recolorée.
import * as THREE from 'three';
import { BIKE_POSE, MOTO_POSE, bicycleGeometry, zemGeometry, type RiderPose } from '../render/vehicles';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Rng } from '../core/rng';

export const CHARACTER_HEIGHT = 1.75;

export type Sex = 'm' | 'f';
export type Accessory = 'none' | 'foulard' | 'casquette' | 'bassine';

/** Apparence d'un personnage, appliquée dans le shader. */
export interface Look {
  /** Couleur de teinture des vêtements clairs (et du foulard). */
  top: string;
  /** Couleur de base du pagne (bas du corps). */
  bottom: string;
  /** Rotation de teinte des vêtements colorés (radians). */
  hue: number;
  /** Force de la teinture des vêtements clairs (0 à 1). */
  tint: number;
  /** Pagne à motifs sur le bas du corps. */
  pagne: boolean;
  /** Échelle de taille (0,93 à 1,06). */
  scale: number;
  acc: Accessory;
}

/** Koffi : maillot rayé dont le blanc devient orange vif (silhouette la plus vive). */
export const KOFFI_LOOK: Look = { top: '#ff6a00', bottom: '#2f3e6e', hue: 0, tint: 1, pagne: false, scale: 1, acc: 'none' };
export const POLICE_LOOK: Look = { top: '#ffffff', bottom: '#1f2a44', hue: 0, tint: 0, pagne: false, scale: 1.02, acc: 'none' };

/** Couleurs de pagne saturées pour la foule. */
const PAGNE = ['#e03131', '#f08c00', '#fcc419', '#2f9e44', '#1c7ed6', '#7048e8', '#d6336c', '#0ca678', '#9c36b5', '#e8590c', '#ffd8a8', '#15aabf'];

export function randomLook(rng: Rng, sex: Sex = 'f'): Look {
  const r = rng.next();
  const acc: Accessory = sex === 'f' ? (r < 0.45 ? 'foulard' : r < 0.55 ? 'casquette' : 'none') : r < 0.3 ? 'casquette' : 'none';
  return {
    top: rng.pick(PAGNE),
    bottom: rng.pick(PAGNE),
    hue: rng.next() * Math.PI * 2,
    tint: 0.4 + rng.next() * 0.6,
    pagne: sex === 'f' ? rng.chance(0.75) : rng.chance(0.12),
    scale: (sex === 'f' ? 0.94 : 0.97) + rng.next() * 0.09,
    acc,
  };
}

/** Base prête à cloner : la scène de l'avatar (un SkinnedMesh), son sexe et sa hauteur au repos. */
export interface CharacterBase {
  scene: THREE.Object3D;
  id: string;
  sex: Sex;
  /** Hauteur et bas du modèle au repos (unités du monde), pour le remettre à l'échelle. */
  height: number;
  minY: number;
}

/**
 * Motifs de pagne dessinés dans le shader : ronds, losanges, vagues ou carreaux, dans la couleur
 * du pagne et sa complémentaire. p : position de repos en mètres.
 */
const PAGNE_GLSL = `
vec3 pagneMotif(vec3 p, vec3 base) {
  float h = fract(dot(base, vec3(7.13, 3.71, 5.37)) * 3.17);
  float style = floor(h * 4.0);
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
}
vec3 hueRotate(vec3 c, float a) {
  const vec3 k = vec3(0.57735);
  float ca = cos(a);
  return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}`;

/**
 * Recoloration des vêtements. vZone : 0 tête (jamais touchée), 1 haut du corps, 2 bas du corps.
 * vLook = (rotation de teinte, teinture des clairs, pagne oui/non).
 */
const RECOLOR_GLSL = `
{
  vec3 cg = sqrt(max(diffuseColor.rgb, vec3(0.0)));
  float mx = max(cg.r, max(cg.g, cg.b));
  float mn = min(cg.r, min(cg.g, cg.b));
  float sat = (mx - mn) / max(mx, 1e-3);
  float skin = step(cg.b, cg.g + 0.03) * step(cg.g, cg.r + 0.03) * smoothstep(0.1, 0.2, sat) * (1.0 - smoothstep(0.66, 0.8, sat))
    * smoothstep(0.08, 0.16, mx) * (1.0 - smoothstep(0.8, 0.9, mx));
  float cloth = (1.0 - skin) * step(0.5, vZone);
  vec3 col = diffuseColor.rgb;
  col = mix(col, hueRotate(col, vLook.x), cloth * smoothstep(0.16, 0.3, sat));
  float light = (1.0 - smoothstep(0.12, 0.3, sat)) * smoothstep(0.35, 0.6, mx);
  col = mix(col, vTint * (0.35 + 0.75 * dot(col, vec3(0.33))), cloth * light * vLook.y);
  if (vLook.z > 0.5) col = mix(col, pagneMotif(vRest, vPagne) * (0.55 + 0.6 * mx), cloth * step(1.5, vZone));
  diffuseColor.rgb = col;
}`;

/** Ajoute la recoloration à un matériau standard. instanced : apparence lue dans des attributs par instance. */
function patchCharacter(mat: THREE.MeshStandardMaterial, instanced: boolean, extraVertex = ''): void {
  const uniforms = {
    uLook: { value: new THREE.Vector3(0, 0, 0) },
    uTint: { value: new THREE.Color('#ffffff') },
    uPagne: { value: new THREE.Color('#e03131') },
    uTime: { value: 0 },
  };
  mat.userData.look = uniforms;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const src = instanced
      ? 'attribute vec3 iLook;\nattribute vec3 iTint;\nattribute vec3 iPagne;\n'
      : 'uniform vec3 uLook;\nuniform vec3 uTint;\nuniform vec3 uPagne;\n';
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute float aZone;\nattribute vec3 aRest;\nuniform float uTime;\n${src}varying float vZone;\nvarying vec3 vRest;\nvarying vec3 vLook;\nvarying vec3 vTint;\nvarying vec3 vPagne;\n${extraVertex}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vZone = aZone;
        vRest = aRest;
        ${instanced ? 'vLook = iLook; vTint = iTint; vPagne = iPagne;' : 'vLook = uLook; vTint = uTint; vPagne = uPagne;'}`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vZone;\nvarying vec3 vRest;\nvarying vec3 vLook;\nvarying vec3 vTint;\nvarying vec3 vPagne;\n${PAGNE_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${RECOLOR_GLSL}`);
  };
  mat.customProgramCacheKey = () => `rbx-${instanced ? 'i' : 'u'}-${extraVertex ? 'a' : ''}`;
}

/** Applique un look aux uniformes d'un matériau de personnage. */
function setLook(mat: THREE.MeshStandardMaterial, look: Look): void {
  const u = mat.userData.look as { uLook: { value: THREE.Vector3 }; uTint: { value: THREE.Color }; uPagne: { value: THREE.Color } };
  u.uLook.value.set(look.hue, look.tint, look.pagne ? 1 : 0);
  u.uTint.value.set(look.top);
  u.uPagne.value.set(look.bottom);
}

/**
 * Prépare une base : matériau recolorable, attributs aZone (tête, haut, bas) et aRest (position de
 * repos en mètres, pieds à 0), calculés une fois depuis la pose de liaison.
 */
export function prepareBase(gltf: GLTF, id: string, sex: Sex): CharacterBase {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  let body: THREE.SkinnedMesh | undefined;
  scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh && !body) body = o as THREE.SkinnedMesh;
  });
  if (!body) throw new Error(`${id} : pas de maillage animé`);
  const g = body.geometry;
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  let minY = Infinity;
  let maxY = -Infinity;
  const world = new Float32Array(pos.count * 3);
  // Pose de liaison en repère monde (les os au repos donnent la même chose que bindMatrix).
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    body.applyBoneTransform(i, v);
    v.applyMatrix4(body.matrixWorld);
    v.toArray(world, i * 3);
    minY = Math.min(minY, v.y);
    maxY = Math.max(maxY, v.y);
  }
  const h = maxY - minY;
  const k = CHARACTER_HEIGHT / h;
  const rest = new Float32Array(pos.count * 3);
  const zone = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const y = (world[i * 3 + 1] - minY) / h;
    rest[i * 3] = world[i * 3] * k;
    rest[i * 3 + 1] = (world[i * 3 + 1] - minY) * k;
    rest[i * 3 + 2] = world[i * 3 + 2] * k;
    // Tête et cou au-dessus de 84 % ; bas du corps entre les chevilles et le bassin.
    zone[i] = y > 0.84 ? 0 : y < 0.53 && y > 0.07 ? 2 : 1;
  }
  g.setAttribute('aRest', new THREE.BufferAttribute(rest, 3));
  g.setAttribute('aZone', new THREE.BufferAttribute(zone, 1));
  const src = body.material as THREE.MeshStandardMaterial;
  const mat = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.82, metalness: 0, alphaTest: 0.5, side: THREE.DoubleSide });
  if (mat.map) mat.map.anisotropy = 4;
  patchCharacter(mat, false);
  body.material = mat;
  body.frustumCulled = false;
  return { scene, id, sex, height: h, minY };
}

/** Animations partagées (anims.glb) : « Idle », « Walk »… choisies selon le sexe du personnage. */
export class AnimationBank {
  readonly clips = new Map<string, THREE.AnimationClip>();
  constructor(gltf: GLTF) {
    // Pistes d'os absents des modèles (aides de 3ds Max) retirées : sinon un avertissement par instance.
    for (const c of gltf.animations) {
      c.tracks = c.tracks.filter((t) => !/Footsteps|MotionExtraction/.test(t.name));
      this.clips.set(c.name, c);
    }
  }
  /** name : Idle, Walk, Run, Talk, Wave, Phone, Carry, Sit, SitYawn, Standup. */
  get(name: string, sex: Sex = 'm'): THREE.AnimationClip | undefined {
    const key = name.replace(/[A-Z]/g, (c: string, i: number) => (i ? '_' : '') + c.toLowerCase());
    return this.clips.get(`${sex}_${key}`) ?? this.clips.get(`m_${key}`) ?? this.clips.get(`f_${key}`);
  }
}

/** Clone une base avec son look, à sa taille réelle. Renvoie un groupe (pieds à y = 0). */
export function instantiate(base: CharacterBase, look: Look, castShadow = true): { holder: THREE.Group; model: THREE.Object3D; body: THREE.SkinnedMesh } {
  const model = SkeletonUtils.clone(base.scene);
  let body!: THREE.SkinnedMesh;
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const src = m.material as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({ map: src.map, roughness: 0.82, metalness: 0, alphaTest: 0.5, side: THREE.DoubleSide });
    patchCharacter(mat, false);
    setLook(mat, look);
    m.material = mat;
    m.castShadow = castShadow;
    m.frustumCulled = false;
    body = m;
  });
  const target = (base.sex === 'f' ? 1.66 : CHARACTER_HEIGHT) * look.scale;
  const s = target / base.height;
  model.scale.multiplyScalar(s);
  model.position.y = -base.minY * s;
  const holder = new THREE.Group();
  holder.add(model);
  holder.userData.height = target;
  addAccessory(model, holder, look, target);
  return { holder, model, body };
}

/**
 * Pose figée pour la foule instanciée : géométrie statique (peau calculée une fois) à la taille réelle,
 * pieds au sol, avec ses attributs uv, aZone et aRest.
 */
export function bakePose(base: CharacterBase, clip: THREE.AnimationClip | undefined, time: number): THREE.BufferGeometry {
  const model = SkeletonUtils.clone(base.scene);
  let body!: THREE.SkinnedMesh;
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) body = o as THREE.SkinnedMesh;
  });
  if (clip) {
    const mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(clip).play();
    mixer.update(time);
  }
  const target = base.sex === 'f' ? 1.66 : CHARACTER_HEIGHT;
  const s = target / base.height;
  model.scale.multiplyScalar(s);
  model.position.y = -base.minY * s;
  model.updateMatrixWorld(true);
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
  g.setAttribute('uv', src.getAttribute('uv').clone());
  g.setAttribute('aZone', src.getAttribute('aZone').clone());
  g.setAttribute('aRest', src.getAttribute('aRest').clone());
  g.setIndex(src.index!.clone());
  g.computeVertexNormals();
  return g;
}

/**
 * Gestes des figées dans le shader (pose de repos : pieds à 0, bras en A).
 * iAnim = (phase, amplitude du bras droit, amplitude du buste).
 */
const CROWD_ANIM = `
attribute vec3 iAnim;
mat3 anRx;
mat3 anRy;
void crowdAnim(vec3 rest) {
  float anPh = iAnim.x;
  float anCyc = fract(uTime / 7.0 + anPh);
  float anGive = smoothstep(0.0, 0.08, anCyc) * (1.0 - smoothstep(0.24, 0.34, anCyc));
  float anArm = -(anGive * 1.2 + 0.1 * (1.0 - anGive) * (0.5 + 0.5 * sin(uTime * 2.1 + anPh * 40.0))) * iAnim.y;
  anArm *= smoothstep(0.2, 0.3, -rest.x) * step(0.8, rest.y);
  float anTw = iAnim.z * (0.4 * sin(uTime * 0.43 + anPh * 6.2832) + 0.15 * sin(uTime * 1.3 + anPh * 17.0));
  anTw *= smoothstep(0.85, 1.05, rest.y);
  float ca = cos(anArm);
  float sa = sin(anArm);
  anRx = mat3(1.0, 0.0, 0.0, 0.0, ca, sa, 0.0, -sa, ca);
  float ct = cos(anTw);
  float st = sin(anTw);
  anRy = mat3(ct, 0.0, -st, 0.0, 1.0, 0.0, st, 0.0, ct);
}`;

/** Matériau de foule instanciée : apparence par instance (iLook, iTint, iPagne) et gestes (iAnim). */
export function crowdMaterial(map: THREE.Texture | null): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.85, alphaTest: 0.5, side: THREE.DoubleSide });
  patchCharacter(mat, true, CROWD_ANIM);
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    base.call(mat, s, r);
    s.vertexShader = s.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\ncrowdAnim(aRest);\nobjectNormal = anRy * (anRx * objectNormal);')
      .replace(
        'vZone = aZone;',
        // Épaule droite, à hauteur d'épaule d'une personne de 1,66 à 1,75 m.
        'vZone = aZone;\nvec3 anPiv = vec3(-0.18, 1.38, 0.0);\ntransformed = anRy * (anRx * (transformed - anPiv) + anPiv);',
      );
  };
  mat.userData.uTime = (mat.userData.look as { uTime: { value: number } }).uTime;
  return mat;
}

export interface LookAttributes {
  iLook: THREE.InstancedBufferAttribute;
  iTint: THREE.InstancedBufferAttribute;
  iPagne: THREE.InstancedBufferAttribute;
  iAnim: THREE.InstancedBufferAttribute;
}

/** Attributs d'apparence par instance pour la foule (à remplir avec writeLook). */
export function lookAttributes(g: THREE.BufferGeometry, count: number): LookAttributes {
  const make = (): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const a: LookAttributes = { iLook: make(), iTint: make(), iPagne: make(), iAnim: make() };
  for (const [k, v] of Object.entries(a)) g.setAttribute(k, v);
  return a;
}

const _c = new THREE.Color();
export function writeLook(a: LookAttributes, n: number, look: Look, anim: readonly number[]): void {
  a.iLook.setXYZ(n, look.hue, look.tint, look.pagne ? 1 : 0);
  _c.set(look.top);
  a.iTint.setXYZ(n, _c.r, _c.g, _c.b);
  _c.set(look.bottom);
  a.iPagne.setXYZ(n, _c.r, _c.g, _c.b);
  a.iAnim.setXYZ(n, anim[0], anim[1], anim[2]);
}

// ---------- Os : noms Rocketbox (« Bip01 ») ----------

const BONES: Record<string, string> = {
  Head: 'Bip01_Head',
  Neck: 'Bip01_Neck',
  Torso: 'Bip01_Spine2',
  Abdomen: 'Bip01_Spine1',
  Hips: 'Bip01_Pelvis',
  'UpperLeg.L': 'Bip01_L_Thigh',
  'LowerLeg.L': 'Bip01_L_Calf',
  'Foot.L': 'Bip01_L_Foot',
  'UpperArm.L': 'Bip01_L_UpperArm',
  'LowerArm.L': 'Bip01_L_Forearm',
  'Fist.L': 'Bip01_L_Hand',
  'UpperLeg.R': 'Bip01_R_Thigh',
  'LowerLeg.R': 'Bip01_R_Calf',
  'Foot.R': 'Bip01_R_Foot',
  'UpperArm.R': 'Bip01_R_UpperArm',
  'LowerArm.R': 'Bip01_R_Forearm',
  'Fist.R': 'Bip01_R_Hand',
};

/** Cherche un os par son nom générique (Head, UpperArm.L…) ou son nom Rocketbox. */
function findBone(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  const n = BONES[name] ?? name;
  const want = [n, THREE.PropertyBinding.sanitizeNodeName(n)];
  let found: THREE.Object3D | undefined;
  root.traverse((o) => {
    if (!found && want.includes(o.name)) found = o;
  });
  return found;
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

/** Tissu wax en Canvas (foulards, tortillons, casquette achetée), dans la couleur donnée. */
const wraps = new Map<string, THREE.CanvasTexture>();
function wrapTexture(color: string): THREE.CanvasTexture {
  let t = wraps.get(color);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 64, 64);
  const alt = new THREE.Color(color).offsetHSL(0.45, 0, 0.1).getStyle();
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 ? alt : '#ffd43b';
      ctx.beginPath();
      ctx.arc(x * 16 + 8 + (y % 2) * 8, y * 16 + 8, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  wraps.set(color, t);
  return t;
}

/** Accessoires : foulard noué (gele) ou casquette. La bassine est posée par createPorteuse. */
function addAccessory(model: THREE.Object3D, holder: THREE.Group, look: Look, height: number): void {
  if (look.acc === 'none' || look.acc === 'bassine') return;
  const head = findBone(model, 'Head');
  if (!head) return;
  holder.updateMatrixWorld(true);
  const hp = new THREE.Vector3();
  head.getWorldPosition(hp);
  const r = height * 0.068;
  const g = new THREE.Group();
  if (look.acc === 'foulard') {
    const mat = new THREE.MeshStandardMaterial({ map: wrapTexture(look.top), roughness: 0.9 });
    const wrap = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), mat);
    wrap.scale.set(1, 1.15, 1.08);
    // Le nœud qui se dresse sur le dessus, comme un gele.
    const knot = new THREE.Mesh(new THREE.TorusGeometry(r * 0.55, r * 0.22, 6, 12), mat);
    knot.position.set(0, r * 0.95, -r * 0.15);
    knot.rotation.x = 1.1;
    g.add(wrap, knot);
  } else {
    const mat = new THREE.MeshStandardMaterial({ color: look.top, roughness: 0.75 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r * 1.08, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    dome.scale.set(1, 0.7, 1.06);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.85, 0.015, 14, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: look.bottom, roughness: 0.6 }));
    visor.position.set(0, 0, r * 0.85);
    visor.rotation.x = 0.12;
    g.add(dome, visor);
  }
  attach(head, g, new THREE.Vector3(hp.x, height - r * (look.acc === 'foulard' ? 1.0 : 0.62), hp.z + r * 0.05), holder);
}

// ---------- Koffi ----------

export interface KoffiView {
  object: THREE.Group;
  /** Main droite (os), pour les échanges billet / article. */
  hand: THREE.Object3D | null;
  setBagFill(n: number, capacity: number): void;
  /** Réaction jouée une fois : chute puis relève (zem), bousculade (porteuse), ramassage. */
  react(kind: 'down' | 'bump' | 'pick'): void;
  update(dt: number, speed: number, turnRate: number): void;
  /** Accessoires achetés (casquette en wax, lunettes, bracelet). */
  setCosmetics(owned: string[]): void;
  /** À pied, à vélo ou à moto. */
  setVehicle(kind: 'pied' | 'velo' | 'moto'): void;
  /** Animation imposée (réveil, téléphone…) à la place de la marche ; null pour revenir à la normale. */
  setOverride(name: string | null, loop?: boolean): void;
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

export function createKoffi(base: CharacterBase, bank: AnimationBank): KoffiView {
  const { holder, model, body } = instantiate(base, KOFFI_LOOK);
  holder.updateMatrixWorld(true);
  const H = holder.userData.height as number;

  // Contour : Koffi redessiné en aplat orange là où un étal ou un mur le cache (test de profondeur inversé).
  // Le stencil (1 là où Koffi est visible) évite que ses bras, son sac ou sa casquette ne colorent son propre corps.
  const ghostMat = new THREE.MeshBasicMaterial({
    color: '#ff7a1a',
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    depthFunc: THREE.GreaterDepth,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.NotEqualStencilFunc,
  });
  const ghost = new THREE.SkinnedMesh(body.geometry, ghostMat);
  ghost.bind(body.skeleton, body.bindMatrix);
  ghost.frustumCulled = false;
  ghost.renderOrder = 10;
  ghost.castShadow = ghost.receiveShadow = false;
  body.parent?.add(ghost);
  ghost.position.copy(body.position);
  ghost.quaternion.copy(body.quaternion);
  ghost.scale.copy(body.scale);

  // Casquette indigo (visière orange) par-dessus les tresses ; lunettes et bracelet achetés.
  const capMat = new THREE.MeshStandardMaterial({ color: '#3b2f8f', roughness: 0.7 });
  let wax: THREE.CanvasTexture | null = null;
  const glasses = new THREE.Group();
  glasses.visible = false;
  const bracelet = new THREE.Group();
  bracelet.visible = false;
  const head = findBone(model, 'Head');
  if (head) {
    const hp = new THREE.Vector3();
    head.getWorldPosition(hp);
    const r = H * 0.072;
    const cap = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
    dome.scale.set(1.02, 0.66, 1.08);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.85, 0.02, 18, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: '#ff8c1a', roughness: 0.6 }));
    visor.position.set(0, 0.005, r * 0.88);
    visor.rotation.x = 0.12;
    cap.add(dome, visor);
    cap.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    attach(head, cap, new THREE.Vector3(hp.x, H - r * 0.55, hp.z + r * 0.05), holder);
    const lensMat = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.1, metalness: 0.6 });
    for (const sx of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, 0.012, 14).rotateX(Math.PI / 2), lensMat);
      lens.position.set(sx * r * 0.36, 0, 0);
      glasses.add(lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(r * 1.4, 0.012, 0.012), lensMat);
    bridge.position.y = r * 0.15;
    glasses.add(bridge);
    attach(head, glasses, new THREE.Vector3(hp.x, H - r * 1.35, hp.z + r * 0.95), holder);
  }
  const wrist = findBone(model, 'Fist.L');
  if (wrist) {
    const beadGeo = new THREE.SphereGeometry(0.012, 6, 4);
    const beadMats = ['#ffd43b', '#2f9e44'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 }));
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const bead = new THREE.Mesh(beadGeo, beadMats[k % 2]);
      bead.position.set(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04);
      bracelet.add(bead);
    }
    const wp = new THREE.Vector3();
    wrist.getWorldPosition(wp);
    attach(wrist, bracelet, wp, holder);
  }

  // Sac en bandoulière, sur la hanche droite.
  const torso = findBone(model, 'Abdomen');
  const bag = new THREE.Group();
  const bagBody = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.12), new THREE.MeshStandardMaterial({ color: '#d9a531', roughness: 0.85 }));
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.1, 0.13), new THREE.MeshStandardMaterial({ color: '#9c6b16', roughness: 0.85 }));
  flap.position.y = 0.1;
  bagBody.add(flap);
  bagBody.castShadow = true;
  // Bandoulière : boucle elliptique autour du buste, de la hanche droite à l'épaule gauche.
  const loop = new THREE.CatmullRomCurve3(
    Array.from({ length: 16 }, (_, k) => {
      const a = (k / 16) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * 0.34, 0, Math.sin(a) * 0.15);
    }),
    true,
  );
  const strap = new THREE.Mesh(new THREE.TubeGeometry(loop, 32, 0.016, 4, true), new THREE.MeshStandardMaterial({ color: '#5c3d1e', roughness: 0.8 }));
  strap.rotation.z = 0.9;
  strap.position.set(0.2, 0.27, -0.01);
  bag.add(bagBody, strap);
  if (torso) {
    const tp = new THREE.Vector3();
    torso.getWorldPosition(tp);
    attach(torso, bag, new THREE.Vector3(tp.x - 0.24, 0.95, tp.z + 0.02), holder);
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
  const groundY = model.position.y;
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
    const clip = bank.get(name, 'm');
    if (!clip) return null;
    const a = mixer.clipAction(clip);
    a.play();
    a.setEffectiveWeight(0);
    return a;
  };
  const idle = act('Idle');
  const walk = act('Walk');
  const run = act('Run');
  // Réactions procédurales (pas d'animation de chute dans Rocketbox) : bascule, recul, petite flexion.
  let reaction: { kind: 'down' | 'bump' | 'pick'; t: number; dur: number } | null = null;
  let override: THREE.AnimationAction | null = null;
  let lean = 0;

  // Tout ce qui fait Koffi (corps, casquette, sac, accessoires) marque le stencil là où il est visible.
  holder.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh === ghost) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      m.stencilWrite = true;
      m.stencilRef = 1;
      m.stencilFunc = THREE.AlwaysStencilFunc;
      m.stencilZPass = THREE.ReplaceStencilOp;
    }
  });

  return {
    object: holder,
    hand: findBone(model, 'Fist.R') ?? null,
    setOverride(name, loop = true) {
      const clip = name ? bank.get(name, 'm') : undefined;
      if (override && clip && override.getClip() === clip) return;
      override?.fadeOut(0.25);
      override = null;
      if (!clip) return;
      const a = mixer.clipAction(clip);
      a.reset();
      a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      a.clampWhenFinished = !loop;
      a.setEffectiveWeight(1).fadeIn(0.25).play();
      override = a;
    },
    setVehicle(kind) {
      for (const m2 of Object.values(rideMeshes)) m2.visible = false;
      if (kind === 'pied') {
        pose = null;
        model.position.set(0, groundY, 0);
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
      model.position.set(0, groundY + pose.seat.y + 0.05 - hipsY0, pose.seat.z + 0.02);
    },
    setCosmetics(owned) {
      const hasWax = owned.includes('casquette-wax');
      if (hasWax && !wax) {
        wax = wrapTexture('#f08c00').clone();
        wax.repeat.set(2, 1);
        wax.needsUpdate = true;
      }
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
      reaction = { kind, t: 0, dur: kind === 'down' ? 2 : kind === 'bump' ? 0.6 : 0.5 };
    },
    update(dt, rawSpeed, turnRate) {
      // Sur un véhicule, le corps reste en pose d'attente : jambes et bras sont recalés ensuite.
      const speed = pose ? 0 : rawSpeed;
      const loco = override ? 0 : 1;
      const wIdle = Math.max(0, 1 - speed / 1.2) * loco;
      const wRun = Math.min(1, Math.max(0, (speed - 2.6) / 1.6)) * loco;
      const wWalk = Math.max(0, loco - wIdle - wRun);
      idle?.setEffectiveWeight(wIdle);
      walk?.setEffectiveWeight(wWalk);
      run?.setEffectiveWeight(wRun);
      if (walk) walk.timeScale = Math.max(0.6, speed / 1.5);
      if (run) run.timeScale = Math.max(0.8, speed / 4.5);
      mixer.update(dt);
      if (pose && !override) applyRide(dt, rawSpeed);
      let tiltX = 0;
      if (reaction) {
        reaction.t += dt;
        const k = reaction.t / reaction.dur;
        if (k >= 1) reaction = null;
        else if (reaction.kind === 'down') tiltX = k < 0.25 ? (k / 0.25) * 1.45 : k < 0.7 ? 1.45 : (1 - (k - 0.7) / 0.3) * 1.45;
        else if (reaction.kind === 'bump') tiltX = -Math.sin(k * Math.PI) * 0.25;
        else tiltX = Math.sin(k * Math.PI) * 0.35;
      }
      const targetLean = Math.max(-0.25, Math.min(0.25, -turnRate * rawSpeed * (pose ? 0.04 : 0.025)));
      lean += (targetLean - lean) * Math.min(1, dt * 8);
      model.rotation.set(tiltX, 0, lean);
      ride.rotation.z = lean;
    },
  };
}

/** Personnage animé (passant, cliente) : marche, attente, gestes. */
export interface NpcView {
  object: THREE.Group;
  update(dt: number, speed: number): void;
  /** Geste par-dessus l'attente : « Wave » (la cliente fait signe), « Talk », « Carry »… null pour arrêter. */
  gesture(name: string | null): void;
}

export function createNpc(base: CharacterBase, bank: AnimationBank, look: Look, castShadow = false): NpcView {
  const { holder, model } = instantiate(base, look, castShadow);
  const mixer = new THREE.AnimationMixer(model);
  const clip = (n: string): THREE.AnimationAction | null => {
    const c = bank.get(n, base.sex);
    return c ? mixer.clipAction(c) : null;
  };
  const idle = clip('Idle');
  const walk = clip('Walk');
  idle?.play();
  walk?.play();
  mixer.update(Math.random() * 6);
  let extra: THREE.AnimationAction | null = null;
  let extraName: string | null = null;
  return {
    object: holder,
    gesture(name) {
      if (name === extraName) return;
      extra?.fadeOut(0.3);
      extraName = name;
      extra = name ? clip(name) : null;
      extra?.reset().setEffectiveWeight(1).fadeIn(0.3).play();
    },
    update(dt, speed) {
      const w = Math.min(1, speed / 0.8);
      const g = extra ? 1 : 0;
      idle?.setEffectiveWeight((1 - w) * (1 - g));
      walk?.setEffectiveWeight(w);
      if (walk) walk.timeScale = Math.max(0.5, speed / 1.3);
      mixer.update(dt);
    },
  };
}

/** Porteuse : passante qui marche lentement avec une bassine sur la tête. */
export interface PorteuseView extends NpcView {
  setDropped(on: boolean): void;
  /** Remplace la bassine dessinée en code par un modèle (bassine de fruits de Benin3D, fond à y = 0). */
  setBasin(model: THREE.Object3D): void;
}

export function createPorteuse(base: CharacterBase, bank: AnimationBank, look: Look): PorteuseView {
  const npc = createNpc(base, bank, { ...look, acc: 'bassine' });
  const holder = npc.object;
  const model = holder.children[0];
  holder.updateMatrixWorld(true);
  const H = holder.userData.height as number;
  const basin = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide });
  const content = new THREE.Group();
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.24, 0.14, 18, 1, true), metal);
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.24, 18).rotateX(-Math.PI / 2), metal);
  bottom.position.y = -0.07;
  content.add(bowl, bottom);
  basin.add(content);
  const fruitColors = ['#f76707', '#fd7e14', '#e03131'];
  const fruitGeo = new THREE.IcosahedronGeometry(0.075, 1);
  for (let k = 0; k < 11; k++) {
    const f = new THREE.Mesh(fruitGeo, new THREE.MeshStandardMaterial({ color: fruitColors[k % 3], roughness: 0.6 }));
    const a = (k / 7) * Math.PI * 2;
    const r = k < 7 ? 0.17 : 0.06;
    f.position.set(Math.cos(a) * r, k < 7 ? 0.04 : 0.12, Math.sin(a) * r);
    content.add(f);
  }
  // Tortillon de tissu entre la tête et la bassine.
  const pad = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.035, 6, 14).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: wrapTexture(look.top), roughness: 0.9 }));
  pad.position.y = -0.1;
  basin.add(pad);
  const head = findBone(model, 'Head');
  if (head) attach(head, basin, new THREE.Vector3(0, H + 0.08, 0), holder);
  const fallen = basin.clone();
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
    setBasin(m) {
      content.clear();
      const top = m.clone();
      top.position.y = -0.08;
      content.add(top);
      fallen.clear();
      fallen.add(m.clone());
    },
  };
}

/** Policier de la circulation : uniforme Rocketbox, gilet fluo, bras qui règlent le passage. */
export interface PoliceView {
  object: THREE.Group;
  /**
   * gesture : 'flow' = bras tendus vers l'axe qui passe (avec un geste d'appel),
   * 'change' = bras droit levé, on va changer.
   */
  update(dt: number, gesture: 'flow' | 'change'): void;
}

export function createPolice(base: CharacterBase, bank: AnimationBank): PoliceView {
  const npc = createNpc(base, bank, POLICE_LOOK, true);
  const holder = npc.object;
  const model = holder.children[0];
  holder.updateMatrixWorld(true);
  const torso = findBone(model, 'Torso');
  if (torso) {
    const tp = new THREE.Vector3();
    torso.getWorldPosition(tp);
    const vest = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.19, 0.42, 14, 1, true),
      new THREE.MeshStandardMaterial({ color: '#c6f432', roughness: 0.6, side: THREE.DoubleSide, emissive: '#3a4a00' }),
    );
    vest.scale.set(1, 1, 0.72);
    attach(torso, vest, new THREE.Vector3(tp.x, tp.y - 0.05, tp.z + 0.01), holder);
  }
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
        if (gesture === 'change' && arm.side === -1) {
          dir.set(-0.25, 1, 0.1);
          aim(arm.upper, arm.lower, dir, blend);
          aim(arm.lower, arm.fist, dir, blend);
        } else {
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
