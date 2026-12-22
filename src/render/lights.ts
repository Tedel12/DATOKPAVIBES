// Lumières : soleil directionnel (ombre 1024 px qui suit Koffi) + lumière hémisphérique.
import * as THREE from 'three';
import type { QualitySettings } from '../core/quality';

export class Lights {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  /** Direction vers le soleil. */
  readonly sunDir = new THREE.Vector3(-0.8, 0.32, 0.35).normalize();

  constructor(scene: THREE.Scene, q: QualitySettings) {
    this.hemi = new THREE.HemisphereLight('#ffd9b0', '#6b4f3a', 1.1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffbe7a', 2.6);
    this.sun.castShadow = q.shadows;
    this.sun.shadow.mapSize.set(1024, 1024);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -16;
    c.right = c.top = 16;
    c.near = 1;
    c.far = 80;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun, this.sun.target);
  }

  /** L'ombre suit Koffi : la lumière se place dans la direction du soleil, autour de lui. */
  follow(p: THREE.Vector3): void {
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(this.sunDir, 40);
  }
}
