// Ce qu'on paie, on le reçoit (d'après Benin3D, remise.js) : à chaque achat, le billet part de la main de Koffi
// vers la vendeuse, en arc, puis l'article (sa pastille) revient de la main de la vendeuse à celle de Koffi,
// y reste un instant et disparaît dans le sac. Un peu plus gros que nature, pour se lire depuis la caméra.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

interface Flight {
  obj: THREE.Object3D;
  from: () => THREE.Vector3;
  to: () => THREE.Vector3;
  t: number;
  dur: number;
  hold: number;
  spin: boolean;
}

const FLIGHT = 0.7;
const SHRINK = 0.3;

export class Exchange {
  readonly group = new THREE.Group();
  private flights: Flight[] = [];
  private noteGeo: THREE.BufferGeometry;
  private noteMat: THREE.MeshLambertMaterial;
  private itemMats = new Map<string, THREE.SpriteMaterial>();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();

  constructor(private atlas: { texture: THREE.Texture; slot: Map<string, number> }) {
    // Billet : deux feuilles vertes décalées (un petit paquet de francs CFA).
    const g1 = new THREE.BoxGeometry(0.5, 0.012, 0.25);
    const g2 = new THREE.BoxGeometry(0.47, 0.012, 0.22).translate(0.015, 0.015, 0.015);
    const col = (g: THREE.BufferGeometry, c: string): THREE.BufferGeometry => {
      const n = g.getAttribute('position').count;
      const cc = new THREE.Color(c);
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [cc.r, cc.g, cc.b]).flat(), 3));
      return g;
    };
    const merged = mergeGeometries([col(g1, '#3f7f45'), col(g2, '#78b86c')])!;
    g1.dispose();
    g2.dispose();
    this.noteGeo = merged;
    this.noteMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  }

  /** Pastille de l'article : la même image que les repères au-dessus des étals (atlas 6 × 3). */
  private itemSprite(item: string): THREE.Sprite {
    let m = this.itemMats.get(item);
    if (!m) {
      const k = this.atlas.slot.get(item) ?? 0;
      const t = this.atlas.texture.clone();
      t.repeat.set(1 / 6, 1 / 3);
      t.offset.set((k % 6) / 6, 1 - (Math.floor(k / 6) + 1) / 3);
      m = new THREE.SpriteMaterial({ map: t, depthTest: true });
      this.itemMats.set(item, m);
    }
    const s = new THREE.Sprite(m);
    s.scale.setScalar(0.42);
    return s;
  }

  /** Koffi paie (billet vers la vendeuse) puis reçoit l'article. */
  buy(item: string, koffiHand: () => THREE.Vector3, vendorHand: () => THREE.Vector3): void {
    const note = new THREE.Mesh(this.noteGeo, this.noteMat);
    this.launch(note, koffiHand, vendorHand, 0, 0.25, true);
    this.launch(this.itemSprite(item), vendorHand, koffiHand, -0.55, 0.45, false);
  }

  private launch(obj: THREE.Object3D, from: () => THREE.Vector3, to: () => THREE.Vector3, t: number, hold: number, spin: boolean): void {
    obj.visible = false;
    this.group.add(obj);
    this.flights.push({ obj, from, to, t, dur: FLIGHT, hold, spin });
  }

  update(dt: number): void {
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      f.t += dt;
      if (f.t < 0) continue;
      f.obj.visible = true;
      this.a.copy(f.from());
      this.b.copy(f.to());
      if (f.t < f.dur) {
        // En arc, de main à main, avec un départ et une arrivée en douceur.
        const k = f.t / f.dur;
        const e = k * k * (3 - 2 * k);
        f.obj.position.lerpVectors(this.a, this.b, e);
        f.obj.position.y += Math.sin(Math.PI * k) * 0.45;
        if (f.spin) f.obj.rotation.y += dt * 6;
      } else if (f.t < f.dur + f.hold + SHRINK) {
        f.obj.position.copy(this.b);
        const s = 1 - Math.max(0, f.t - f.dur - f.hold) / SHRINK;
        f.obj.scale.setScalar(Math.max(0.01, s) * (f.obj instanceof THREE.Sprite ? 0.42 : 1));
      } else {
        this.group.remove(f.obj);
        this.flights.splice(i, 1);
      }
    }
  }

  dispose(): void {
    this.noteGeo.dispose();
    this.noteMat.dispose();
    for (const m of this.itemMats.values()) {
      m.map?.dispose();
      m.dispose();
    }
  }
}
