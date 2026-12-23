// Pluie tropicale (d'après Benin3D, meteo.js) : traits obliques autour de la caméra, animés entièrement dans le
// shader (chute, retour en haut, boîte qui suit la caméra) : aucun calcul par goutte côté processeur.
import * as THREE from 'three';

const BOX = 13;
const HEIGHT = 12;

export class Rain {
  readonly mesh: THREE.LineSegments;
  private mat: THREE.ShaderMaterial;

  constructor(count: number) {
    const pos = new Float32Array(count * 6);
    const tail = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * BOX * 2;
      const y = Math.random() * HEIGHT;
      const z = (Math.random() - 0.5) * BOX * 2;
      pos.set([x, y, z, x, y, z], i * 6);
      tail[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aTail', new THREE.BufferAttribute(tail, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uAmount: { value: 0 },
        uColor: { value: new THREE.Color('#c9dde4') },
      },
      vertexShader: /* glsl */ `
        attribute float aTail;
        uniform float uTime;
        uniform vec3 uCam;
        varying float vA;
        void main() {
          vec3 p = position;
          // Chute à 14 m/s, vent léger ; la boîte de pluie se recentre sur la caméra.
          p.y = mod(p.y - uTime * 14.0, ${HEIGHT.toFixed(1)}) + uCam.y - 6.0;
          p.x = uCam.x + mod(p.x - uCam.x + uTime * 1.5 + ${BOX.toFixed(1)}, ${(BOX * 2).toFixed(1)}) - ${BOX.toFixed(1)};
          p.z = uCam.z + mod(p.z - uCam.z + ${BOX.toFixed(1)}, ${(BOX * 2).toFixed(1)}) - ${BOX.toFixed(1)};
          p += vec3(-0.15, 1.2, 0.0) * aTail;
          vA = 1.0 - smoothstep(${(BOX * 0.6).toFixed(1)}, ${BOX.toFixed(1)}, length(p.xz - uCam.xz));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAmount;
        uniform vec3 uColor;
        varying float vA;
        void main() { gl_FragColor = vec4(uColor, 0.7 * uAmount * vA); }`,
    });
    this.mesh = new THREE.LineSegments(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
  }

  /** amount : 0 = sec, 1 = trombe ; la nuit, la pluie prend la lumière des lampadaires (plus jaune). */
  update(time: number, cam: THREE.Vector3, amount: number, night: number): void {
    this.mesh.visible = amount > 0.01;
    if (!this.mesh.visible) return;
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uCam.value.copy(cam);
    this.mat.uniforms.uAmount.value = amount;
    this.mat.uniforms.uColor.value.set('#c9dde4').lerp(new THREE.Color('#e8d2a6'), night * 0.5);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
