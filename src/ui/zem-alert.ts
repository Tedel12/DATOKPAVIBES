// Alerte zems : une pastille rouge au bord de l'écran pointe vers chaque zem qui arrive
// (pendant l'alerte et la course), plus grosse et plus rapide quand il est proche.
import * as THREE from 'three';
import { iconSvg } from './icons';

const MAX = 4;
const RANGE = 60;

export class ZemAlert {
  private els: HTMLDivElement[] = [];
  private v = new THREE.Vector3();
  private fwd = new THREE.Vector3();

  constructor(root: HTMLElement) {
    for (let i = 0; i < MAX; i++) {
      const el = document.createElement('div');
      el.className = 'zem-alert';
      el.innerHTML = `<span class="zem-arrow"></span><span class="zem-icon">${iconSvg('zem', 26)}</span>`;
      el.style.display = 'none';
      root.appendChild(el);
      this.els.push(el);
    }
  }

  /** zems : positions monde (m) et état ; koffi : position de Koffi. */
  update(camera: THREE.PerspectiveCamera, zems: { x: number; z: number; riding: boolean }[], koffi: { x: number; z: number }): void {
    const w = innerWidth;
    const h = innerHeight;
    camera.getWorldDirection(this.fwd);
    const list = zems
      .map((z) => ({ ...z, d: Math.hypot(z.x - koffi.x, z.z - koffi.z) }))
      .filter((z) => z.d < RANGE)
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX);
    this.els.forEach((el, i) => {
      const z = list[i];
      if (!z) {
        el.style.display = 'none';
        return;
      }
      this.v.set(z.x, 1.2, z.z);
      const behind = this.v.clone().sub(camera.position).dot(this.fwd) < 0;
      this.v.project(camera);
      let sx = this.v.x;
      let sy = -this.v.y;
      if (behind) {
        sx = -sx;
        sy = -sy;
      }
      const onScreen = !behind && Math.abs(sx) < 0.9 && Math.abs(sy) < 0.85;
      // Hors champ : on ramène la pastille sur le bord, dans la bonne direction.
      if (!onScreen) {
        const m = Math.max(Math.abs(sx) / 0.88, Math.abs(sy) / 0.8, 1e-3);
        sx /= m;
        sy /= m;
      }
      const px = (sx * 0.5 + 0.5) * w;
      const py = (sy * 0.5 + 0.5) * h - (onScreen ? 60 : 0);
      const ang = Math.atan2(sy * h, sx * w);
      const near = 1 - Math.min(1, z.d / RANGE);
      el.style.display = 'flex';
      el.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%) scale(${0.8 + near * 0.6})`;
      el.style.setProperty('--ang', `${onScreen ? Math.PI / 2 : ang}rad`);
      el.style.setProperty('--blink', `${z.riding ? 0.25 : 0.5}s`);
      el.classList.toggle('edge', !onScreen);
    });
  }

  hide(): void {
    for (const el of this.els) el.style.display = 'none';
  }
}
