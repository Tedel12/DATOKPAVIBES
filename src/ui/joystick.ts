// Visuel du joystick flottant : apparaît là où le pouce se pose.
export class Joystick {
  private base: HTMLDivElement;
  private knob: HTMLDivElement;
  constructor(parent: HTMLElement) {
    this.base = document.createElement('div');
    this.base.className = 'joy-base';
    this.knob = document.createElement('div');
    this.knob.className = 'joy-knob';
    this.base.appendChild(this.knob);
    parent.appendChild(this.base);
  }
  show(x: number, y: number): void {
    this.base.style.display = 'block';
    this.update(x, y, 0, 0);
  }
  update(x: number, y: number, dx: number, dy: number): void {
    this.base.style.transform = `translate(${x - 70}px, ${y - 70}px)`;
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  hide(): void {
    this.base.style.display = 'none';
  }
}
