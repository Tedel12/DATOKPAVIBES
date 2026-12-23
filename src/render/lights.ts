// Lumières et nuit qui tombe (section 8) : 3 vraies lumières au plus
// (soleil puis lune, hémisphérique, une lumière chaude autour de Koffi ou sa lampe frontale).
import * as THREE from 'three';
import type { QualitySettings } from '../core/quality';
import type { Sky } from './sky';

interface Key {
  at: number;
  top: string;
  horizon: string;
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  fog: string;
  near: number;
  far: number;
  exposure: number;
  /** Élévation du soleil / de la lune (0 = horizon). */
  elev: number;
}

// 18h, 19h, 20h, 21h, 22h.
const KEYS: Key[] = [
  { at: 0, top: '#5a78b8', horizon: '#ffb36b', sun: '#ffbe7a', sunI: 2.6, hemiSky: '#ffd9b0', hemiGround: '#6b4f3a', hemiI: 1.1, fog: '#e8a77a', near: 30, far: 105, exposure: 1.05, elev: 0.16 },
  { at: 0.25, top: '#3b3f8f', horizon: '#ff8a7a', sun: '#ff7f50', sunI: 1.3, hemiSky: '#c9a0c8', hemiGround: '#4a3550', hemiI: 0.85, fog: '#b07a9a', near: 26, far: 95, exposure: 1.1, elev: 0.05 },
  { at: 0.5, top: '#141a45', horizon: '#3a2f6b', sun: '#8fa8ff', sunI: 0.45, hemiSky: '#4a5a9a', hemiGround: '#2a2030', hemiI: 0.55, fog: '#2a2850', near: 20, far: 78, exposure: 1.2, elev: 0.55 },
  { at: 0.75, top: '#070a22', horizon: '#1d1a3d', sun: '#7f96e6', sunI: 0.3, hemiSky: '#34407a', hemiGround: '#1a1424', hemiI: 0.42, fog: '#15142e', near: 14, far: 58, exposure: 1.25, elev: 0.6 },
  { at: 1, top: '#04061a', horizon: '#141230', sun: '#7f96e6', sunI: 0.28, hemiSky: '#2c3670', hemiGround: '#140f1c', hemiI: 0.4, fog: '#100f26', near: 12, far: 54, exposure: 1.25, elev: 0.6 },
];

const Y_UP = new THREE.Vector3(0, 1, 0);
const ca = new THREE.Color();
const cb = new THREE.Color();
const mix = (a: string, b: string, t: number): THREE.Color => ca.set(a).lerp(cb.set(b), t);

const GREY = new THREE.Color('#9aa3a8');
const GREY_TOP = new THREE.Color('#5d666b');

export class Lights {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  /** Lumière chaude qui suit Koffi la nuit (les ampoules alentour), ou la lampe frontale. */
  readonly glow: THREE.SpotLight;
  readonly sunDir = new THREE.Vector3(-0.8, 0.32, 0.35).normalize();
  /** 0 = jour, 1 = pleine nuit. */
  night = 0;
  headlamp = false;
  /** Force de la pluie (0-1) : ciel gris, brume plus proche, soleil voilé. */
  rain = 0;

