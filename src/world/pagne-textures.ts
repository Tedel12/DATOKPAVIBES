// Textures générées par le code (Canvas 2D) : sol, bois, bâches, motifs de pagne, enseignes.
// Motifs de pagne inventés (formes géométriques), aucun motif de marque existante.
import * as THREE from 'three';
import { mulberry32, type Rng } from '../core/rng';
import { Cell, MARKET, MO, idx } from './grid';
import type { Market } from './generator';

function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Grain aléatoire léger ajouté pixel par pixel. */
function grain(ctx: CanvasRenderingContext2D, amount: number, rng: Rng): void {
  const { width, height } = ctx.canvas;
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng.next() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx: CanvasRenderingContext2D, rng: Rng, n: number, colors: string[], rMin: number, rMax: number, alpha: number): void {
  const { width, height } = ctx.canvas;
  ctx.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rng.pick(colors);
    ctx.beginPath();
    ctx.ellipse(rng.next() * width, rng.next() * height, rMin + rng.next() * (rMax - rMin), rMin + rng.next() * (rMax - rMin), rng.next() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Sol du marché peint depuis la grille : terre battue, artères tassées, béton des sorties. */
export function makeGroundTexture(m: Market, size: number): THREE.CanvasTexture {
  const rng = mulberry32(m.seed ^ 0x5eed);
  const [c, ctx] = canvas(size);
  const px = size / MARKET;
  const COLORS: Record<number, string> = {
    [Cell.Alley]: '#b07d55',
    [Cell.Stall]: '#8f6343',
    [Cell.Wall]: '#8d877f',
    [Cell.Exit]: '#9b958c',
  };
  for (let y = 0; y < MARKET; y++)
    for (let x = 0; x < MARKET; x++) {
      const i = idx(MO + x, MO + y);
      ctx.fillStyle = m.lane[i] === 3 && m.cells[i] === Cell.Alley ? '#8c7560' : COLORS[m.cells[i]];
      ctx.fillRect(x * px, y * px, px + 1, px + 1);
    }
  // Taches de terre, de sable et d'humidité pour casser la grille.
  blotches(ctx, rng, 1400, ['#c99b6d', '#7a5236', '#a1744c', '#6e5a48'], px * 0.2, px * 1.2, 0.18);
  blotches(ctx, rng, 3000, ['#d8b48a', '#5d412c'], 1, px * 0.15, 0.35);
  // Traces de pneus le long des artères.
  ctx.strokeStyle = 'rgba(60,45,35,0.25)';
  ctx.lineWidth = Math.max(2, px * 0.12);
  for (const a of m.arteries) {
    for (const off of [1.1, 1.9]) {
      ctx.beginPath();
      const p = (a.at - MO + off) * px;
      if (a.axis === 'x') {
        ctx.moveTo(p, 0);
        for (let t = 0; t <= size; t += px) ctx.lineTo(p + (rng.next() - 0.5) * px * 0.15, t);
      } else {
        ctx.moveTo(0, p);
        for (let t = 0; t <= size; t += px) ctx.lineTo(t, p + (rng.next() - 0.5) * px * 0.15);
      }
      ctx.stroke();
    }
  }
  // Bordures rouge et blanc le long des artères : la voie des zems se voit de loin.
  const dash = px * 0.8;
  const w = Math.max(2, px * 0.14);
  for (const a of m.arteries) {
    for (const edge of [a.at - MO, a.at - MO + 3]) {
      for (let t = px; t < size - px; t += dash) {
        ctx.fillStyle = Math.floor(t / dash) % 2 ? '#e03131' : '#f8f9fa';
        if (a.axis === 'x') ctx.fillRect(edge * px - w / 2, t, w, dash);
        else ctx.fillRect(t, edge * px - w / 2, dash, w);
      }
    }
  }
  // Ombres de contact (occlusion ambiante peinte) : sous les étals et au pied des murs.
  for (let y = 0; y < MARKET; y++)
    for (let x = 0; x < MARKET; x++) {
      const cell = m.cells[idx(MO + x, MO + y)];
      if (cell !== Cell.Stall && cell !== Cell.Wall) continue;
      const cx = (x + 0.5) * px;
      const cy = (y + 0.5) * px;
      const r = px * (cell === Cell.Stall ? 0.95 : 1.1);
      const g = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
      g.addColorStop(0, 'rgba(25,14,8,0.5)');
      g.addColorStop(1, 'rgba(25,14,8,0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
  grain(ctx, 26, rng);
  const t = toTexture(c, false);
  t.anisotropy = 8;
  return t;
}

/** Planches de bois usé (256 px, répétable). */
export function makeWoodTexture(): THREE.CanvasTexture {
  const rng = mulberry32(11);
  const [c, ctx] = canvas(256);
  const tones = ['#8a6a4a', '#7a5a3c', '#967552', '#6f5238'];
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = rng.pick(tones);
    ctx.fillRect(0, i * 32, 256, 32);
    ctx.fillStyle = 'rgba(40,25,15,0.5)';
    ctx.fillRect(0, i * 32, 256, 2);
    ctx.strokeStyle = 'rgba(50,30,20,0.18)';
    for (let k = 0; k < 6; k++) {
      ctx.beginPath();
      const y = i * 32 + 4 + rng.next() * 26;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(80, y + rng.next() * 6 - 3, 170, y + rng.next() * 6 - 3, 256, y);
      ctx.stroke();
    }
  }
  grain(ctx, 20, rng);
  return toTexture(c);
}

/** Bâche : bandes blanches et grises (multipliées par la couleur de la zone). */
export function makeTarpTexture(): THREE.CanvasTexture {
  const rng = mulberry32(5);
  const [c, ctx] = canvas(256);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#c9c2b8';
    ctx.fillRect(i * 32, 0, 32, 256);
  }
  blotches(ctx, rng, 80, ['#6b5d50', '#ffffff'], 4, 22, 0.08);
  grain(ctx, 14, rng);
  return toTexture(c);
}

/** Atlas 4 x 4 de motifs de pagne inventés (512 px). */
export function makePagneAtlas(): THREE.CanvasTexture {
  const rng = mulberry32(2024);
  const [c, ctx] = canvas(512);
  const palettes = [
    ['#f08c00', '#7048e8', '#ffffff'],
    ['#fcc419', '#2f9e44', '#c92a2a'],
    ['#1971c2', '#ffd43b', '#e8590c'],
    ['#d6336c', '#20c997', '#2b2140'],
    ['#e03131', '#fab005', '#1c7ed6'],
    ['#37b24d', '#f76707', '#fff3bf'],
    ['#9c36b5', '#ffe066', '#0b7285'],
    ['#0ca678', '#ff922b', '#5f3dc4'],
  ];
  const T = 128;
  for (let k = 0; k < 16; k++) {
    const ox = (k % 4) * T;
    const oy = Math.floor(k / 4) * T;
    const [a, b, d] = palettes[k % palettes.length];
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, T, T);
    ctx.clip();
    ctx.fillStyle = a;
    ctx.fillRect(ox, oy, T, T);
    const kind = k % 4;
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        const cx = ox + x * 32 + 16;
        const cy = oy + y * 32 + 16;
        ctx.fillStyle = (x + y) % 2 ? b : d;
        ctx.beginPath();
        if (kind === 0) ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        else if (kind === 1) {
          ctx.moveTo(cx, cy - 13);
          ctx.lineTo(cx + 13, cy);
          ctx.lineTo(cx, cy + 13);
          ctx.lineTo(cx - 13, cy);
        } else if (kind === 2) {
          ctx.rect(cx - 14, cy - 5, 28, 10);
          ctx.rect(cx - 5, cy - 14, 10, 28);
        } else {
          ctx.moveTo(cx - 14, cy + 12);
          ctx.lineTo(cx, cy - 12);
          ctx.lineTo(cx + 14, cy + 12);
        }
        ctx.fill();
        if (kind !== 3) {
          ctx.fillStyle = a;
          ctx.beginPath();
          ctx.arc(cx, cy, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    ctx.restore();
  }
  grain(ctx, 10, rng);
  return toTexture(c);
}

/** Enseignes peintes à la main, textes inventés. Atlas de 8 panneaux (1024 x 512). */
export const SIGN_TEXTS: readonly [string, string][] = [
  ['Chez Tantie Rosine', 'PAGNES'],
  ['Quincaillerie', 'LA PROVIDENCE'],
  ['Alimentation', 'BON PRIX'],
  ['Friperie', 'LE BON CHOIX'],
  ['Boutique', 'DIEU EST GRAND'],
  ['Couture', "MAMAN D'ABORD"],
  ['Pharmacie', 'DU CARREFOUR'],
  ['Maquis', 'LA JOIE DE VIVRE'],
];

export function makeSignAtlas(): THREE.CanvasTexture {
  const rng = mulberry32(77);
  const [c, ctx] = canvas(1024, 512);
  const bgs = ['#f4d35e', '#ee964b', '#4ea8de', '#f95738', '#83c5be', '#ffffff', '#57cc99', '#c77dff'];
  SIGN_TEXTS.forEach(([top, main], k) => {
    const ox = (k % 2) * 512;
    const oy = Math.floor(k / 2) * 128;
    ctx.fillStyle = bgs[k];
    ctx.fillRect(ox, oy, 512, 128);
    ctx.strokeStyle = '#2b2140';
    ctx.lineWidth = 8;
    ctx.strokeRect(ox + 4, oy + 4, 504, 120);
    ctx.fillStyle = '#2b2140';
    ctx.textAlign = 'center';
    ctx.font = 'italic bold 30px Georgia, serif';
    ctx.fillText(top, ox + 256, oy + 44);
    ctx.font = '900 46px "Trebuchet MS", system-ui, sans-serif';
    ctx.fillStyle = k === 3 || k === 7 ? '#ffffff' : '#c92a2a';
    ctx.fillText(main, ox + 256, oy + 100);
  });
  blotches(ctx, rng, 200, ['#5c4a3a', '#ffffff'], 2, 18, 0.07);
  grain(ctx, 16, rng);
  const t = toTexture(c, false);
  return t;
}
