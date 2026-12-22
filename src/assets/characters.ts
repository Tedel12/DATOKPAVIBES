// Personnages : base humanoïde Quaternius (CC0), un seul squelette, animations partagées.
// Koffi est retexturé (peau, t-shirt orange vif, jean) avec casquette et sac en bandoulière.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const CHARACTER_HEIGHT = 1.75;

export interface CharacterLook {
  Skin?: string;
  Shirt?: string;
  Pants?: string;
  Belt?: string;
  Hair?: string;
}

export const KOFFI_LOOK: CharacterLook = {
  Skin: '#7a4a2e',
  Shirt: '#ff6a00',
  Pants: '#2f3e6e',
  Belt: '#3b2a1e',
  Hair: '#17100c',
};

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

/** Clone une base, applique une tenue et une taille. */
export function instantiate(base: GLTF, look: CharacterLook): THREE.Object3D {
  const root = SkeletonUtils.clone(base.scene);
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mesh.material = mats.map((m) => {
      const mat = (m as THREE.MeshStandardMaterial).clone();
      const key = mat.name as keyof CharacterLook;
      if (look[key]) mat.color.set(look[key]!);
      mat.roughness = 0.75;
      mat.metalness = 0;
      mat.side = THREE.FrontSide;
      return mat;
    }) as unknown as THREE.Material;
    if (Array.isArray(mesh.material) && mesh.material.length === 1) mesh.material = mesh.material[0];
    mesh.castShadow = true;
    mesh.frustumCulled = false;
  });
  // Mise à l'échelle : hauteur réelle 1,75 m, pieds au sol.
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true);
  const h = box.max.y - box.min.y;
  root.scale.multiplyScalar(CHARACTER_HEIGHT / h);
  root.position.y = (-box.min.y * CHARACTER_HEIGHT) / h;
  const holder = new THREE.Group();
  holder.add(root);
  return holder;
}

function findBone(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  let found: THREE.Object3D | undefined;
  root.traverse((o) => {
    if (!found && (o as THREE.Bone).isBone && o.name === name) found = o;
  });
  return found;
}

/** Attache un objet à un os, posé à une position et une orientation monde données. */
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

export interface KoffiView {
  object: THREE.Group;
  /** Sac : grossit avec le nombre d'articles. */
  setBagFill(n: number, capacity: number): void;
  update(dt: number, speed: number, turnRate: number): void;
}

export function createKoffi(base: GLTF, bank: AnimationBank): KoffiView {
  const holder = instantiate(base, KOFFI_LOOK) as THREE.Group;
  const model = holder.children[0];
  holder.updateMatrixWorld(true);

  // Casquette : calotte indigo et visière orange, posée sur le haut de la tête.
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
    const capMat = new THREE.MeshStandardMaterial({ color: '#3b2f8f', roughness: 0.7 });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(headH * 0.48, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
    dome.scale.set(1.02, 0.62, 1.06);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(headH * 0.36, headH * 0.36, 0.02, 14, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: '#ff8c1a', roughness: 0.6 }));
    visor.position.set(0, 0.005, headH * 0.36);
    visor.rotation.x = 0.12;
    cap.add(dome, visor);
    cap.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    attach(head, cap, new THREE.Vector3(hp.x, top - headH * 0.24, hp.z + headH * 0.02), holder);
  }

  // Sac en bandoulière : sur la hanche droite, avec sa sangle.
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

  // Animations : attente, marche, course mélangées selon la vitesse.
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
  let lean = 0;

  return {
    object: holder,
    setBagFill(n, capacity) {
      const s = 1 + (Math.min(n, capacity) / capacity) * 0.6;
      bagBody.scale.set(s, s, 1 + (s - 1) * 1.5);
    },
    update(dt, speed, turnRate) {
      const wIdle = Math.max(0, 1 - speed / 1.2);
      const wRun = Math.min(1, Math.max(0, (speed - 2.2) / 1.6));
      const wWalk = Math.max(0, 1 - wIdle - wRun);
      idle?.setEffectiveWeight(wIdle);
      walk?.setEffectiveWeight(wWalk);
      run?.setEffectiveWeight(wRun);
      if (walk) walk.timeScale = Math.max(0.6, speed / 1.8);
      if (run) run.timeScale = Math.max(0.8, speed / 5);
      mixer.update(dt);
      // Pencher dans les virages.
      const targetLean = Math.max(-0.25, Math.min(0.25, -turnRate * speed * 0.025));
      lean += (targetLean - lean) * Math.min(1, dt * 8);
      model.rotation.z = lean;
    },
  };
}
