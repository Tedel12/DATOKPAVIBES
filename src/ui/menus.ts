// Écrans : début de partie et bilan de fin.
import type { GameResult } from '../game/state';

export function showScreen(parent: HTMLElement, html: string, buttons: Record<string, () => void>): HTMLDivElement {
  const s = document.createElement('div');
  s.className = 'screen';
  s.innerHTML = `<div class="panel">${html}</div>`;
  for (const [sel, fn] of Object.entries(buttons)) {
    s.querySelector(sel)?.addEventListener('click', () => {
      s.remove();
      fn();
    });
  }
  s.addEventListener('pointerdown', (e) => e.stopPropagation());
  parent.appendChild(s);
  return s;
}

export function endScreenHtml(r: GameResult, best: number, record: boolean): string {
  return `
    <h1>${r.reason === 'time' ? '22h00, le marché ferme !' : 'Plus d’étoiles…'}</h1>
    <h2>${r.reason === 'time' ? 'Belle soirée, Koffi.' : 'Les clientes sont parties ailleurs.'}</h2>
    ${record ? '<div class="record">Nouveau record !</div>' : ''}
    <div class="stats">
      <span>Commandes livrées</span><b>${r.delivered}</b>
      <span>Meilleur combo</span><b>x${r.bestCombo}</b>
      <span>Pourboires</span><b>${r.score.toLocaleString('fr-FR')} F</b>
      <span>Record</span><b>${best.toLocaleString('fr-FR')} F</b>
    </div>
    <div class="row"><button class="btn again">Rejouer</button><button class="btn alt shop" disabled>Boutique</button></div>`;
}
