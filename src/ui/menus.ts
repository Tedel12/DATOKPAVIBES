// Écrans : début de partie et bilan de fin.
import type { SaveData, Vehicle } from '../core/save';
import { buy, SHOP, vehicles } from '../game/shop';
import type { GameResult } from '../game/state';
import { showCredits } from './credits';
import { iconSvg } from './icons';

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
    <div class="row"><button class="btn again">Rejouer</button><button class="btn alt shop">Boutique</button></div>`;
}


const VEHICLE_NAMES: Record<Vehicle, string> = { pied: 'À pied', velo: 'Vélo', moto: 'Moto' };
const VEHICLE_ICONS: Record<Vehicle, string> = { pied: 'pied', velo: 'velo', moto: 'zem' };
const fmt = (n: number): string => `${n.toLocaleString('fr-FR')} F`;

/** Écran géré à la main (plusieurs boutons qui ne ferment pas l'écran). */
function screen(parent: HTMLElement, html: string): HTMLDivElement {
  const s = document.createElement('div');
  s.className = 'screen';
  s.innerHTML = `<div class="panel">${html}</div>`;
  s.addEventListener('pointerdown', (e) => e.stopPropagation());
  parent.appendChild(s);
  return s;
}

export interface MenuActions {
  play: () => void;
  changed: () => void;
}

/** Écran titre : record, pourboires, choix du véhicule, boutique et réglages. */
export function showTitle(parent: HTMLElement, save: SaveData, a: MenuActions): void {
  const s = screen(parent, '');
  const render = (): void => {
    const own = vehicles(save);
    s.querySelector('.panel')!.innerHTML = `
      <h1>Dantokpa Dash</h1><h2>24 décembre, 18h00. Les commandes tombent !</h2>
      <p>${save.best ? `Record ${fmt(save.best)} · ` : ''}Pourboires ${fmt(save.wallet)}</p>
      <div class="vehicles">${(['pied', 'velo', 'moto'] as const)
        .map(
          (v) =>
            `<button class="veh ${save.vehicle === v || (!own.includes(save.vehicle) && v === 'pied') ? 'on' : ''}" data-v="${v}" ${own.includes(v) ? '' : 'disabled'}>${iconSvg(VEHICLE_ICONS[v], 30)}<span>${VEHICLE_NAMES[v]}</span></button>`,
        )
        .join('')}</div>
      <div class="row" style="margin-top:12px">
        <button class="btn play">${iconSvg('play', 20)} Jouer</button>
        <button class="btn alt shop">${iconSvg('shop', 20)} Boutique</button>
        <button class="btn alt settings">${iconSvg('gear', 20)}</button>
      </div>
      <button class="link credits-btn">Crédits</button>`;
    s.querySelectorAll<HTMLButtonElement>('.veh').forEach((b) =>
      b.addEventListener('click', () => {
        save.vehicle = b.dataset.v as Vehicle;
        a.changed();
        render();
      }),
    );
    s.querySelector('.play')!.addEventListener('click', () => {
      s.remove();
      a.play();
    });
    s.querySelector('.shop')!.addEventListener('click', () => showShop(parent, save, a.changed, render));
    s.querySelector('.settings')!.addEventListener('click', () => showSettings(parent, save, a.changed));
    s.querySelector('.credits-btn')!.addEventListener('click', () => showCredits(parent));
  };
  render();
}

/** Boutique : les 6 achats de la section 7, payés avec les pourboires cumulés. */
export function showShop(parent: HTMLElement, save: SaveData, changed: () => void, onClose: () => void = () => {}): void {
  const s = screen(parent, '');
  s.classList.add('shop-screen');
  const render = (): void => {
    s.querySelector('.panel')!.innerHTML = `
      <h1>Boutique</h1><h2>${iconSvg('coin', 20)} ${fmt(save.wallet)} de pourboires</h2>
      <p>Les pourboires de chaque partie s'ajoutent ici. Livre vite pour en gagner plus.</p>
      <div class="shop">${SHOP.map((it) => {
        const owned = save.owned.includes(it.id);
        const can = save.wallet >= it.price;
        return `<div class="shop-item ${owned ? 'owned' : ''}">
          <div class="si-icon">${iconSvg(it.icon, 34)}</div>
          <b>${it.name}</b><small>${it.desc}</small>
          <button class="btn small" data-id="${it.id}" ${owned || !can ? 'disabled' : ''}>${owned ? 'Acheté' : fmt(it.price)}</button>
          ${!owned && !can ? `<small class="miss">Il manque ${fmt(it.price - save.wallet)}</small>` : ''}
        </div>`;
      }).join('')}</div>
      <div class="row"><button class="btn alt close">Retour</button></div>`;
    s.querySelectorAll<HTMLButtonElement>('.shop-item button').forEach((b) =>
      b.addEventListener('click', () => {
        if (buy(save, b.dataset.id!)) {
          changed();
          render();
        }
      }),
    );
    s.querySelector('.close')!.addEventListener('click', () => {
      s.remove();
      onClose();
    });
  };
  render();
}

/** Réglages : son, musique, qualité, chemin au sol. */
export function showSettings(parent: HTMLElement, save: SaveData, changed: () => void): void {
  const s = screen(parent, '');
  const render = (): void => {
    const st = save.settings;
    const toggle = (key: 'sound' | 'music' | 'guide', label: string, sub = ''): string =>
      `<label class="set"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><button class="sw ${st[key] ? 'on' : ''}" data-k="${key}"><i></i></button></label>`;
    s.querySelector('.panel')!.innerHTML = `
      <h1>Réglages</h1>
      <div class="settings">
        ${toggle('sound', 'Effets sonores')}
        ${toggle('music', 'Musique')}
        ${toggle('guide', 'Chemin au sol', 'Coupé : +10 % de pourboires')}
        <label class="set"><span>Qualité<small>Appliquée au prochain chargement</small></span>
          <span class="seg3">${(['auto', 'high', 'medium', 'low'] as const).map((v) => `<button data-q="${v}" class="${st.quality === v ? 'on' : ''}">${{ auto: 'Auto', high: 'Haute', medium: 'Moyenne', low: 'Basse' }[v]}</button>`).join('')}</span></label>
      </div>
      <div class="row"><button class="btn alt guide">Revoir le guide</button><button class="btn close">OK</button></div>`;
    s.querySelectorAll<HTMLButtonElement>('.sw').forEach((b) =>
      b.addEventListener('click', () => {
        const k = b.dataset.k as 'sound' | 'music' | 'guide';
        st[k] = !st[k];
        changed();
        render();
      }),
    );
    s.querySelectorAll<HTMLButtonElement>('.seg3 button').forEach((b) =>
      b.addEventListener('click', () => {
        st.quality = b.dataset.q as SaveData['settings']['quality'];
        changed();
        render();
      }),
    );
    s.querySelector('.guide')!.addEventListener('click', () => {
      save.tutorialDone = false;
      changed();
      s.remove();
    });
    s.querySelector('.close')!.addEventListener('click', () => s.remove());
  };
  render();
}

const TUTORIAL = [
  { icon: 'pied', title: 'Bouger', text: 'Pouce gauche (ou ZQSD / flèches) : à mi-course Koffi marche, au bord il court (Maj enfoncée pour marcher au clavier). Glisse à droite pour tourner la caméra. Sprint : bouton éclair ou Espace.' },
  { icon: 'sacmain', title: 'Ramasser', text: "Arrête-toi devant un étal marqué d'une pastille : Koffi paie et met l'article dans son sac." },
  { icon: 'house', title: 'Livrer', text: 'Suis le chemin lumineux jusqu’à la porte de la cliente, en ville (vélo gratuit : V). Elle te rembourse et te donne un pourboire.' },
  { icon: 'zem', title: 'Éviter', text: 'Les pastilles rouges annoncent les zems. Évite les flaques, laisse passer les porteuses, dis « Non merci ! » aux vendeuses (E).' },
];

/** Guide de prise en main : 4 cartes courtes, avec un lien pour le masquer. */
export function showTutorial(parent: HTMLElement, done: () => void): void {
  const s = screen(parent, '');
  s.classList.add('tuto');
  let k = 0;
  const render = (): void => {
    const c = TUTORIAL[k];
    s.querySelector('.panel')!.innerHTML = `
      <div class="tuto-icon">${iconSvg(c.icon, 44)}</div>
      <h1>${c.title}</h1><p>${c.text}</p>
      <div class="dots">${TUTORIAL.map((_, i) => `<i class="${i === k ? 'on' : ''}"></i>`).join('')}</div>
      <div class="row"><button class="btn next">${k < TUTORIAL.length - 1 ? 'Suivant' : "C'est parti !"}</button></div>
      <a class="skip" href="#">Masquer le guide</a>`;
    s.querySelector('.next')!.addEventListener('click', () => {
      if (++k >= TUTORIAL.length) {
        s.remove();
        done();
      } else render();
    });
    s.querySelector('.skip')!.addEventListener('click', (e) => {
      e.preventDefault();
      s.remove();
      done();
    });
  };
  render();
}
