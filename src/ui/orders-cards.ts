// Cartes de commande : cliente, articles (cochés au ramassage), adresse, avance, barre de chrono.
import type { Order } from '../game/orders';
import type { Phase } from '../game/state';
import { iconSvg } from './icons';

export class OrderCards {
  private root: HTMLDivElement;
  private cards = new Map<number, { el: HTMLDivElement; bar: HTMLElement; key: string }>();
  onTrack: (id: number) => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'orders';
    parent.appendChild(this.root);
  }

  /** En préparation, pas de chrono ; en tournée, seule la livraison en cours a son chrono. */
  update(orders: Order[], tracked: number | null, phase: Phase): void {
    for (const [id, c] of this.cards)
      if (!orders.some((o) => o.id === id)) {
        c.el.remove();
        this.cards.delete(id);
      }
    for (const o of orders) {
      let c = this.cards.get(o.id);
      const ready = o.items.every((i) => i.picked);
      const key = o.items.map((i) => (i.picked ? 1 : 0)).join('') + phase + (orders[0] === o ? 'f' : '');
      if (!c) {
        const el = document.createElement('div');
        el.className = 'order';
        el.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          this.onTrack(o.id);
        });
        this.root.appendChild(el);
        c = { el, bar: el, key: '' };
        this.cards.set(o.id, c);
      }
      if (c.key !== key) {
        c.key = key;
        c.el.innerHTML = `
          <div class="who"><span>${o.client}</span>${o.phone ? `<span class="tag">${iconSvg('phone', 14)}</span>` : ''}<span class="cost">${o.cost.toLocaleString('fr-FR')} F</span></div>
          <div class="items">${o.items.map((i) => `<span class="it ${i.picked ? 'done' : ''}">${iconSvg(i.id, 22)}</span>`).join('')}</div>
          <div class="exit">${iconSvg('house', 16)}<span>${o.address}</span></div>
          <div class="bar"><i></i></div>`;
        c.bar = c.el.querySelector('.bar i') as HTMLElement;
      }
      c.el.classList.toggle('tracked', o.id === tracked);
      c.el.classList.toggle('ready', ready);
      const timed = phase === 'deliver' && orders[0] === o;
      c.el.classList.toggle('waiting', phase === 'deliver' && !timed);
      (c.bar.parentElement as HTMLElement).style.visibility = timed ? 'visible' : 'hidden';
      if (!timed) continue;
      const r = Math.max(0, o.left / o.limit);
      c.bar.style.width = `${r * 100}%`;
      c.bar.style.background = `hsl(${Math.round(r * 120)}, 75%, 45%)`;
    }
  }

  clear(): void {
    this.root.innerHTML = '';
    this.cards.clear();
  }
}
