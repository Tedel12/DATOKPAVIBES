// Personnages animés de Benin3D (modèles Tripo de Murielle K. Pinso, ~13 500 triangles, squelette « Hip »),
// et bassines de fruits. Chargés après le départ de la partie (hors du premier chargement), jamais en
// qualité basse : sans eux, le jeu garde les personnages Rocketbox.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { loadBeninModel } from './loader';
import type { NpcView } from './characters';

export interface TripoBase {
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  /** Hauteur debout (unités du modèle), sol, rotation qui le tourne face à +z. */
  height: number;
  ground: number;
  rot: number;
}

export interface TripoCast {
  people: TripoBase[];
  basins: THREE.Object3D[];
}

// Les clips de Tripo déplacent parfois tout le corps (le salut fait deux pas en avant) : le jeu
// déplace lui-même ses personnages, on garde le bassin à sa place, seule sa hauteur bouge.
function inPlace(clips: THREE.AnimationClip[]): void {
  for (const clip of clips)
    for (const t of clip.tracks) {
      if (!t.name.endsWith('Hip.position')) continue;
      const v = t.values;
      let up = 0;
      for (let k = 1; k < 3; k++) if (Math.abs(v[k]) > Math.abs(v[up])) up = k;
      for (let i = 3; i < v.length; i += 3) for (let k = 0; k < 3; k++) if (k !== up) v[i + k] = v[k];
    }
}

async function loadPerson(name: string): Promise<TripoBase> {
  const g = await loadBeninModel(name);
  inPlace(g.animations);
  const clips = new Map(g.animations.map((c) => [c.name, c]));
  const scene = g.scene;
  // Mesures dans la pose d'attente : hauteur, sol, sens du regard (du talon vers les orteils).
  const mixer = new THREE.AnimationMixer(scene);
  const idle = clips.get('idle');
  if (idle) {
    mixer.clipAction(idle).play();
    mixer.update(0);
  }
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.computeBoundingBox();
    box.union(m.boundingBox!.clone().applyMatrix4(m.matrixWorld));
  });
  const fwd = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (const s of ['L', 'R']) {
    const foot = scene.getObjectByName(`${s}_Foot`);
    const toe = scene.getObjectByName(`${s}_ToeBase`);
    if (foot && toe) fwd.add(toe.getWorldPosition(a).sub(foot.getWorldPosition(b)));
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  return {
    scene,
    clips,
    height: box.max.y - box.min.y,
    ground: box.min.y,
    rot: fwd.lengthSq() > 1e-8 ? -Math.atan2(fwd.x, fwd.z) : 0,
  };
}

/** Bassine posée à plat, centrée, fond à y = 0, de 0,6 m de large. */
async function loadBasin(name: string): Promise<THREE.Object3D> {
  const s = (await loadBeninModel(name)).scene;
  const box = new THREE.Box3().setFromObject(s);
  const size = box.getSize(new THREE.Vector3());
  const k = 0.6 / Math.max(size.x, size.z);
  s.scale.setScalar(k);
  s.position.set((-(box.min.x + box.max.x) / 2) * k, -box.min.y * k, (-(box.min.z + box.max.z) / 2) * k);
  const g = new THREE.Group();
  g.add(s);
  return g;
}

/** Charge maman, vendeuse et les deux bassines ; ce qui manque est simplement absent. */
export async function loadTripoCast(): Promise<TripoCast> {
  const opt = <T,>(p: Promise<T>): Promise<T | null> =>
    p.catch((e: unknown) => {
      console.warn('Benin3D :', e);
      return null;
    });
  const [maman, vendeuse, oranges, tomates] = await Promise.all([
    opt(loadPerson('maman')),
    opt(loadPerson('vendeuse')),
    opt(loadBasin('bassine-oranges')),
    opt(loadBasin('bassine-tomates')),
  ]);
  return {
    people: [maman, vendeuse].filter((x): x is TripoBase => !!x),
    basins: [oranges, tomates].filter((x): x is THREE.Object3D => !!x),
  };
}

// Gestes du jeu (noms Rocketbox) vers les clips de Tripo.
const GESTURES: Record<string, string> = { Wave: 'salut', Talk: 'parle', Phone: 'telephone', Laugh: 'rire' };

/** Personnage Tripo au contrat de createNpc : face à +z, pieds au sol, `height` mètres. */
export function createTripoNpc(base: TripoBase, height: number, phase = 0): NpcView {
  const body = SkeletonUtils.clone(base.scene);
  const k = height / base.height;
  body.scale.setScalar(k);
  body.rotation.y = base.rot;
  body.position.y = -base.ground * k;
  const holder = new THREE.Group();
  holder.add(body);
  holder.userData.height = height;
  const mixer = new THREE.AnimationMixer(body);
  const action = (n: string): THREE.AnimationAction | null => {
    const c = base.clips.get(n);
    return c ? mixer.clipAction(c) : null;
  };
  const idle = action('idle');
  const walk = action('marche');
  idle?.play();
  walk?.setEffectiveWeight(0).play();
  mixer.update(phase);
  body.updateMatrixWorld(true);
  // Écartés du dessin hors de l'écran : sphère prise debout, élargie pour couvrir gestes et marche.
  body.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.castShadow = false;
    m.receiveShadow = false;
    m.computeBoundingSphere();
    m.boundingSphere!.radius *= 1.8;
    m.frustumCulled = true;
  });
  let extra: THREE.AnimationAction | null = null;
  let extraName: string | null = null;
  return {
    object: holder,
    gesture(name) {
      if (name === extraName) return;
      extra?.fadeOut(0.3);
      extraName = name;
      extra = name ? action(GESTURES[name] ?? name) : null;
      extra?.reset().setEffectiveWeight(1).fadeIn(0.3).play();
    },
    update(dt, speed) {
      const w = Math.min(1, speed / 0.8);
      const g = extra ? 1 : 0;
      idle?.setEffectiveWeight((1 - w) * (1 - g));
      walk?.setEffectiveWeight(w * (1 - g));
      if (walk) walk.timeScale = Math.max(0.5, speed / 1.3);
      mixer.update(dt);
    },
  };
}
