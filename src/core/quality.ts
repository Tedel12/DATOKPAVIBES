// Niveaux de qualité et mesure des images par seconde.
export type Quality = 'high' | 'low';

export interface QualitySettings {
  level: Quality;
  maxDpr: number;
  shadows: boolean;
  textureSize: 1024 | 512;
  groundSize: number;
  maxAnimated: number;
}

export function settingsFor(level: Quality): QualitySettings {
  return level === 'high'
    ? { level, maxDpr: 1.5, shadows: true, textureSize: 1024, groundSize: 2048, maxAnimated: 12 }
    : { level, maxDpr: 1, shadows: false, textureSize: 512, groundSize: 1024, maxAnimated: 6 };
}

/** Mesure glissante des FPS ; signale quand on reste sous un seuil trop longtemps. */
export class FpsMeter {
  fps = 60;
  private frames = 0;
  private acc = 0;
  private lowFor = 0;
  constructor(
    private threshold = 40,
    private window = 5,
  ) {}
  /** Renvoie vrai une fois quand les FPS sont restés sous le seuil pendant la fenêtre. */
  tick(dt: number): boolean {
    this.frames++;
    this.acc += dt;
    if (this.acc >= 0.5) {
      this.fps = this.frames / this.acc;
      this.frames = 0;
      this.acc = 0;
    }
    this.lowFor = this.fps < this.threshold ? this.lowFor + dt : 0;
    if (this.lowFor > this.window) {
      this.lowFor = -Infinity; // une seule alerte
      return true;
    }
    return false;
  }
}