  constructor(
    private scene: THREE.Scene,
    q: QualitySettings,
  ) {
    this.hemi = new THREE.HemisphereLight('#ffd9b0', '#6b4f3a', 1.1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffbe7a', 2.6);
    this.sun.castShadow = q.shadows;
    this.sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -16;
    c.right = c.top = 16;
    c.near = 1;
    c.far = 80;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2.5; // ombres douces
    scene.add(this.sun, this.sun.target);
    this.glow = new THREE.SpotLight('#ffc978', 0, 16, Math.PI / 2.2, 0.8, 1.4);
    scene.add(this.glow, this.glow.target);
  }

  /** f : avancement de la soirée (0 = 18h, 1 = 22h). */
  setTime(f: number, sky: Sky, renderer: THREE.WebGLRenderer): void {
    let i = 0;
    while (i < KEYS.length - 2 && f > KEYS[i + 1].at) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const t = Math.min(1, Math.max(0, (f - a.at) / (b.at - a.at)));
    const lerp = (x: number, y: number): number => x + (y - x) * t;
    // Le soleil descend vers l'ouest ; à partir de 20h c'est la lune, plus haute, au sud-est.
    const moon = Math.min(1, Math.max(0, (f - 0.38) / 0.12));
    const elev = lerp(a.elev, b.elev);
    const sunDir = new THREE.Vector3(-0.8, elev, 0.35);
    const moonDir = new THREE.Vector3(0.45, elev, -0.6);
    this.sunDir.copy(sunDir.lerp(moonDir, moon)).normalize();
    this.sun.color.copy(mix(a.sun, b.sun, t));
    this.sun.intensity = lerp(a.sunI, b.sunI) * (moon > 0 && moon < 1 ? 0.6 + Math.abs(moon - 0.5) * 0.8 : 1);
    this.hemi.color.copy(mix(a.hemiSky, b.hemiSky, t));
    this.hemi.groundColor.copy(mix(a.hemiGround, b.hemiGround, t));
    this.hemi.intensity = lerp(a.hemiI, b.hemiI);
    const r = this.rain;
    this.sun.intensity *= 1 - 0.6 * r;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(mix(a.fog, b.fog, t)).lerp(GREY.clone().multiplyScalar(1 - this.night * 0.75), r * 0.7);
    fog.near = lerp(a.near, b.near) * (1 - 0.5 * r);
    fog.far = (lerp(a.far, b.far) + (this.headlamp ? 14 : 0)) * (1 - 0.4 * r);
    renderer.toneMappingExposure = lerp(a.exposure, b.exposure);
    const top = mix(a.top, b.top, t).clone().lerp(GREY_TOP.clone().multiplyScalar(1 - this.night * 0.8), r * 0.8);
    sky.set(top, mix(a.horizon, b.horizon, t).clone().lerp(GREY.clone().multiplyScalar(1 - this.night * 0.75), r * 0.8), this.sunDir, moon * (1 - r));
    this.night = Math.min(1, Math.max(0, (f - 0.12) / 0.4));
    this.scene.environmentIntensity = 0.35 * (1 - this.night * 0.75);
  }

  /** L'ombre suit Koffi ; la lumière chaude (ou la lampe) le suit aussi. */
  follow(p: THREE.Vector3, heading: number): void {
    // Cadre d'ombre calé sur les texels de la shadow map, dans le repère du soleil :
    // l'ombre ne « nage » plus quand Koffi bouge.
    const c = this.sun.shadow.camera;
    const texel = (c.right - c.left) / this.sun.shadow.mapSize.x;
    const fwd = this.sunDir.clone().negate();
    const right = new THREE.Vector3().crossVectors(fwd, Y_UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd);
    const u = Math.round(p.dot(right) / texel) * texel;
    const v = Math.round(p.dot(up) / texel) * texel;
    const w = p.dot(fwd);
    const snapped = right.multiplyScalar(u).add(up.multiplyScalar(v)).add(fwd.multiplyScalar(w));
    this.sun.target.position.copy(snapped);
    this.sun.position.copy(snapped).addScaledVector(this.sunDir, 40);
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    if (this.headlamp) {
      // Lampe frontale : faisceau depuis la tête vers l'avant.
      this.glow.position.set(p.x, p.y + 1.65, p.z);
      this.glow.target.position.set(p.x + fx * 8, 0, p.z + fz * 8);
      this.glow.angle = Math.PI / 5;
      this.glow.penumbra = 0.6;
      this.glow.distance = 26;
      this.glow.color.set('#fff4dc');
      this.glow.intensity = this.night * 90;
    } else {
      // Halo chaud des ampoules autour de Koffi.
      this.glow.position.set(p.x - fx * 1, p.y + 4, p.z - fz * 1);
      this.glow.target.position.set(p.x + fx * 2, 0, p.z + fz * 2);
      this.glow.angle = Math.PI / 2.4;
      this.glow.penumbra = 0.9;
      this.glow.distance = 14;
      this.glow.color.set('#ffc978');
      this.glow.intensity = this.night * 38;
    }
  }
}
