// Caméra à la troisième personne : derrière et au-dessus de Koffi, ne traverse jamais un mur.
import * as THREE from 'three';
import { Cell, GRID, idx, toCell } from '../world/grid';

/** Hauteur visuelle qui bloque la caméra, par type de case. */
function blockHeight(cells: Uint8Array, x: number, z: number): number {
  const cx = toCell(x);
  const cz = toCell(z);
  if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) return 14;
  const c = cells[idx(cx, cz)];
  if (c === Cell.Wall) return 7;
  if (c === Cell.Building) return 14;
  if (c === Cell.Stall) return 2.75;
  return 0;
}

export class ThirdPersonCamera {
  readonly camera: THREE.PerspectiveCamera;
  /** Direction de visée horizontale : avant = (sin yaw, cos yaw). */
  yaw: number;
  distance = 5;
  height = 3.5;
  private curDist = 5;
  private look = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private first = true;

  constructor(aspect: number, yaw: number) {
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 260);
    this.yaw = yaw;
  }

  /**
   * target : position de Koffi. heading : son orientation. speed : sa vitesse.
   * sinceCam : secondes depuis le dernier geste caméra du joueur.
   */
  update(dt: number, target: THREE.Vector3, heading: number, speed: number, camDelta: number, sinceCam: number, cells: Uint8Array, sideInput = 0): void {
    this.yaw += camDelta;
    // Recentrage doux dans le sens de la course après 1,5 s sans toucher,
    // seulement quand le joueur pousse vers l'avant : sinon une diagonale tournerait en rond.
    const forwardOnly = Math.max(0, 1 - Math.abs(sideInput) * 2.5);
    if (sinceCam > 1.5 && speed > 1 && forwardOnly > 0) {
      let d = heading - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 1.8 * Math.min(1, speed / 4) * forwardOnly);
    }
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const pivot = new THREE.Vector3(target.x, target.y + 1.5, target.z);

    // Lancer de rayon du pivot vers la position voulue : on s'arrête avant le premier obstacle.
    const want = this.distance;
    let free = want;
    const steps = 30;
    for (let i = 1; i <= steps; i++) {
      const t = (i / steps) * want;
      const x = pivot.x - fx * t;
      const z = pivot.z - fz * t;
      const y = pivot.y + ((this.height - 1.5) * t) / want;
      if (y < blockHeight(cells, x, z) + 0.25) {
        free = Math.max(1.2, t - 0.45);
        break;
      }
    }
    // Rentrer vite, ressortir doucement.
    const k = free < this.curDist ? Math.min(1, dt * 14) : Math.min(1, dt * 2.5);
    this.curDist += (free - this.curDist) * k;
    const r = this.curDist / want;
    const desired = new THREE.Vector3(pivot.x - fx * this.curDist, pivot.y + (this.height - 1.5) * r, pivot.z - fz * this.curDist);
    const lookAt = new THREE.Vector3(target.x + fx * 1.6, target.y + 0.9, target.z + fz * 1.6);
    if (this.first) {
      this.pos.copy(desired);
      this.look.copy(lookAt);
      this.first = false;
    } else {
      this.pos.lerp(desired, Math.min(1, dt * 12));
      this.look.lerp(lookAt, Math.min(1, dt * 14));
    }
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  snap(): void {
    this.first = true;
  }
}
