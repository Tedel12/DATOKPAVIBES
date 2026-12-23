// Entrées : joystick flottant (moitié gauche), glisser caméra (moitié droite),
// clavier (ZQSD / WASD / flèches, par position physique), clic droit glissé.
import { Joystick } from '../ui/joystick';

export interface InputState {
  move: { x: number; y: number };
  /** Rotation caméra accumulée depuis la dernière lecture (radians). */
  camDelta: number;
  /** Secondes depuis le dernier geste caméra. */
  sinceCam: number;
  sprint: boolean;
  noThanks: boolean;
}

/** Allure de marche (fraction de la vitesse de course) : 5 m/s × 0,36 ≈ 1,8 m/s. */
const WALK = 0.36;

type KeyAction = 'moto' | 'bike' | 'debug' | 'reseed' | 'pause' | 'sprint' | 'noThanks' | 'accept' | 'refuse' | 'talk' | 'choice1' | 'choice2' | 'choice3' | 'choice4';

export class Input {
  readonly state: InputState = { move: { x: 0, y: 0 }, camDelta: 0, sinceCam: 99, sprint: false, noThanks: false };
  private keys = new Set<string>();
  private joyId = -1;
  private joyOrigin = { x: 0, y: 0 };
  private joyVec = { x: 0, y: 0 };
  private camId = -1;
  private camLastX = 0;
  private taps: number[] = [];
  private joystick: Joystick;
  onAction: (a: KeyAction) => void = () => {};

  constructor(private el: HTMLElement, ui: HTMLElement) {
    this.joystick = new Joystick(ui);
    el.addEventListener('pointerdown', this.down);
    addEventListener('pointermove', this.moveEv);
    addEventListener('pointerup', this.up);
    addEventListener('pointercancel', this.up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      const map: Record<string, KeyAction> = { KeyF: 'debug', KeyR: 'reseed', Escape: 'pause', Space: 'sprint', KeyE: 'noThanks', KeyY: 'accept', KeyN: 'refuse', KeyT: 'talk', KeyM: 'moto', KeyV: 'bike', Digit1: 'choice1', Digit2: 'choice2', Digit3: 'choice3', Digit4: 'choice4', Numpad1: 'choice1', Numpad2: 'choice2', Numpad3: 'choice3', Numpad4: 'choice4' };
      const a = map[e.code];
      if (a) {
        e.preventDefault();
        this.onAction(a);
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  private down = (e: PointerEvent): void => {
    const w = this.el.clientWidth;
    const isMouse = e.pointerType === 'mouse';
    // Triple tap (au doigt) : panneau de debug.
    if (!isMouse) {
      const now = performance.now();
      this.taps = [...this.taps.filter((t) => now - t < 500), now];
      if (this.taps.length >= 3) {
        this.taps = [];
        this.onAction('debug');
      }
    }
    if ((isMouse && e.button === 2) || (!isMouse && e.clientX > w / 2)) {
      if (this.camId < 0) {
        this.camId = e.pointerId;
        this.camLastX = e.clientX;
      }
    } else if (e.button === 0 && this.joyId < 0 && (isMouse || e.clientX <= w / 2)) {
      this.joyId = e.pointerId;
      this.joyOrigin = { x: e.clientX, y: e.clientY };
      this.joyVec = { x: 0, y: 0 };
      this.joystick.show(e.clientX, e.clientY);
    }
  };

  private moveEv = (e: PointerEvent): void => {
    if (e.pointerId === this.joyId) {
      const R = 60;
      let dx = e.clientX - this.joyOrigin.x;
      let dy = e.clientY - this.joyOrigin.y;
      const l = Math.hypot(dx, dy);
      if (l > R) {
        // Le socle suit le pouce s'il va trop loin.
        this.joyOrigin.x += (dx / l) * (l - R);
        this.joyOrigin.y += (dy / l) * (l - R);
        dx = (dx / l) * R;
        dy = (dy / l) * R;
      }
      this.joyVec = { x: dx / R, y: -dy / R };
      this.joystick.update(this.joyOrigin.x, this.joyOrigin.y, dx, dy);
    } else if (e.pointerId === this.camId) {
      this.state.camDelta -= (e.clientX - this.camLastX) * 0.008;
      this.camLastX = e.clientX;
      this.state.sinceCam = 0;
    }
  };

  private up = (e: PointerEvent): void => {
    if (e.pointerId === this.joyId) {
      this.joyId = -1;
      this.joyVec = { x: 0, y: 0 };
      this.joystick.hide();
    }
    if (e.pointerId === this.camId) this.camId = -1;
  };

  /** À appeler à chaque pas : met à jour move depuis clavier + joystick. */
  poll(dt: number): InputState {
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (x || y) {
      // Maj enfoncée : Koffi marche au lieu de trottiner.
      const l = Math.hypot(x, y) / (k.has('ShiftLeft') || k.has('ShiftRight') ? WALK : 1);
      x /= l;
      y /= l;
    } else {
      // Zone morte du joystick ; à mi-course Koffi marche, poussé au bord il court.
      const l = Math.hypot(this.joyVec.x, this.joyVec.y);
      if (l > 0.12) {
        const m = Math.min(1, l);
        const f = m < 0.6 ? (WALK * m) / 0.6 : WALK + ((m - 0.6) / 0.4) * (1 - WALK);
        x = (this.joyVec.x / l) * f;
        y = (this.joyVec.y / l) * f;
      }
    }
    this.state.move.x = x;
    this.state.move.y = y;
    if (this.camId < 0) this.state.sinceCam += dt;
    this.state.sprint = k.has('Space');
    return this.state;
  }

  /** Lit et remet à zéro la rotation caméra accumulée. */
  takeCamDelta(): number {
    const d = this.state.camDelta;
    this.state.camDelta = 0;
    return d;
  }
}
