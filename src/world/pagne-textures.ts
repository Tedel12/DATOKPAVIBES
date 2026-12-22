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
  // Empreintes de pas, sachets plastique, peaux de fruits, zones humides.
  for (let k = 0; k < 2200; k++) {
    const x = rng.next() * size;
    const y = rng.next() * size;
    ctx.fillStyle = 'rgba(70,48,32,0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y, px * 0.05, px * 0.11, rng.next() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let k = 0; k < 500; k++) {
    ctx.fillStyle = rng.pick(['rgba(240,240,240,0.7)', 'rgba(30,30,30,0.6)', 'rgba(40,110,200,0.55)', 'rgba(230,180,40,0.6)', 'rgba(120,160,60,0.55)']);
    const x = rng.next() * size;
    const y = rng.next() * size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng.next() * 3);
    ctx.fillRect(-px * 0.06, -px * 0.03, px * 0.12, px * 0.06);
    ctx.restore();
  }
  blotches(ctx, rng, 160, ['#4a3426'], px * 0.4, px * 1.4, 0.12);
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

/** Planches de bois usé (512 px, répétable) : veines, fissures, clous rouillés, bois grisé par le soleil. */
export function makeWoodTexture(): THREE.CanvasTexture {
  const rng = mulberry32(11);
  const [c, ctx] = canvas(512);
  const tones = ['#8a6a4a', '#7a5a3c', '#967552', '#6f5238', '#857563'];
  const H = 64;
  for (let i = 0; i < 8; i++) {
    const y0 = i * H;
    ctx.fillStyle = rng.pick(tones);
    ctx.fillRect(0, y0, 512, H);
    // Grisaillement irrégulier (bois exposé au soleil).
    const g = ctx.createLinearGradient(0, y0, 512, y0);
    g.addColorStop(0, `rgba(160,150,140,${0.1 + rng.next() * 0.25})`);
    g.addColorStop(0.5 + (rng.next() - 0.5) * 0.4, 'rgba(160,150,140,0)');
    g.addColorStop(1, `rgba(160,150,140,${0.1 + rng.next() * 0.25})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, 512, H);
    // Veines.
    ctx.strokeStyle = 'rgba(45,28,16,0.22)';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 10; k++) {
      ctx.beginPath();
      const y = y0 + 4 + rng.next() * (H - 8);
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(160, y + rng.next() * 10 - 5, 340, y + rng.next() * 10 - 5, 512, y);
      ctx.stroke();
    }
    // Nœud.
    if (rng.chance(0.6)) {
      ctx.fillStyle = 'rgba(50,30,18,0.5)';
      ctx.beginPath();
      ctx.ellipse(rng.next() * 512, y0 + H / 2, 9, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fissure.
    ctx.strokeStyle = 'rgba(25,14,8,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    let x = rng.next() * 400;
    ctx.moveTo(x, y0 + H / 2);
    for (let q = 0; q < 5; q++) ctx.lineTo((x += 15 + rng.next() * 20), y0 + H / 2 + (rng.next() - 0.5) * 8);
    ctx.stroke();
    // Joint sombre et clous rouillés.
    ctx.fillStyle = 'rgba(30,18,10,0.7)';
    ctx.fillRect(0, y0, 512, 3);
    for (const nx of [24, 488]) {
      ctx.fillStyle = '#5a3a22';
      ctx.beginPath();
      ctx.arc(nx, y0 + 14, 3.5, 0, Math.PI * 2);
      ctx.arc(nx, y0 + H - 14, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(150,70,30,0.35)';
      ctx.fillRect(nx - 2, y0 + 17, 4, 12);
    }
  }
  blotches(ctx, rng, 60, ['#3b2a1c', '#a89a8a'], 6, 30, 0.08);
  grain(ctx, 22, rng);
  return toTexture(c);
}

/**
 * Bâche en tissu délavé (512 px, multipliée par la couleur de l'étal) : trame tissée, bandes,
 * haut décoloré par le soleil, taches, pièce rapiécée et coutures.
 */
export function makeTarpTexture(): THREE.CanvasTexture {
  const rng = mulberry32(5);
  const [c, ctx] = canvas(512);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#cfc8be';
    ctx.fillRect(i * 64, 0, 64, 512);
  }
  // Trame du tissu.
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = '#000';
  for (let y = 0; y < 512; y += 3) ctx.fillRect(0, y, 512, 1);
  for (let x = 0; x < 512; x += 3) ctx.fillRect(x, 0, 1, 512);
  ctx.globalAlpha = 1;
  // Décoloration : le haut de la bâche a pris le soleil.
  const fade = ctx.createLinearGradient(0, 0, 0, 512);
  fade.addColorStop(0, 'rgba(255,250,240,0.45)');
  fade.addColorStop(0.6, 'rgba(255,250,240,0.05)');
  fade.addColorStop(1, 'rgba(60,45,30,0.12)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 512, 512);
  // Taches de pluie et de poussière, coulures.
  blotches(ctx, rng, 120, ['#6b5d50', '#ffffff', '#8a7a60'], 6, 40, 0.09);
  ctx.strokeStyle = 'rgba(90,70,50,0.15)';
  ctx.lineWidth = 3;
  for (let k = 0; k < 18; k++) {
    const x = rng.next() * 512;
    ctx.beginPath();
    ctx.moveTo(x, rng.next() * 200);
    ctx.lineTo(x + (rng.next() - 0.5) * 8, 300 + rng.next() * 200);
    ctx.stroke();
  }
  // Pièce rapiécée et coutures.
  ctx.fillStyle = 'rgba(200,190,170,0.9)';
  ctx.fillRect(330, 300, 90, 70);
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = 'rgba(40,30,20,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(333, 303, 84, 64);
  for (const y of [128, 384]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  grain(ctx, 16, rng);
  // Accroc : trou déchiqueté transparent (alphaTest), qui tombe ailleurs sur chaque étal.
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  const cx = 110;
  const cy = 420;
  for (let a = 0; a <= Math.PI * 2 + 0.01; a += Math.PI / 9) {
    const r = 26 + rng.next() * 22;
    ctx.lineTo(cx + Math.cos(a) * r * 1.4, cy + Math.sin(a) * r * 0.7);
  }
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  return toTexture(c);
}

/** Crépi abîmé : la vraie texture de crépi, avec salissures, fissures et briques à nu. */
export function weatherPlaster(src: THREE.Texture, size = 512): THREE.Texture {
  const img = src.image as CanvasImageSource | undefined;
  if (!img) return src.clone();
  const rng = mulberry32(73);
  const [c, ctx] = canvas(size);
  ctx.drawImage(img, 0, 0, size, size);
  // Salissures qui montent du sol et coulures sous les fenêtres.
  const g = ctx.createLinearGradient(0, size, 0, size * 0.6);
  g.addColorStop(0, 'rgba(70,50,35,0.45)');
  g.addColorStop(1, 'rgba(70,50,35,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  blotches(ctx, rng, 50, ['#5e5246', '#8d7f6c', '#3f3a33'], size * 0.02, size * 0.1, 0.18);
  // Crépi tombé : briques de terre cuite à nu.
  for (let k = 0; k < 4; k++) {
    const x = rng.next() * size * 0.8;
    const y = rng.next() * size * 0.8;
    const w = size * (0.08 + rng.next() * 0.1);
    const h = size * (0.05 + rng.next() * 0.07);
    ctx.fillStyle = '#9a5a3a';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(220,200,180,0.6)';
    ctx.lineWidth = 2;
    for (let r = 0; r < h; r += 10) {
      ctx.beginPath();
      ctx.moveTo(x, y + r);
      ctx.lineTo(x + w, y + r);
      ctx.stroke();
      for (let q = (r / 10) % 2 ? 0 : 12; q < w; q += 24) {
        ctx.beginPath();
        ctx.moveTo(x + q, y + r);
        ctx.lineTo(x + q, y + r + 10);
        ctx.stroke();
      }
    }
  }
  ctx.strokeStyle = 'rgba(40,30,22,0.55)';
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 12; k++) {
    let x = rng.next() * size;
    let y = rng.next() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let q = 0; q < 6; q++) ctx.lineTo((x += (rng.next() - 0.5) * 30), (y += 8 + rng.next() * 16));
    ctx.stroke();
  }
  grain(ctx, 14, rng);
  return toTexture(c);
}

/** Tôle ondulée rouillée : la vraie texture de tôle, avec coulures et plaques de rouille par-dessus. */
export function rustify(src: THREE.Texture, size = 512): THREE.Texture {
  const img = src.image as CanvasImageSource | undefined;
  if (!img) return src.clone();
  const rng = mulberry32(31);
  const [c, ctx] = canvas(size);
  ctx.drawImage(img, 0, 0, size, size);
  blotches(ctx, rng, 70, ['#8a3b12', '#a0521d', '#5c2a10', '#b8682e'], size * 0.02, size * 0.12, 0.35);
  ctx.strokeStyle = 'rgba(120,55,20,0.35)';
  for (let k = 0; k < 40; k++) {
    ctx.lineWidth = 1 + rng.next() * 4;
    const x = rng.next() * size;
    const y = rng.next() * size * 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rng.next() - 0.5) * 6, y + size * (0.1 + rng.next() * 0.35));
    ctx.stroke();
  }
  grain(ctx, 12, rng);
  const t = toTexture(c);
  t.anisotropy = 8;
  return t;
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
