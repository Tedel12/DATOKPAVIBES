// Poussière en suspension autour de Koffi : petits points qui dérivent et brillent dans le soleil bas,
// puis dans la lumière des ampoules la nuit. Une seule géométrie, un appel de dessin.
import * as THREE from 'three';

const BOX = 22;

export class Dust {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;

  constructor(count: number) {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = Math.random() * BOX;
      pos[i * 3 + 1] = Math.random() * 6;
      pos[i * 3 + 2] = Math.random() * BOX;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color('#ffd6a0') }, uAlpha: { value: 0.5 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `uniform float uTime; uniform vec3 uCenter; attribute float aSeed; varying float vA;
        void main(){
          // Les grains se déplacent lentement et bouclent dans une boîte centrée sur Koffi.
          vec3 p = position + vec3(uTime * (0.25 + aSeed * 0.3), sin(uTime * 0.6 + aSeed * 30.0) * 0.4, uTime * 0.12);
          p.xz = mod(p.xz - uCenter.xz + ${BOX / 2}.0, ${BOX}.0) + uCenter.xz - ${BOX / 2}.0;
          p.y = mod(p.y, 6.0) + 0.2;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (1.5 + aSeed * 2.5) * 22.0 / -mv.z;
          vA = (0.4 + 0.6 * fract(aSeed * 7.3)) * smoothstep(${BOX / 2}.0, 4.0, length(p.xz - uCenter.xz));
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(uColor, (1.0 - d * 2.0) * vA * uAlpha); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  update(t: number, center: THREE.Vector3, sunColor: THREE.Color, night: number): void {
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uCenter.value.copy(center);
    this.mat.uniforms.uColor.value.copy(sunColor).lerp(new THREE.Color('#ffc978'), night);
    this.mat.uniforms.uAlpha.value = 0.55 - night * 0.25;
  }
}
