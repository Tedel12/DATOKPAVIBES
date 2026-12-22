// Niveaux de qualité (bas, moyen, haut), choix automatique selon l'appareil
// puis selon les images par seconde mesurées.
export type Quality = 'high' | 'medium' | 'low';

export interface QualitySettings {
  level: Quality;
  maxDpr: number;
  shadows: boolean;
  shadowMap: number;
  /** Bloom, étalonnage et vignette en post-traitement. */
  post: boolean;
  textureSize: 1024 | 512;
  groundSize: number;
  maxAnimated: number;
  /** Beaucoup de foule, de voitures, de poussière (haut et moyen). */
  rich: boolean;
}

export function settingsFor(level: Quality): QualitySettings {
  if (level === 'high') return { level, maxDpr: 1.5, shadows: true, shadowMap: 2048, post: true, textureSize: 1024, groundSize: 2048, maxAnimated: 12, rich: true };
  if (level === 'medium') return { level, maxDpr: 1.25, shadows: true, shadowMap: 1024, post: false, textureSize: 1024, groundSize: 2048, maxAnimated: 10, rich: true };
  return { level, maxDpr: 1, shadows: false, shadowMap: 512, post: false, textureSize: 512, groundSize: 1024, maxAnimated: 6, rich: false };
}

/** Premier choix en mode auto : téléphone modeste → bas, téléphone → moyen, ordinateur → haut. */
export function guessQuality(env: { coarse: boolean; cores: number; memory: number; width: number }): Quality {
  if (env.coarse && (env.cores <= 4 || env.memory <= 3)) return 'low';
  if (env.coarse || env.width < 900) return 'medium';
  return 'high';
}

export const lower = (q: Quality): Quality => (q === 'high' ? 'medium' : 'low');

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
  /** Réarme l'alerte (après un changement de qualité). */
  reset(): void {
    this.lowFor = 0;
  }
}
