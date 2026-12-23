// Chargement des assets : GLTFLoader + meshopt, textures WebP. Mesure du poids chargé.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { Quality } from '../core/quality';

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();
const base = import.meta.env.BASE_URL;

const cache = new Map<string, Promise<GLTF>>();
export function loadGltf(name: string): Promise<GLTF> {
  let p = cache.get(name);
  if (!p) {
    p = gltfLoader.loadAsync(`${base}assets/${name}.glb`);
    cache.set(name, p);
  }
  return p;
}

/** Personnages Rocketbox convertis par scripts/rocketbox.mjs (public/models/characters/). */
export function loadModel(name: string): Promise<GLTF> {
  const key = `models/${name}`;
  let p = cache.get(key);
  if (!p) {
    p = gltfLoader.loadAsync(`${base}models/characters/${name}.glb`);
    cache.set(key, p);
  }
  return p;
}

/** Personnages et accessoires Tripo de Benin3D (scripts/benin3d.mjs : public/models/benin/). */
export function loadBeninModel(name: string): Promise<GLTF> {
  const key = `benin/${name}`;
  let p = cache.get(key);
  if (!p) {
    p = gltfLoader.loadAsync(`${base}models/benin/${name}.glb`);
    cache.set(key, p);
  }
  return p;
}

export async function loadTexture(name: string, quality: Quality, srgb = true): Promise<THREE.Texture> {
  const dir = quality === 'low' ? 'tex/low/' : 'tex/';
  const t = await texLoader.loadAsync(`${base}assets/${dir}${name}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Textures photo de Benin3D (scripts/benin3d.mjs) : public/assets/benin/, plus petites en basse qualité. */
export async function loadBeninTexture(name: string, quality: Quality, srgb = false): Promise<THREE.Texture> {
  const dir = quality === 'low' ? 'benin/low/' : 'benin/';
  const t = await texLoader.loadAsync(`${base}assets/${dir}${name}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // Les « détails » sont des valeurs autour du gris moyen, pas des couleurs : pas de conversion sRGB.
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = quality === 'low' ? 2 : 8;
  return t;
}

/** Poids total téléchargé (octets) d'après les entrées de performance du navigateur. */
export function loadedBytes(): number {
  let total = 0;
  for (const e of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
    total += e.transferSize || e.encodedBodySize || 0;
  }
  return total;
}
