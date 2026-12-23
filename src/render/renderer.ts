// Moteur de rendu WebGL : tone mapping, ombres, densité de pixels plafonnée.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { QualitySettings } from '../core/quality';

export function createRenderer(canvas: HTMLCanvasElement, q: QualitySettings): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: q.level !== 'low', powerPreference: 'high-performance', stencil: true });
  applyQuality(r, q);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.type = THREE.PCFShadowMap; // PCFSoft retiré de Three.js r18x : PCF + rayon (voir lights.ts)
  return r;
}

export function applyQuality(r: THREE.WebGLRenderer, q: QualitySettings): void {
  r.setPixelRatio(Math.min(devicePixelRatio, q.maxDpr));
  r.shadowMap.enabled = q.shadows;
}

/** Carte d'environnement générée dans le code (aucune image HDR à télécharger). */
export function makeEnvironment(r: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(r);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return env;
}
