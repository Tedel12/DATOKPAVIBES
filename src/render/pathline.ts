// Chemin lumineux animé au sol, de Koffi vers sa prochaine destination.
import * as THREE from 'three';

function chevronTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(0, 22, 64, 20);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(14, 8);
  ctx.lineTo(42, 32);
  ctx.lineTo(14, 56);
  ctx.lineTo(26, 56);
  ctx.lineTo(54, 32);
  ctx.lineTo(26, 8);
  ctx.closePath();
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class PathLine {
  readonly mesh: THREE.Mesh;
  private tex = chevronTexture();
  private mat: THREE.MeshBasicMaterial;

  constructor() {
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, color: '#ffb347', transparent: true, depthWrite: false, opacity: 0.9, fog: false });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.renderOrder = 4;
    this.mesh.frustumCulled = false;
  }

  /** points : polyligne au sol (x, z), en mètres. */
  set(points: { x: number; z: number }[], color: THREE.ColorRepresentation): void {
    this.mat.color.set(color);
    const pts = smooth(points);
    if (pts.length < 2) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    const w = 0.32;
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    let along = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      if (i > 0) along += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      pos.push(pts[i].x - dz * w, 0.05, pts[i].z + dx * w, pts[i].x + dz * w, 0.05, pts[i].z - dx * w);
      uv.push(along / 0.8, 0, along / 0.8, 1);
      if (i > 0) {
        const k = i * 2;
        index.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  update(dt: number): void {
    this.tex.offset.x -= dt * 1.6;
  }
}

/** Arrondit les coins (Chaikin, 2 passes). */
function smooth(p: { x: number; z: number }[]): { x: number; z: number }[] {
  let pts = p;
  for (let pass = 0; pass < 2; pass++) {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      out.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}
