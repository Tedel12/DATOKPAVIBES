// Confettis (instanciés, simulés sur le CPU), pour les livraisons.
import * as THREE from 'three';

const MAX = 160;
const COLORS = ['#ff6a00', '#ffd43b', '#37b24d', '#1c7ed6', '#e64980', '#ffffff', '#9c36b5'];

export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private p = new Float32Array(MAX * 3);
  private v = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private rot = new Float32Array(MAX * 2);
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3(1, 1, 1);
  private t = new THREE.Vector3();

  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.12, 0.07), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), MAX);
    const c = new THREE.Color();
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, c.set(COLORS[i % COLORS.length]));
    this.mesh.count = MAX;
    this.mesh.frustumCulled = false;
    this.hideAll();
  }

  private hideAll(): void {
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) this.mesh.setMatrixAt(i, this.m);
  }

  burst(x: number, y: number, z: number, n = 70): void {
    for (let k = 0; k < n; k++) {
      const i = this.next++ % MAX;
      this.p.set([x, y, z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 3;
      this.v.set([Math.cos(a) * sp, 4 + Math.random() * 4, Math.sin(a) * sp], i * 3);
      this.life[i] = 1.6 + Math.random() * 0.8;
      this.rot[i * 2] = Math.random() * 6;
      this.rot[i * 2 + 1] = Math.random() * 6;
    }
  }

  update(dt: number): void {
    let any = false;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      const j = i * 3;
      this.v[j + 1] -= 9 * dt;
      // Freinage de l'air : les confettis flottent.
      for (let k = 0; k < 3; k++) this.v[j + k] *= 1 - dt * 1.8;
      for (let k = 0; k < 3; k++) this.p[j + k] += this.v[j + k] * dt;
      if (this.p[j + 1] < 0.02) {
        this.p[j + 1] = 0.02;
        this.v[j] = this.v[j + 2] = 0;
      }
      this.rot[i * 2] += dt * 7;
      this.rot[i * 2 + 1] += dt * 5;
      this.q.setFromEuler(this.e.set(this.rot[i * 2], this.rot[i * 2 + 1], 0));
      this.s.setScalar(this.life[i] > 0 ? Math.min(1, this.life[i] * 2) : 0);
      this.mesh.setMatrixAt(i, this.m.compose(this.t.set(this.p[j], this.p[j + 1], this.p[j + 2]), this.q, this.s));
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
