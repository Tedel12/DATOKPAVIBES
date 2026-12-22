// Icônes du jeu en SVG (dessinées pour Dantokpa Dash, aucune police d'emoji).
// Grille 24 x 24, aplats colorés et contour sombre pour rester lisibles en petit.
// Servent au HUD (innerHTML) et aux pastilles 3D (via iconCanvas).

const O = '#2b2140'; // contour
const S = `stroke="${O}" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"`;

const ICONS: Record<string, string> = {
  // --- Articles ---
  wax: `<rect x="4" y="5" width="16" height="14" rx="2" fill="#f08c00" ${S}/><path d="M4 9h16M4 15h16" stroke="#7048e8" stroke-width="2"/><circle cx="8" cy="12" r="1.6" fill="#7048e8"/><circle cx="12" cy="12" r="1.6" fill="#fff"/><circle cx="16" cy="12" r="1.6" fill="#7048e8"/>`,
  kente: `<rect x="4" y="5" width="16" height="14" rx="2" fill="#fcc419" ${S}/><path d="M8 5v14M12 5v14M16 5v14" stroke="#2f9e44" stroke-width="2"/><path d="M4 12h16" stroke="#c92a2a" stroke-width="2"/>`,
  sacmain: `<path d="M8 9V7a4 4 0 0 1 8 0v2" fill="none" ${S}/><path d="M5 9h14l-1.5 11h-11z" fill="#d6336c" ${S}/><rect x="10" y="12" width="4" height="2" rx="1" fill="#ffe066"/>`,
  riz: `<path d="M6 6l2-2h8l2 2v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z" fill="#f1e3c2" ${S}/><path d="M6 6h12" ${S}/><rect x="8.5" y="10" width="7" height="5" rx="1" fill="#e03131"/>`,
  igname: `<path d="M5 16c-1-4 3-10 8-11 4-1 7 2 6 6-1 5-6 8-10 8-2 0-3.5-1-4-3z" fill="#a0703c" ${S}/><path d="M9 11l1 1M13 9l1 1M12 14l1 1" stroke="#5c3d1e" stroke-width="1.2"/>`,
  tomates: `<circle cx="12" cy="13.5" r="7" fill="#f03e3e" ${S}/><path d="M9 7l3 2 3-2-1 3h-4z" fill="#37b24d" ${S}/><ellipse cx="9.5" cy="12" rx="1.5" ry="2.2" fill="#ffa8a8"/>`,
  poisson: `<path d="M3 12c3-5 9-6 13-3l4-3v12l-4-3c-4 3-10 2-13-3z" fill="#b08968" ${S}/><circle cx="7.5" cy="11" r="1" fill="${O}"/><path d="M10 9.5c1 1.5 1 3.5 0 5" fill="none" stroke="${O}" stroke-width="1"/>`,
  poulet: `<path d="M7 20c-2-3-2-7 1-9l-1-3 2 1 1-3 1 3 2-1v3c4 1 6 4 6 7a2 2 0 0 1-2 2z" fill="#fff4e6" ${S}/><path d="M10 6l1-2 1 2" fill="#e03131" ${S}/><circle cx="10" cy="11" r=".9" fill="${O}"/><path d="M7.5 12l-2 1 2 .8" fill="#f59f00" ${S}/>`,
  piment: `<path d="M16 6c-1 7-5 12-12 14 4-4 6-8 7-13z" fill="#e03131" ${S}/><path d="M13.5 6.5c1-2 3-3 5-2.5-1 .5-2 1.2-2.5 2" fill="#37b24d" ${S}/>`,
  gingembre: `<path d="M4 15c0-3 3-4 5-4l1-4c2-1 3 0 3 2v2l3-2c2 0 3 2 2 3l-2 2c2 0 3 2 2 4H6c-1 0-2-1-2-3z" fill="#e9c46a" ${S}/><path d="M9 15h2M14 16h1.5" stroke="#a07c2c" stroke-width="1.2"/>`,
  huile: `<path d="M10 3h4v3l2 2v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V8l2-2z" fill="#e8590c" ${S}/><rect x="9.5" y="2" width="5" height="2" rx=".5" fill="#ffd43b" ${S}/><rect x="9" y="11" width="6" height="5" rx="1" fill="#fff3bf"/>`,
  guirlande: `<path d="M3 7c5 5 13 5 18 0" fill="none" stroke="#2f9e44" stroke-width="2"/><circle cx="6" cy="11" r="2" fill="#ffd43b" ${S}/><circle cx="12" cy="13" r="2" fill="#f03e3e" ${S}/><circle cx="18" cy="11" r="2" fill="#4dabf7" ${S}/>`,
  ampoules: `<path d="M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z" fill="#ffe066" ${S}/><rect x="9" y="16" width="6" height="4" rx="1" fill="#adb5bd" ${S}/><path d="M10.5 10l1.5 2 1.5-2" fill="none" stroke="#f08c00" stroke-width="1.2"/>`,
  piles: `<rect x="5" y="7" width="6" height="13" rx="1" fill="#343a40" ${S}/><rect x="13" y="7" width="6" height="13" rx="1" fill="#343a40" ${S}/><rect x="5" y="7" width="6" height="4" fill="#f59f00"/><rect x="13" y="7" width="6" height="4" fill="#f59f00"/><rect x="7" y="5" width="2" height="2" fill="#adb5bd"/><rect x="15" y="5" width="2" height="2" fill="#adb5bd"/>`,
  casserole: `<path d="M4 10h13v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#ced4da" ${S}/><path d="M17 11h4" stroke="${O}" stroke-width="2.4" stroke-linecap="round"/><path d="M3 10h15" ${S}/><path d="M9 7c0-1 1-1 1-2M12 7c0-1 1-1 1-2" fill="none" stroke="#868e96" stroke-width="1.2"/>`,
  chaussures: `<path d="M3 13l1-5h4l2 3 7 2c2 .5 4 1.5 4 4v1H3z" fill="#4c6ef5" ${S}/><path d="M3 17h18" stroke="#fff" stroke-width="2"/><path d="M8 11l1-1M10 12l1-1" stroke="#fff" stroke-width="1.2"/>`,
  chemise: `<path d="M8 4l4 2 4-2 5 4-3 3-1-1v10H7V10l-1 1-3-3z" fill="#20c997" ${S}/><path d="M12 6v14" stroke="${O}" stroke-width="1"/><circle cx="12" cy="10" r=".8" fill="${O}"/><circle cx="12" cy="14" r=".8" fill="${O}"/>`,
  jouet: `<circle cx="7.5" cy="6.5" r="2.5" fill="#c08457" ${S}/><circle cx="16.5" cy="6.5" r="2.5" fill="#c08457" ${S}/><circle cx="12" cy="10" r="5" fill="#c08457" ${S}/><ellipse cx="12" cy="18" rx="5" ry="3.5" fill="#c08457" ${S}/><circle cx="10.3" cy="9.3" r=".8" fill="${O}"/><circle cx="13.7" cy="9.3" r=".8" fill="${O}"/><ellipse cx="12" cy="11.6" rx="1.4" ry="1" fill="#f3d9c4"/>`,

  // --- Sorties ---
  taxis: `<path d="M4 15l1.5-5A2 2 0 0 1 7.4 8.6h9.2a2 2 0 0 1 1.9 1.4L20 15v3H4z" fill="#fcc419" ${S}/><rect x="9" y="5.5" width="6" height="3" rx=".5" fill="#fff" ${S}/><circle cx="7.5" cy="18" r="1.8" fill="${O}"/><circle cx="16.5" cy="18" r="1.8" fill="${O}"/>`,
  parking: `<rect x="4" y="3" width="16" height="18" rx="3" fill="#1c7ed6" ${S}/><path d="M9.5 17V7h3.5a3 3 0 0 1 0 6H9.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  lagune: `<path d="M12 3v11H5z" fill="#fff" ${S}/><path d="M13 5l5 9h-5z" fill="#ffa94d" ${S}/><path d="M3 16h18l-3 4H6z" fill="#a0703c" ${S}/>`,
  rue: `<path d="M5 8h14l-1 12H6z" fill="#e64980" ${S}/><path d="M9 8V6a3 3 0 0 1 6 0v2" fill="none" ${S}/>`,

  // --- Zones ---
  'zone-pagnes': `<rect x="3" y="6" width="18" height="12" rx="2" fill="#9c36b5" ${S}/><path d="M3 10l4 4 4-4 4 4 4-4 2 2" fill="none" stroke="#ffd43b" stroke-width="1.6"/>`,
  'zone-vivres': `<path d="M4 11h16l-2 8H6z" fill="#a0703c" ${S}/><circle cx="9" cy="9" r="3" fill="#f03e3e" ${S}/><circle cx="15" cy="9" r="3" fill="#fab005" ${S}/>`,
  'zone-epices': `<path d="M16 6c-1 7-5 12-12 14 4-4 6-8 7-13z" fill="#c92a2a" ${S}/><path d="M13.5 6.5c1-2 3-3 5-2.5-1 .5-2 1.2-2.5 2" fill="#37b24d" ${S}/>`,
  'zone-quincaillerie': `<path d="M14.5 4a4.5 4.5 0 0 0-4.2 6.1L4 16.4 7.6 20l6.3-6.3A4.5 4.5 0 0 0 20 9.5l-2.7 2.7-3.5-3.5L16.5 6z" fill="#1971c2" ${S}/>`,
  'zone-friperie': `<path d="M12 5a2 2 0 1 1 2 2l-2 1.5L21 15v2H3v-2l9-6.5" fill="none" ${S}/><path d="M3 17h18" stroke="#e8b10a" stroke-width="2.4"/>`,

  // --- Interface ---
  star: `<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1-4.5-4.3 6.1-.8z" fill="#ffd43b" ${S}/>`,
  'star-empty': `<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1-4.5-4.3 6.1-.8z" fill="#dee2e6" ${S}/>`,
  coin: `<circle cx="12" cy="12" r="8" fill="#fcc419" ${S}/><text x="12" y="16" text-anchor="middle" font-size="10" font-weight="900" font-family="system-ui,sans-serif" fill="${O}">F</text>`,
  clock: `<circle cx="12" cy="12" r="8" fill="#fff" ${S}/><path d="M12 7v5l3 2" fill="none" ${S}/>`,
  check: `<circle cx="12" cy="12" r="9" fill="#37b24d"/><path d="M7.5 12.5l3 3 6-6.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  bolt: `<path d="M13 2L5 13h6l-1 9 8-11h-6z" fill="#fff" ${S}/>`,
  hand: `<path d="M7 11V6a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4 14a1.5 1.5 0 0 1 2.4-1.8z" fill="#fff" ${S}/>`,
  zem: `<circle cx="6" cy="16" r="3.2" fill="none" stroke="#fff" stroke-width="2"/><circle cx="18" cy="16" r="3.2" fill="none" stroke="#fff" stroke-width="2"/><path d="M6 16l4-6h5l3 6M10 10l-1-3h-2M15 10l1.5-3H19" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12.5" cy="5" r="1.8" fill="#ffd43b"/>`,
  house: `<path d="M3 11l9-7 9 7" fill="none" ${S}/><path d="M5 10v10h14V10" fill="#ffe8cc" ${S}/><rect x="10" y="14" width="4" height="6" fill="#1c7ed6" ${S}/>`,
  phone: `<rect x="6.5" y="2.5" width="11" height="19" rx="2.5" fill="#343a40" ${S}/><rect x="8" y="5" width="8" height="12" rx="1" fill="#74c0fc"/><circle cx="12" cy="19.2" r="1" fill="#fff"/>`,
  wallet: `<rect x="3" y="6" width="18" height="13" rx="2.5" fill="#2f9e44" ${S}/><path d="M15 11h6v4h-6a2 2 0 0 1 0-4z" fill="#b2f2bb" ${S}/><circle cx="16" cy="13" r="1" fill="${O}"/><path d="M5 6l9-3 2 3" fill="none" ${S}/>`,
  'phone-yes': `<path d="M6.5 12.5l3.5 3.5 7.5-8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
  'phone-no': `<path d="M7 7l10 10M17 7L7 17" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
  talk: `<path d="M4 5h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" fill="#fff" ${S}/><circle cx="8" cy="10.5" r="1.2" fill="${O}"/><circle cx="12" cy="10.5" r="1.2" fill="${O}"/><circle cx="16" cy="10.5" r="1.2" fill="${O}"/>`,
  police: `<path d="M5 9l7-5 7 5v2H5z" fill="#1b2a4e" ${S}/><circle cx="12" cy="14" r="5" fill="#c6f432" ${S}/><path d="M10 14l1.5 1.5L14.5 12" fill="none" stroke="${O}" stroke-width="1.6" stroke-linecap="round"/>`,
  person: `<circle cx="12" cy="7.5" r="3.5" fill="#f4a261" ${S}/><path d="M5 21c0-4 3-7 7-7s7 3 7 7z" fill="#4dabf7" ${S}/>`,
  vendeuse: `<path d="M6 7c0-2 3-4 6-4s6 2 6 4l-1 1H7z" fill="#9c36b5" ${S}/><circle cx="12" cy="10" r="3.3" fill="#8d5524" ${S}/><path d="M5 21c0-4 3-7 7-7s7 3 7 7z" fill="#e8590c" ${S}/>`,
  haggle: `<circle cx="9" cy="12" r="6" fill="#fcc419" ${S}/><path d="M14 9l6 0M14 15h6M17 6l-3 12" fill="none" stroke="${O}" stroke-width="1.8" stroke-linecap="round"/>`,
  gift: `<rect x="4" y="9" width="16" height="11" rx="1.5" fill="#f03e3e" ${S}/><rect x="3" y="7" width="18" height="4" rx="1" fill="#ff8787" ${S}/><path d="M12 7v13" stroke="#ffd43b" stroke-width="2.4"/><path d="M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0" fill="none" ${S}/>`,
  pied: `<circle cx="13" cy="4.5" r="2.2" fill="#fff" ${S}/><path d="M11 9l-3 4M11 9l3 1 2 3M11 9l-1 6-3 5M10 15l4 2 1 4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  velo: `<circle cx="6" cy="16" r="3.6" fill="none" stroke="#fff" stroke-width="2"/><circle cx="18" cy="16" r="3.6" fill="none" stroke="#fff" stroke-width="2"/><path d="M6 16l4-7h6l2 7M10 9l3 7h-7M15 6h3" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  gear: `<circle cx="12" cy="12" r="3.2" fill="none" stroke="#fff" stroke-width="2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`,
  shop: `<path d="M4 9h16l-1.5 11h-13z" fill="#fff" ${S}/><path d="M8 9V7a4 4 0 0 1 8 0v2" fill="none" stroke="#fff" stroke-width="2"/>`,
  play: `<path d="M8 5l11 7-11 7z" fill="#fff"/>`,
  menu: `<path d="M5 7h14M5 12h14M5 17h14" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`,
};

/** SVG complet d'une icône (chaîne HTML). */
export function iconSvg(id: string, size = 24): string {
  const body = ICONS[id] ?? ICONS.coin;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}

const imgCache = new Map<string, Promise<HTMLImageElement>>();

/** Image d'une icône, pour la dessiner dans un Canvas 2D (pastilles 3D, mini-carte). */
export function iconImage(id: string, size = 64): Promise<HTMLImageElement> {
  const key = `${id}@${size}`;
  let p = imgCache.get(key);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image(size, size);
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconSvg(id, size))}`;
    });
    imgCache.set(key, p);
  }
  return p;
}
