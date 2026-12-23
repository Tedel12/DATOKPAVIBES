// Post-traitement léger (qualité haute seulement) : bloom discret sur les lampes,
// étalonnage chaud et vignette. Sinon rendu direct, avec une vignette en CSS (gratuite).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVignette: { value: 0.32 }, uWarm: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVignette; uniform float uWarm; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      // Étalonnage chaud (en linéaire, avant le tone mapping) : ombres un peu bleutées, lumières dorées.
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 warm = c.rgb * vec3(1.05, 1.0, 0.92);
      vec3 cool = c.rgb * vec3(0.95, 0.98, 1.06);
      c.rgb = mix(c.rgb, mix(cool, warm, smoothstep(0.02, 0.4, l)), uWarm);
      // Vignette douce.
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - uVignette * smoothstep(0.25, 0.75, length(d * vec2(1.1, 1.0)));
      gl_FragColor = c;
    }`,
};

export class Post {
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private css: HTMLDivElement;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    parent: HTMLElement,
    enabled: boolean,
  ) {
    this.css = document.createElement('div');
    this.css.className = 'vignette';
    parent.prepend(this.css);
    this.setEnabled(enabled);
  }

  get enabled(): boolean {
    return this.composer !== null;
  }

  setEnabled(on: boolean): void {
    this.css.style.display = on ? 'none' : 'block';
    if (!on) {
      this.composer?.dispose();
      this.composer = null;
      this.bloom = null;
      return;
    }
    if (this.composer) return;
    const size = this.renderer.getSize(new THREE.Vector2());
    // Cible avec stencil : le contour de Koffi s'en sert (characters.ts).
    const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, stencilBuffer: true });
    const c = new EffectComposer(this.renderer, target);
    c.addPass(new RenderPass(this.scene, this.camera));
    // Bloom à demi-résolution : seuls les éléments très lumineux (ampoules, phares, fenêtres) brillent.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.38, 0.45, 0.92);
    c.addPass(this.bloom);
    c.addPass(new ShaderPass(GradeShader));
    c.addPass(new OutputPass());
    this.composer = c;
    this.setSize(size.x, size.y);
  }

  setSize(w: number, h: number): void {
    if (!this.composer) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.bloom?.resolution.set(w / 2, h / 2);
  }

  /** night : le bloom se renforce un peu quand les lampes s'allument. */
  render(night: number): void {
    if (this.composer) {
      if (this.bloom) this.bloom.strength = 0.25 + night * 0.35;
      this.composer.render();
    } else this.renderer.render(this.scene, this.camera);
  }
}
