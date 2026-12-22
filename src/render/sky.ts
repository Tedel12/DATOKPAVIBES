// Ciel en dégradé (sphère, shader minimal) avec halo du soleil.
import * as THREE from 'three';

export class Sky {
  readonly mesh: THREE.Mesh;
  private uniforms = {
    top: { value: new THREE.Color('#5a78b8') },
    horizon: { value: new THREE.Color('#ffb36b') },
    sunDir: { value: new THREE.Vector3(-0.8, 0.15, 0.3).normalize() },
    sunColor: { value: new THREE.Color('#fff0c0') },
  };
  constructor() {
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y, 0.0, 1.0); vec3 c = mix(horizon, top, pow(h, 0.55));
        float s = max(dot(normalize(vDir), sunDir), 0.0); c += sunColor * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.35);
        if (vDir.y < 0.0) c = horizon; gl_FragColor = vec4(c, 1.0); #include <colorspace_fragment> }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(250, 24, 12), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }
  set(top: THREE.ColorRepresentation, horizon: THREE.ColorRepresentation, sunDir: THREE.Vector3): void {
    this.uniforms.top.value.set(top);
    this.uniforms.horizon.value.set(horizon);
    this.uniforms.sunDir.value.copy(sunDir).normalize();
  }
}
