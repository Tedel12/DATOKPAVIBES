// HUD en HTML : capsule (pourboires, heure, étoiles), boutons, messages.
import { iconSvg } from './icons';

export class Hud {
  readonly root: HTMLDivElement;
  private money: HTMLSpanElement;
  private clock: HTMLSpanElement;
  private stars: HTMLDivElement;
  private combo: HTMLDivElement;
  readonly sprintBtn: HTMLButtonElement;
  readonly noThanksBtn: HTMLButtonElement;
  readonly menuBtn: HTMLButtonElement;
  readonly takeBtn: HTMLButtonElement;
  readonly talkBtn: HTMLButtonElement;
  readonly giveBtn: HTMLButtonElement;
  readonly motoBtn: HTMLButtonElement;
  readonly bikeBtn: HTMLButtonElement;
  private objective: HTMLDivElement;
  private objectiveKey = '';
  private bubble: HTMLDivElement;
  private bubbleKey = '';
  private cash: HTMLElement;
  private shownCash = -1;
  private sprintCool: HTMLDivElement;
  private shown = { money: -1, clock: '', stars: -1, combo: -1 };

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hud';
    this.root.innerHTML = `
      <div class="capsule">
        <span class="seg">${iconSvg('coin', 22)}<span class="money">0 F</span></span>
        <span class="seg">${iconSvg('wallet', 20)}<span class="cash">0 F</span></span>
        <span class="seg">${iconSvg('clock', 20)}<span class="clock">18:00</span></span>
        <span class="stars"></span>
      </div>
      <div class="combo"></div>
      <div class="objective"></div>
      <div class="btns">
        <button class="btn-round small menu" aria-label="Menu">${iconSvg('menu', 26)}</button>
        <button class="btn-round take" aria-label="Prendre"></button>
        <button class="btn-round give" aria-label="Remettre la commande">${iconSvg('gift', 28)}<span>Remettre<br>(E)</span></button>
        <button class="btn-round bike" aria-label="Prendre le vélo">${iconSvg('velo', 28)}<span>Vélo<br>(V)</span></button>
        <button class="btn-round moto" aria-label="Louer une moto">${iconSvg('zem', 28)}<span>Moto 500 F<br>(M)</span></button>
        <button class="btn-round talk" aria-label="Parler">${iconSvg('talk', 26)}<span>Parler</span></button>
        <button class="btn-round nothanks" aria-label="Non merci">${iconSvg('hand', 24)}<span>Non merci !</span></button>
        <button class="btn-round sprint" aria-label="Sprint"><div class="cool"></div>${iconSvg('bolt', 30)}</button>
      </div>
      <div class="bubble"></div>`;
    parent.appendChild(this.root);
    const q = <T extends Element>(s: string): T => this.root.querySelector(s) as T;
    this.money = q('.money');
    this.clock = q('.clock');
    this.cash = q('.cash');
    this.stars = q('.stars');
    this.combo = q('.combo');
    this.sprintBtn = q('.sprint');
    this.noThanksBtn = q('.nothanks');
    this.menuBtn = q('.menu');
    this.takeBtn = q('.take');
    this.talkBtn = q('.talk');
    this.giveBtn = q('.give');
    this.motoBtn = q('.moto');
    this.bikeBtn = q('.bike');
    this.objective = q('.objective');
    this.bubble = q('.bubble');
    this.sprintCool = q('.sprint .cool');
  }

  /** Bandeau d'objectif sous les cartes de commande. */
  setObjective(html: string): void {
    if (html === this.objectiveKey) return;
    this.objectiveKey = html;
    this.objective.innerHTML = html;
    this.objective.style.display = html ? 'flex' : 'none';
  }

  /** Bouton « Parler » visible quand quelqu'un est assez près. */
  /** Boutons de livraison : remettre la commande (devant la cliente), louer une moto (cliente lointaine), prendre le vélo. */
  showDelivery(give: boolean, moto: boolean, bike = false): void {
    this.giveBtn.style.display = give ? 'grid' : 'none';
    this.motoBtn.style.display = moto ? 'grid' : 'none';
    this.bikeBtn.style.display = bike ? 'grid' : 'none';
  }

  /** Bouton « Parler » avec le nom de la personne visée (T au clavier). */
  showTalk(on: boolean, who = ''): void {
    this.talkBtn.style.display = on ? 'grid' : 'none';
    if (on && this.talkBtn.dataset.who !== who) {
      this.talkBtn.dataset.who = who;
      this.talkBtn.querySelector('span')!.innerHTML = `Parler (T)<br>${who}`;
    }
  }

  /** Argent en poche (sert à payer les articles). */
  setCash(cash: number): void {
    if (cash === this.shownCash) return;
    this.cash.classList.toggle('low', cash < 1000);
    this.shownCash = cash;
    this.cash.textContent = `${cash.toLocaleString('fr-FR')} F`;
  }

  update(money: number, clock: string, rush: boolean, stars: number, combo: number, sprintCooldown: number): void {
    if (money !== this.shown.money) {
      if (this.shown.money >= 0 && money > this.shown.money) {
        this.money.classList.add('bump');
        setTimeout(() => this.money.classList.remove('bump'), 180);
      }
      this.shown.money = money;
      this.money.textContent = `${money.toLocaleString('fr-FR')} F`;
    }
    if (clock !== this.shown.clock) {
      this.shown.clock = clock;
      this.clock.textContent = clock;
      this.clock.classList.toggle('rush', rush);
    }
    if (stars !== this.shown.stars) {
      this.shown.stars = stars;
      this.stars.innerHTML = [0, 1, 2].map((i) => iconSvg(i < stars ? 'star' : 'star-empty', 22)).join('');
    }
    if (combo !== this.shown.combo) {
      this.shown.combo = combo;
      const colors = ['#fff', '#fff', '#ffd43b', '#ffa94d', '#ff6b6b', '#e599f7'];
      this.combo.textContent = combo > 1 ? `Combo x${combo}` : '';
      this.combo.style.color = colors[combo];
      this.combo.style.transform = `scale(${1 + combo * 0.12})`;
      this.combo.style.transformOrigin = 'left center';
    }
    this.sprintCool.style.transform = `scaleY(${sprintCooldown})`;
  }

  toast(text: string, kind: '' | 'small' | 'bad' = '', delay = 0): void {
    setTimeout(() => {
      const t = document.createElement('div');
      t.className = `toast ${kind}`;
      t.textContent = text;
      this.root.appendChild(t);
      setTimeout(() => t.remove(), 1350);
    }, delay);
  }

  /** Vendeuse insistante : bouton « Non merci ! » et, s'il y a une offre, bouton « Prendre ». */
  showHold(on: boolean, offer: { item: string; price: number } | null = null): void {
    this.noThanksBtn.style.display = on ? 'grid' : 'none';
    this.takeBtn.style.display = on && offer ? 'grid' : 'none';
    if (offer) this.takeBtn.innerHTML = `${iconSvg(offer.item, 26)}<span>Prendre<br>-${offer.price} F</span>`;
  }

  /** Bulle au-dessus d'une tête (coordonnées écran), ou null pour la cacher. */
  setBubble(x: number, y: number, html: string | null, offer = false): void {
    if (!html) {
      this.bubble.style.display = 'none';
      this.bubbleKey = '';
      return;
    }
    if (html !== this.bubbleKey) {
      this.bubbleKey = html;
      this.bubble.innerHTML = html;
      this.bubble.classList.toggle('offer', offer);
    }
    this.bubble.style.display = 'flex';
    this.bubble.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }
}
