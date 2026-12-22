// Repères 3D : pastilles d'articles (billboards instanciés, 1 draw call), cercles au sol,
// anneau de ramassage autour de Koffi.
import * as THREE from 'three';
import { ITEMS } from '../world/catalog';
import { iconImage } from '../ui/icons';

const COLS = 6;
const ROWS = 3;
const TILE = 128;

/** Atlas des pastilles : disque blanc, liseré orange, icône de l'article. */
export async function makeItemAtlas(): Promise<{ texture: THREE.CanvasTexture; slot: Map<string, number> }> {
  const c = document.createElement('canvas');
  c.width = COLS * TILE;
  c.height = ROWS * TILE;
  const ctx = c.getContext('2d')!;
  const slot = new Map<string, number>();
  const imgs = await Promise.all(ITEMS.map((i) => iconImage(i.id, 84)));
  ITEMS.forEach((it, k) => {
    slot.set(it.id, k);
    const x = (k % COLS) * TILE + TILE / 2;
    const y = Math.floor(k / COLS) * TILE + TILE / 2;
    ctx.beginPath();
    ctx.arc(x, y, 58, 0, Math.PI * 2);
    ctx.fillStyle = '#ff6a00';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 50, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.drawImage(imgs[k], x - 42, y - 42, 84, 84);
  });
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, slot };
}

const MAX = 48;

export class Markers {
  readonly group = new THREE.Group();
  private geo: THREE.InstancedBufferGeometry;
  private iPos: THREE.InstancedBufferAttribute;
  private iUv: THREE.InstancedBufferAttribute;
  private rings: THREE.InstancedMesh;
  private ringMat: THREE.MeshBasicMaterial;
  private pick: THREE.Mesh;
  private pickMat: THREE.ShaderMaterial;
  private t = 0;

  constructor(
    atlas: THREE.Texture,
    private slot: Map<string, number>,
  ) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.iUv = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
    this.geo.setAttribute('iPos', this.iPos);
    this.geo.setAttribute('iUv', this.iUv);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: atlas }, time: { value: 0 } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        attribute vec3 iPos; attribute vec2 iUv; uniform float time; varying vec2 vUv;
        void main() {
          vec4 mv = modelViewMatrix * vec4(iPos + vec3(0.0, sin(time * 3.0 + iPos.x) * 0.08, 0.0), 1.0);
          float s = 0.85 * max(1.0, -mv.z / 14.0);
          mv.xy += position.xy * s;
          vUv = iUv + uv * vec2(${(1 / COLS).toFixed(6)}, ${(1 / ROWS).toFixed(6)});
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D map; varying vec2 vUv;
        void main() {
          vec4 c = texture2D(map, vUv);
          if (c.a < 0.05) discard;
          gl_FragColor = c;
          #include <colorspace_fragment>
        }`,
    });
    const bill = new THREE.Mesh(this.geo, mat);
    bill.frustumCulled = false;
    bill.renderOrder = 10;
    this.group.add(bill);

    // Cercles lumineux au sol devant les étals.
    this.ringMat = new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.75, 1.0, 28).rotateX(-Math.PI / 2), this.ringMat, MAX);
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    this.group.add(this.rings);

    // Anneau de ramassage qui se remplit (0,6 s).
    this.pickMat = new THREE.ShaderMaterial({
      uniforms: { progress: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float progress; varying vec2 vUv;
        void main(){ vec2 p = vUv - 0.5; float r = length(p); if (r > 0.5 || r < 0.38) discard;
          float a = atan(p.x, -p.y) / 6.28318 + 0.5; vec3 col = a < progress ? vec3(1.0, 0.42, 0.0) : vec3(1.0);
          gl_FragColor = vec4(col, a < progress ? 0.95 : 0.35); }`,
    });
    this.pick = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6).rotateX(-Math.PI / 2), this.pickMat);
    this.pick.renderOrder = 5;
    this.pick.visible = false;
    this.group.add(this.pick);
  }

  /** Pastilles : position (au-dessus de l'étal) et article. Cercles : points de ramassage. */
  set(list: { x: number; y: number; z: number; item: string; gx: number; gz: number }[]): void {
    const n = Math.min(MAX, list.length);
    const m = new THREE.Matrix4();
    for (let k = 0; k < n; k++) {
      const l = list[k];
      this.iPos.setXYZ(k, l.x, l.y, l.z);
      const s = this.slot.get(l.item) ?? 0;
      this.iUv.setXY(k, (s % COLS) / COLS, 1 - (Math.floor(s / COLS) + 1) / ROWS);
      this.rings.setMatrixAt(k, m.makeTranslation(l.gx, 0.04, l.gz));
    }
    this.geo.instanceCount = n;
    this.iPos.needsUpdate = true;
    this.iUv.needsUpdate = true;
    this.rings.count = n;
    this.rings.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, koffi: THREE.Vector3, pickProgress: number): void {
    this.t += dt;
    ((this.group.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.time.value = this.t;
    this.ringMat.opacity = 0.45 + Math.sin(this.t * 5) * 0.2;
    this.pick.visible = pickProgress > 0;
    this.pick.position.set(koffi.x, 0.06, koffi.z);
    this.pickMat.uniforms.progress.value = pickProgress;
  }
}
