// Boîte de dialogue : qui parle, sa réplique, et jusqu'à 4 réponses de Koffi.
import { iconSvg } from './icons';

export interface Choice {
  label: string;
  /** Petite ligne sous le libellé (prix, effet). */
  sub?: string;
  icon?: string;
  disabled?: boolean;
  onPick: () => void;
}

export class Dialog {
  private el: HTMLDivElement;
  visible = false;
  onClose: () => void = () => {};

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'dialog';
    parent.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  show(who: string, icon: string, text: string, choices: Choice[]): void {
    this.el.innerHTML = `
      <div class="dl-head">${iconSvg(icon, 22)}<b>${who}</b><button class="dl-x" aria-label="Fermer">${iconSvg('phone-no', 16)}</button></div>
      <div class="dl-text">${text}</div>
      <div class="dl-choices">${choices
        .map(
          (c, i) =>
            `<button data-i="${i}" ${c.disabled ? 'disabled' : ''}>${c.icon ? iconSvg(c.icon, 20) : ''}<span><b>${i + 1}. ${c.label}</b>${c.sub ? `<small>${c.sub}</small>` : ''}</span></button>`,
        )
        .join('')}</div>`;
    this.el.querySelectorAll<HTMLButtonElement>('.dl-choices button').forEach((b) =>
      b.addEventListener('pointerdown', () => choices[Number(b.dataset.i)].onPick()),
    );
    this.el.querySelector('.dl-x')!.addEventListener('pointerdown', () => this.hide());
    this.choices = choices;
    this.el.classList.add('on');
    this.visible = true;
  }

  private choices: Choice[] = [];

  /** Choix au clavier (1 à 4). */
  pick(i: number): void {
    const c = this.choices[i];
    if (this.visible && c && !c.disabled) c.onPick();
  }

  hide(): void {
    if (!this.visible) return;
    this.el.classList.remove('on');
    this.visible = false;
    this.onClose();
  }
}
