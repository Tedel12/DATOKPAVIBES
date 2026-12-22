// Mini-carte ronde, orientée comme la caméra, dessinée en Canvas 2D depuis la grille.
import { ZONES } from '../world/catalog';
import type { Market } from '../world/generator';
import { Cell, GRID, HALF, MARKET, MO, idx } from '../world/grid';

const PX = 4; // pixels par case dans l'image de fond

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private base = document.createElement('canvas');
  private size = 0;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'minimap';
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** Image de fond : allées, zones en couleur, artères, sorties. */
  setMarket(m: Market): void {
    this.base.width = this.base.height = GRID * PX;
    const c = this.base.getContext('2d')!;
    for (let y = 0; y < GRID; y++)
      for (let x = 0; x < GRID; x++) {
        const i = idx(x, y);
        const cell = m.cells[i];
        if (cell === Cell.Stall) c.fillStyle = ZONES[m.zone[i]].color;
        else if (cell === Cell.Wall) c.fillStyle = '#4a3f3a';
        else if (cell === Cell.Exit) c.fillStyle = '#ffffff';
        else if (cell === Cell.Road) c.fillStyle = '#3b3b44';
        else if (cell === Cell.Sidewalk) c.fillStyle = '#c9c4bc';
        else if (cell === Cell.Building) c.fillStyle = '#6d6470';
        else c.fillStyle = m.lane[i] === 3 ? '#9a8f86' : '#efe2cf';
        c.globalAlpha = cell === Cell.Stall ? 0.75 : 1;
        c.fillRect(x * PX, y * PX, PX, PX);
      }
    c.globalAlpha = 1;
    // Artères des zems : liseré rouge.
    c.strokeStyle = 'rgba(224,49,49,.55)';
    c.lineWidth = 2;
    for (const a of m.arteries) {
      if (a.axis === 'x') c.strokeRect(a.at * PX, (MO + 2) * PX, 3 * PX, (MARKET - 4) * PX);
      else c.strokeRect((MO + 2) * PX, a.at * PX, (MARKET - 4) * PX, 3 * PX);
    }
  }

  /**
   * px, pz : Koffi (m). heading : son orientation. yaw : celle de la caméra.
   * targets : points à signaler (m) ; exit : sortie de la commande suivie.
   */
  draw(
    px: number,
    pz: number,
    heading: number,
    yaw: number,
    targets: { x: number; z: number }[],
    exit: { x: number; z: number } | null,
    movers: { x: number; z: number; kind: 'zem' | 'car' }[] = [],
    route: { x: number; z: number }[] = [],
  ): void {
    const css = this.canvas.clientWidth;
    const dpr = Math.min(devicePixelRatio, 2);
    if (this.size !== css * dpr) {
      this.size = css * dpr;
      this.canvas.width = this.canvas.height = this.size;
    }
    const S = this.size;
    const ctx = this.ctx;
    const scale = (S / 2 / 40) * 2 / PX; // ~40 m de rayon visible
    const toMap = (wx: number, wz: number): [number, number] => [((wx + HALF) / 2) * PX, ((wz + HALF) / 2) * PX];
    const theta = -Math.PI / 2 - Math.atan2(Math.cos(yaw), Math.sin(yaw));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#5b4c42';
    ctx.fillRect(0, 0, S, S);
    ctx.translate(S / 2, S / 2);
    ctx.rotate(theta);
    ctx.scale(scale, scale);
    const [kx, ky] = toMap(px, pz);
    ctx.translate(-kx, -ky);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.base, 0, 0);
    const dot = (x: number, z: number, r: number, fill: string, stroke = '#2b2140'): void => {
      const [mx, my] = toMap(x, z);
      ctx.beginPath();
      ctx.arc(mx, my, r / scale, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 1.5 / scale;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    };
    // Itinéraire : trait épais vert bordé de blanc, de Koffi à la destination.
    if (route.length > 1) {
      ctx.lineJoin = ctx.lineCap = 'round';
      for (const [w, col] of [
        [7, '#ffffff'],
        [4, '#2f9e44'],
      ] as const) {
        ctx.beginPath();
        route.forEach((p, i) => {
          const [mx, my] = toMap(p.x, p.z);
          if (i) ctx.lineTo(mx, my);
          else ctx.moveTo(mx, my);
        });
        ctx.lineWidth = (w * (S / 132)) / scale;
        ctx.strokeStyle = col;
        ctx.stroke();
      }
    }
    for (const t of targets) dot(t.x, t.z, 4 * (S / 132), '#ffffff');
    // Voitures en gris, zems en rouge qui pulse : on les voit venir.
    const pulse = 0.75 + Math.sin(performance.now() / 90) * 0.25;
    for (const v of movers) {
      if (v.kind === 'car') dot(v.x, v.z, 3 * (S / 132), '#dee2e6', '#495057');
      else dot(v.x, v.z, 5 * pulse * (S / 132), '#fa5252', '#ffffff');
    }
    const exitDist = exit ? Math.hypot(exit.x - px, exit.z - pz) : 0;
    const R = 40 - 4;
    if (exit && exitDist <= R) dot(exit.x, exit.z, 6 * (S / 132), '#ff6a00', '#ffffff');
    ctx.restore();
    // Destination hors de la carte : flèche orange épinglée au bord, avec la distance.
    if (exit && exitDist > R) {
      const ang = Math.atan2(exit.z - pz, exit.x - px);
      // Même rotation que la carte : on passe par la transformation de la carte.
      const wx = Math.cos(ang);
      const wz = Math.sin(ang);
      const c = Math.cos(theta);
      const sn = Math.sin(theta);
      const sx = wx * c - wz * sn;
      const sy = wx * sn + wz * c;
      const rr = S / 2 - 12 * (S / 132);
      ctx.save();
      ctx.translate(S / 2 + sx * rr, S / 2 + sy * rr);
      ctx.rotate(Math.atan2(sy, sx));
      const a = 9 * (S / 132);
      ctx.beginPath();
      ctx.moveTo(a, 0);
      ctx.lineTo(-a * 0.7, a * 0.8);
      ctx.lineTo(-a * 0.7, -a * 0.8);
      ctx.closePath();
      ctx.fillStyle = '#ff6a00';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.restore();
    }
    // Koffi : flèche au centre, tournée selon son orientation relative à la caméra.
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(-(heading - yaw));
    const a = 9 * (S / 132);
    ctx.beginPath();
    ctx.moveTo(0, -a);
    ctx.lineTo(a * 0.7, a * 0.7);
    ctx.lineTo(0, a * 0.35);
    ctx.lineTo(-a * 0.7, a * 0.7);
    ctx.closePath();
    ctx.fillStyle = '#ff6a00';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.restore();
  }
}
