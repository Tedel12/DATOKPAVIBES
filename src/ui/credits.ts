// Écran Crédits : chaque asset tiers avec sa source et sa licence (détail dans assets-src/LICENCES.md).
import { iconSvg } from './icons';

interface Credit {
  what: string;
  who: string;
  license: string;
  url: string;
}

export const CREDITS: Credit[] = [
  { what: 'Personnages et animations (14 avatars Rocketbox)', who: 'Microsoft Corporation, Microsoft Rocketbox', license: 'MIT', url: 'https://github.com/microsoft/Microsoft-Rocketbox' },
  { what: 'Fruits, légumes, ustensiles, mobilier (40 modèles)', who: 'Mint, free-3d-models', license: 'CC0 1.0', url: 'https://github.com/mintdotgg/free-3d-models' },
  { what: '« Street Shop »', who: 'Mr A McBride (sketchfab.com/lobsterfuric)', license: 'CC BY 4.0', url: 'https://sketchfab.com/3d-models/street-shop-4896f731506e402c81408c4658f30e06' },
  { what: '« Stone Atelier, Two-Storey Shop with Terrace »', who: 'uliana (sketchfab.com/uliana-)', license: 'CC BY 4.0', url: 'https://sketchfab.com/3d-models/stone-atelier-two-storey-shop-with-terrace-1c17febb34cd4953baf8580a0f842b45' },
  { what: 'City Kit Commercial, Roads, Suburban', who: 'Kenney (kenney.nl)', license: 'CC0 1.0', url: 'https://kenney.nl' },
  { what: 'Tôle ondulée, crépi', who: 'ambientCG (ambientcg.com)', license: 'CC0 1.0', url: 'https://ambientcg.com' },
  { what: 'Façades de Cotonou, tôle rouillée, dalle, voix des vendeuses, clientes animées et bassines de fruits', who: 'Murielle K. Pinso, projet Benin3D (reprise autorisée par l’autrice)', license: 'Avec accord', url: 'https://github.com/MuriellekPINSO/Benin3D' },
  { what: '« Marché Dantokpa (vue arrière) », façade du grand bâtiment du marché', who: 'jbdodane (flickr.com/people/27998473@N02), via Wikimedia Commons', license: 'CC BY 2.0', url: 'https://commons.wikimedia.org/wiki/File:March%C3%A9_Dantokpa_(vue_arri%C3%A8re).jpg' },
  { what: 'Sable, goudron, enduit, pavés (scans)', who: 'Poly Haven (polyhaven.com), préparés par Benin3D', license: 'CC0 1.0', url: 'https://polyhaven.com' },
];

/** Texte de la licence MIT de Microsoft Rocketbox, à reproduire avec le logiciel. */
const MIT = `MIT License

Copyright (c) Microsoft Corporation.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

export function showCredits(parent: HTMLElement): void {
  const s = document.createElement('div');
  s.className = 'screen';
  s.innerHTML = `<div class="panel credits">
    <h1>Crédits</h1><h2>${iconSvg('star', 20)} Merci aux créateurs !</h2>
    <ul>${CREDITS.map((c) => `<li><b>${c.what}</b><span>${c.who} · <i>${c.license}</i></span><a href="${c.url}" target="_blank" rel="noopener">${c.url.replace(/^https:\/\//, '')}</a></li>`).join('')}</ul>
    <details><summary>Licence MIT de Microsoft Rocketbox</summary><pre>${MIT}</pre></details>
    <p>Créations originales du projet (code) : motifs de pagne, étals, enseignes, sons et musique provisoires.</p>
    <div class="row"><button class="btn alt close">Retour</button></div>
  </div>`;
  s.addEventListener('pointerdown', (e) => e.stopPropagation());
  s.querySelector('.close')!.addEventListener('click', () => s.remove());
  parent.appendChild(s);
}
