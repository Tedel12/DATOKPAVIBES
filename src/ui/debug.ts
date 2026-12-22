// Panneau de debug : FPS, draw calls, triangles, poids chargé, graine.
import type * as THREE from 'three';

export class DebugPanel {
  private el: HTMLDivElement;
  visible = false;
  private t = 0;
  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'debug';
    parent.appendChild(this.el);
  }
  toggle(): void {
    this.visible = !this.visible;
    this.el.style.display = this.visible ? 'block' : 'none';
  }
  update(dt: number, info: THREE.WebGLInfo, data: Record<string, string | number>): void {
    this.t += dt;
    if (!this.visible || this.t < 0.25) return;
    this.t = 0;
    const lines = [
      `FPS        ${Number(data.fps).toFixed(0)}`,
      `draw calls ${info.render.calls}`,
      `triangles  ${(info.render.triangles / 1000).toFixed(1)} k`,
      `géométries ${info.memory.geometries}  textures ${info.memory.textures}`,
      ...Object.entries(data)
        .filter(([k]) => k !== 'fps')
        .map(([k, v]) => `${k.padEnd(10)} ${v}`),
    ];
    this.el.textContent = lines.join('\n');
  }
}
