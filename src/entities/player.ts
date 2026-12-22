// Koffi : mouvement relatif à la caméra et collisions cercle contre grille. Pas de Three.js.
import { CELL, GRID, HALF, idx, isWalkableCell } from '../world/grid';

export interface PlayerState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Direction du regard (radians) : avant = (sin h, cos h). */
  heading: number;
  radius: number;
  /** Vitesse de base (m/s). */
  baseSpeed: number;
}

export interface MoveInput {
  /** Joystick : x à droite, y vers l'avant, longueur ≤ 1. */
  x: number;
  y: number;
}

export function createPlayer(x: number, z: number, heading: number): PlayerState {
  return { x, z, vx: 0, vz: 0, heading, radius: 0.35, baseSpeed: 5 };
}

const ACCEL = 22;
const DECEL = 28;
const TURN = 14;

/** Avance d'un pas. camYaw : direction de la caméra (avant écran = (sin, cos)). */
/** grip < 1 : Koffi glisse (accélère et freine moins vite). */
export function stepPlayer(p: PlayerState, input: MoveInput, camYaw: number, dt: number, cells: Uint8Array, speedMul = 1, grip = 1): void {
  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  // Droite écran = avant × haut.
  const rx = -fz;
  const rz = fx;
  const max = p.baseSpeed * speedMul;
  const tx = (fx * input.y + rx * input.x) * max;
  const tz = (fz * input.y + rz * input.x) * max;
  const moving = input.x * input.x + input.y * input.y > 0.0004;
  const rate = (moving ? ACCEL : DECEL) * grip * dt;
  const dvx = tx - p.vx;
  const dvz = tz - p.vz;
  const dl = Math.hypot(dvx, dvz);
  if (dl <= rate) {
    p.vx = tx;
    p.vz = tz;
  } else {
    p.vx += (dvx / dl) * rate;
    p.vz += (dvz / dl) * rate;
  }
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  const before = [p.x, p.z];
  resolveCircle(p, cells);
  // Le glissement le long des murs : on retire la composante de vitesse qui rentre dans l'obstacle.
  const cx = p.x - before[0];
  const cz = p.z - before[1];
  const cl = Math.hypot(cx, cz);
  if (cl > 1e-5) {
    const nx = cx / cl;
    const nz = cz / cl;
    const vn = p.vx * nx + p.vz * nz;
    if (vn < 0) {
      p.vx -= vn * nx;
      p.vz -= vn * nz;
    }
  }
  const sp = Math.hypot(p.vx, p.vz);
  if (sp > 0.3) {
    const target = Math.atan2(p.vx, p.vz);
    let d = target - p.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.heading += d * Math.min(1, TURN * dt);
  }
}

/** Case bloquante : étal, mur, ou hors du marché. */
export function isBlocked(cells: Uint8Array, cx: number, cz: number): boolean {
  if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) return true;
  return !isWalkableCell(cells[idx(cx, cz)]);
}

/** Repousse le cercle hors des cases bloquantes voisines (deux passes). */
export function resolveCircle(p: { x: number; z: number; radius: number }, cells: Uint8Array): void {
  for (let pass = 0; pass < 2; pass++) {
    const cx = Math.floor((p.x + HALF) / CELL);
    const cz = Math.floor((p.z + HALF) / CELL);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const gx = cx + dx;
        const gz = cz + dz;
        if (!isBlocked(cells, gx, gz)) continue;
        const minX = gx * CELL - HALF;
        const minZ = gz * CELL - HALF;
        const qx = Math.max(minX, Math.min(p.x, minX + CELL));
        const qz = Math.max(minZ, Math.min(p.z, minZ + CELL));
        let ox = p.x - qx;
        let oz = p.z - qz;
        const d2 = ox * ox + oz * oz;
        if (d2 >= p.radius * p.radius) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-6) {
          // Centre dans la case : on ressort par le côté le plus proche.
          const left = p.x - minX, right = minX + CELL - p.x, top = p.z - minZ, bottom = minZ + CELL - p.z;
          const m = Math.min(left, right, top, bottom);
          if (m === left) p.x = minX - p.radius;
          else if (m === right) p.x = minX + CELL + p.radius;
          else if (m === top) p.z = minZ - p.radius;
          else p.z = minZ + CELL + p.radius;
          continue;
        }
        ox /= d;
        oz /= d;
        p.x = qx + ox * p.radius;
        p.z = qz + oz * p.radius;
      }
  }
}
