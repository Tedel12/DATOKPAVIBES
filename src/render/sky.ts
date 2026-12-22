// Ciel en dégradé (sphère, shader minimal) : halo du soleil, puis lune et étoiles la nuit.
import * as THREE from 'three';

export class Sky {
  readonly mesh: THREE.Mesh;
  private uniforms = {
    top: { value: new THREE.Color('#5a78b8') },
    horizon: { value: new THREE.Color('#ffb36b') },
    sunDir: { value: new THREE.Vector3(-0.8, 0.15, 0.3).normalize() },
    moon: { value: 0 },
  };
  constructor() {
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform float moon; varying vec3 vDir;
        float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
        float fbm(vec2 p){ float v = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.1; a *= 0.5; } return v; }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 c = mix(horizon, top, pow(h, 0.55));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          vec3 sunCol = mix(vec3(1.0, 0.92, 0.7), vec3(0.85, 0.9, 1.0), moon);
          float disc = mix(smoothstep(0.9975, 0.9985, s) * 2.2 + pow(s, 400.0), smoothstep(0.9993, 0.9996, s) * 1.6, moon);
          c += sunCol * (disc + pow(s, 12.0) * mix(0.35, 0.08, moon));
          // Brume chaude et poussiéreuse au ras de l'horizon, plus forte côté soleil.
          float haze = exp(-h * 9.0);
          c = mix(c, horizon * 1.15 + sunCol * pow(s, 4.0) * 0.35 * (1.0 - moon), haze * 0.55);
          // Nuages effilochés, éclairés par le bas côté soleil.
          vec2 cp = d.xz / max(d.y, 0.06) * 1.6;
          float cl = smoothstep(0.52, 0.78, fbm(cp * vec2(0.7, 2.2) + 3.0)) * smoothstep(0.02, 0.18, d.y) * (1.0 - smoothstep(0.5, 0.9, d.y));
          vec3 cloudCol = mix(mix(top, horizon, 0.6) * 0.85, sunCol * vec3(1.0, 0.62, 0.45), pow(s, 3.0) * (1.0 - moon));
          c = mix(c, cloudCol, cl * 0.75);
          // Étoiles : points pseudo-aléatoires sur une grille de directions.
          vec3 g = floor(d * 180.0);
          float st = step(0.9965, hash(g)) * smoothstep(0.05, 0.35, d.y) * moon;
          c += vec3(st) * (0.6 + 0.4 * hash(g + 3.0));
          if (d.y < 0.0) c = horizon;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(250, 32, 16), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
  }
  set(top: THREE.ColorRepresentation, horizon: THREE.ColorRepresentation, sunDir: THREE.Vector3, moon = 0): void {
    this.uniforms.top.value.set(top);
    this.uniforms.horizon.value.set(horizon);
    this.uniforms.sunDir.value.copy(sunDir).normalize();
    this.uniforms.moon.value = moon;
  }
}
