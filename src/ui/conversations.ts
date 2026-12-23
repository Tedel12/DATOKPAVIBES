// Conversations : trouve à qui Koffi peut parler (vendeuse, policier, passant), ouvre le dialogue
// et applique les choix (marchandage, achats pour Koffi, demander le chemin, cadeaux des passants).
import { mulberry32 } from '../core/rng';
import type { Walker } from '../entities/crowd';
import type { Traffic } from '../entities/traffic';
import type { Game } from '../game/state';
import type { VoiceLine } from '../audio/audio';
import { HAGGLE, TALK_RADIUS, TREATS, haggle, passerGift, pickLine, round50, type Treat } from '../game/talk';
import { ITEM_BY_ID } from '../world/catalog';
import type { Market } from '../world/generator';
import { cellCenter } from '../world/grid';
import type { Dialog, Choice } from './dialog';

type Target =
  | { kind: 'vendeuse'; stall: number; x: number; z: number }
  | { kind: 'policier'; x: number; z: number }
  | { kind: 'passant'; walker: Walker; x: number; z: number };

export interface ConversationDeps {
  game: () => Game;
  market: () => Market;
  walkers: () => Walker[];
  traffic: () => Traffic;
  owned: () => string[];
  toast: (text: string, kind?: 'small' | 'bad') => void;
  /** Le policier montre le chemin : guide affiché quelques secondes même s'il est coupé. */
  showWay: () => void;
  /** Réplique enregistrée de la vendeuse ; false si elle n'existe pas (le texte reste alors celui du jeu). */
  voice?: (key: VoiceLine) => boolean;
}

/** Textes des répliques enregistrées (voix de Benin3D, assets-src/LICENCES.md). */
const VOICED: Partial<Record<VoiceLine, string>> = {
  regarde: 'Regarde bien, prends ton temps !',
  pascher: "Venez acheter, c'est pas cher !",
  rabais: "Bon, pour toi j'enlève un peu.",
  aurevoir: 'Une autre fois alors ! Bonne route !',
  payer: "Il faut payer d'abord, hein !",
};

const FAREWELL = ['Au revoir !', 'À plus tard !', 'Merci, bonne soirée !'];

export class Conversations {
  target: Target | null = null;
  private timer = 0;
  private at = { x: 0, z: 0 };
  private rng = mulberry32((Date.now() & 0xffffff) ^ 0x7a1c);

  constructor(
    private dialog: Dialog,
    private d: ConversationDeps,
  ) {}

  /** Cherche quelqu'un à qui parler (toutes les 0,2 s) ; ferme le dialogue si Koffi s'éloigne. */
  update(dt: number, px: number, pz: number): void {
    if (this.dialog.visible) {
      if (Math.hypot(px - this.at.x, pz - this.at.z) > 2.5) this.dialog.hide();
      return;
    }
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.2;
    this.target = this.find(px, pz);
  }

  private find(px: number, pz: number): Target | null {
    let best: Target | null = null;
    let bd = TALK_RADIUS;
    for (const s of this.d.traffic().signals) {
      const dd = Math.hypot(s.x - px, s.z - pz);
      if (dd < bd + 0.6) {
        bd = dd;
        best = { kind: 'policier', x: s.x, z: s.z };
      }
    }
    for (const w of this.d.walkers()) {
      const dd = Math.hypot(w.x - px, w.z - pz);
      if (dd < Math.min(bd, 1.8)) {
        bd = dd;
        best = { kind: 'passant', walker: w, x: w.x, z: w.z };
      }
    }
    const m = this.d.market();
    m.stalls.forEach((s, k) => {
      if (s.face < 0 || !s.items.length) return;
      const x = cellCenter(s.x);
      const z = cellCenter(s.y);
      if (Math.abs(x - px) > 3 || Math.abs(z - pz) > 3) return;
      const dd = Math.hypot(x - px, z - pz);
      if (dd < bd) {
        bd = dd;
        best = { kind: 'vendeuse', stall: k, x, z };
      }
    });
    return best;
  }

  /** Ouvre le dialogue avec la personne la plus proche. */
  open(px: number, pz: number): void {
    const t = this.target;
    if (!t || this.dialog.visible) return;
    this.at = { x: px, z: pz };
    if (t.kind === 'vendeuse') {
      // Une fois sur deux, l'accueil est une phrase enregistrée.
      const voiced = this.rng.chance(0.5) ? this.say(this.rng.pick(['regarde', 'pascher'] as const)) : undefined;
      this.vendor(t.stall, voiced ?? pickLine(this.rng, 'vendeuse'));
    }
    else if (t.kind === 'policier') this.police();
    else this.passer(t.walker);
  }

  /** Dit la réplique enregistrée si elle existe ; renvoie son texte (ou undefined). */
  private say(key: VoiceLine): string | undefined {
    return this.d.voice?.(key) ? VOICED[key] : undefined;
  }

  private close(text?: string): void {
    if (text) this.d.toast(text, 'small');
    this.dialog.hide();
  }

