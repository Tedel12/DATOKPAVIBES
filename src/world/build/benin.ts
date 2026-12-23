// Textures photo de Benin3D (reprise autorisée par l'autrice, Murielle K. Pinso ; voir assets-src/LICENCES.md) :
// atlas de façades de Cotonou et « détails » (gris moyen 128 = couleur du jeu telle quelle) pour les sols et les murs.
import * as THREE from 'three';
import type { Quality } from '../../core/quality';
import { loadBeninTexture } from '../../assets/loader';

export interface BeninTextures {
  /** Atlas 8 × 3 : rez-de-chaussée (en bas), étages, étages 2 ; alpha 0 = peinture du mur. */
  facades: THREE.Texture;
  sable: THREE.Texture;
  bitume: THREE.Texture;
  enduit: THREE.Texture;
  /** Pavés autobloquants, en couleur (sRGB). */
  trottoir: THREE.Texture;
  tole: THREE.Texture;
  dalle: THREE.Texture;
  portail: THREE.Texture;
  /** Photo de la façade du grand bâtiment du marché (jbdodane, CC BY 2.0), en couleur. */
  dantokpa: THREE.Texture;
}

export async function loadBenin(quality: Quality): Promise<BeninTextures> {
  const names = ['facades', 'sable', 'bitume', 'enduit', 'trottoir', 'tole', 'dalle', 'portail', 'dantokpa'] as const;
  const tex = await Promise.all(names.map((n) => loadBeninTexture(n, quality, n === 'facades' || n === 'trottoir' || n === 'dantokpa')));
  const out = Object.fromEntries(names.map((n, i) => [n, tex[i]])) as unknown as BeninTextures;
  // L'atlas ne se répète pas : chaque case est lue avec ses propres dérivées (textureGrad).
  out.facades.wrapS = out.facades.wrapT = THREE.ClampToEdgeWrapping;
  out.portail.wrapS = out.portail.wrapT = THREE.ClampToEdgeWrapping;
  // Façade du marché : répétée en miroir le long du bâtiment (pas de raccord visible), jamais en hauteur.
  out.dantokpa.wrapS = THREE.MirroredRepeatWrapping;
  out.dantokpa.wrapT = THREE.ClampToEdgeWrapping;
  return out;
}

/**
 * Détail photo projeté au sol en coordonnées monde (xz / scale) : la couleur du matériau est multipliée par
 * 1 + (texel × 2 − 1) × strength. S'ajoute aux patchs de shader déjà posés sur le matériau.
 */
export function addGroundDetail(mat: THREE.Material, tex: THREE.Texture, scale: number, strength: number): void {
  const prev = mat.onBeforeCompile.bind(mat);
  const key = `detail-${tex.uuid}-${scale}-${strength}`;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => prevKey() + key;
  mat.onBeforeCompile = (s, r) => {
    prev(s, r);
    s.uniforms.uDetail = { value: tex };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDetW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetW = (modelMatrix * vec4(transformed, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDetW;\nuniform sampler2D uDetail;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= max(vec3(0.0), 1.0 + (texture2D(uDetail, vDetW / ${scale.toFixed(2)}).rgb * 2.0 - 1.0) * ${strength.toFixed(2)});`,
      );
  };
  mat.needsUpdate = true;
}
