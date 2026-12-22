// Téléphone de Koffi : une cliente appelle, Koffi accepte ou refuse avant que ça raccroche.
import type { Order } from '../game/orders';
import { iconSvg } from './icons';

export class Phone {
  private el: HTMLDivElement;
  private bar: HTMLElement;
  onAnswer: (accept: boolean) => void = () => {};

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'phone';
    parent.appendChild(this.el);
    this.bar = this.el;
  }

  show(o: Order, tipHint: number): void {
    this.el.innerHTML = `
      <div class="ph-top">${iconSvg('phone', 18)}<b>${o.client}</b><span>appelle…</span></div>
      <div class="ph-msg">« Koffi, tu peux m'apporter ça ? »</div>
      <div class="items">${o.items.map((i) => `<span class="it">${iconSvg(i.id, 22)}</span>`).join('')}</div>
      <div class="ph-addr">${iconSvg('house', 14)}<span>${o.address}</span></div>
      <div class="ph-money"><span>Avance ${o.cost.toLocaleString('fr-FR')} F</span><span class="tip">Pourboire ~${tipHint.toLocaleString('fr-FR')} F</span></div>
      <div class="ph-btns">
        <button class="no" aria-label="Refuser">${iconSvg('phone-no', 22)}<span>Refuser</span></button>
        <button class="yes" aria-label="Accepter">${iconSvg('phone-yes', 22)}<span>Accepter</span></button>
      </div>
      <div class="bar"><i></i></div>`;
    this.bar = this.el.querySelector('.bar i') as HTMLElement;
    const answer = (yes: boolean) => (e: Event): void => {
      e.stopPropagation();
      this.onAnswer(yes);
    };
    this.el.querySelector('.yes')!.addEventListener('pointerdown', answer(true));
    this.el.querySelector('.no')!.addEventListener('pointerdown', answer(false));
    this.el.classList.add('on');
  }

  /** ratio : temps restant (1 → 0). */
  update(ratio: number): void {
    this.bar.style.width = `${Math.max(0, ratio) * 100}%`;
  }

  hide(): void {
    this.el.classList.remove('on');
  }

  get visible(): boolean {
    return this.el.classList.contains('on');
  }
}