  private vendor(stall: number, line: string): void {
    const g = this.d.game();
    const s = this.d.market().stalls[stall];
    const choices: Choice[] = [];
    const needed = g.neededItems();
    const vexed = g.grudge.has(stall);
    for (const it of s.items.filter((i) => needed.has(i)).slice(0, 2)) {
      const price = g.priceAt(stall, it);
      choices.push({
        label: vexed ? `Acheter ${ITEM_BY_ID[it].name}` : `Marchander ${ITEM_BY_ID[it].name}`,
        sub: vexed ? `${price.toLocaleString('fr-FR')} F (elle est vexée)` : `Prix : ${price.toLocaleString('fr-FR')} F`,
        icon: it,
        onPick: () => (vexed ? this.buy(stall, it, price) : this.haggleMenu(stall, it, price)),
      });
    }
    if (!choices.length) {
      const wares = s.items.slice(0, 3).map((i) => ITEM_BY_ID[i].name).join(', ');
      if (g.phase === 'deliver') line = `Tu as l'air pressé ! Va livrer, je vends ${wares} quand tu reviens.`;
      else if (!g.orders.length) line = `Ici c'est ${wares}. Prends d'abord une commande au téléphone, mon fils.`;
      else {
        const want = [...needed].slice(0, 2).map((i) => ITEM_BY_ID[i].name).join(' et ');
        line = `Je vends ${wares}. ${want ? `Pour ${want}, suis les pastilles, ce n'est pas chez moi.` : ''}`;
      }
    }
    const treat = TREATS.find((t) => t.zone === s.zone);
    if (treat) {
      const owned = treat.kind === 'cosmetic' && this.d.owned().includes(treat.id);
      choices.push({
        label: `S'offrir ${treat.name}`,
        sub: owned ? 'Déjà à toi' : `${treat.price.toLocaleString('fr-FR')} F · ${treat.desc}`,
        icon: 'gift',
        disabled: owned || g.cash < treat.price,
        onPick: () => this.treat(treat),
      });
    }
    choices.push({ label: 'Au revoir', icon: 'talk', onPick: () => this.close(this.say('aurevoir') ?? this.rng.pick(FAREWELL)) });
    this.dialog.show('Vendeuse', 'vendeuse', line, choices);
  }

  private haggleMenu(stall: number, item: string, price: number): void {
    const name = ITEM_BY_ID[item].name;
    const choices: Choice[] = HAGGLE.map((h, i) => ({
      label: `Proposer ${round50(price * (1 - h.off)).toLocaleString('fr-FR')} F`,
      sub: `${h.label} · ${h.chance >= 0.8 ? 'elle dira sûrement oui' : h.chance >= 0.4 ? 'une chance sur deux' : 'osé !'}`,
      icon: 'haggle',
      onPick: () => {
        const r = haggle(this.rng, price, i);
        if (r.ok) {
          const v = this.say('rabais');
          this.buy(stall, item, r.price, v ? `${v} ${r.price.toLocaleString('fr-FR')} F.` : `D'accord, ${r.price.toLocaleString('fr-FR')} F. C'est parce que c'est toi !`);
        } else {
          this.d.game().grudge.add(stall);
          this.dialog.show('Vendeuse', 'vendeuse', `Ah non ! Tu veux me ruiner ? Maintenant c'est ${r.price.toLocaleString('fr-FR')} F.`, [
            { label: `Payer ${r.price.toLocaleString('fr-FR')} F`, icon: 'coin', onPick: () => this.buy(stall, item, r.price) },
            { label: 'Tant pis', icon: 'talk', onPick: () => this.close(this.say('aurevoir') ?? 'Elle boude…') },
          ]);
        }
      },
    }));
    choices.push({ label: `Payer ${price.toLocaleString('fr-FR')} F`, sub: 'Sans discuter', icon: 'coin', onPick: () => this.buy(stall, item, price) });
    this.dialog.show('Vendeuse', 'vendeuse', `${name} ? C'est ${price.toLocaleString('fr-FR')} F, mon fils.`, choices);
  }

  private buy(stall: number, item: string, price: number, thanks?: string): void {
    const g = this.d.game();
    const why = g.whyCantBuy(item, price);
    if (why || !g.buyAt(stall, item, price)) {
      if (g.cash < price) this.say('payer');
      this.d.toast(why ?? 'Achat impossible', 'bad');
      return this.close();
    }
    this.d.toast(`${ITEM_BY_ID[item].name} acheté : ${price.toLocaleString('fr-FR')} F`, 'small');
    const saved = ITEM_BY_ID[item].price - price;
    if (saved > 0) this.d.toast(`${saved.toLocaleString('fr-FR')} F économisés`, 'small');
    if (thanks) {
      this.dialog.show('Vendeuse', 'vendeuse', thanks, [{ label: 'Merci, Maman !', icon: 'talk', onPick: () => this.close() }]);
    } else this.close();
  }

  private treat(t: Treat): void {
    if (!this.d.game().buyTreat(t)) return this.close();
    this.dialog.show('Vendeuse', 'vendeuse', t.kind === 'cosmetic' ? 'Ça te va très bien !' : 'Tiens, ça va te donner la force.', [
      { label: 'Merci !', icon: 'talk', onPick: () => this.close() },
    ]);
  }

  private police(): void {
    this.dialog.show('Policier', 'police', pickLine(this.rng, 'policier'), [
      {
        label: 'Demander le chemin',
        sub: 'Le chemin s’affiche quelques secondes',
        icon: 'house',
        disabled: !this.d.game().orders.length,
        onPick: () => {
          this.d.showWay();
          this.dialog.show('Policier', 'police', 'Va par là, petit. Et regarde à gauche et à droite !', [{ label: 'Merci chef !', icon: 'talk', onPick: () => this.close() }]);
        },
      },
      { label: 'Bonne soirée, chef', icon: 'talk', onPick: () => this.close() },
    ]);
  }

  private passer(w: Walker): void {
    // Le passant s'arrête le temps de la discussion.
    w.wait = Math.max(w.wait, 8);
    const gift = passerGift(this.rng);
    let text = pickLine(this.rng, 'passant');
    if (gift) {
      this.d.game().gift(gift);
      text += ` Tiens, ${gift} F pour ton courage !`;
    }
    this.dialog.show('Passant', 'person', text, [{ label: gift ? 'Merci beaucoup !' : 'Bonne soirée !', icon: 'talk', onPick: () => this.close() }]);
  }
}
