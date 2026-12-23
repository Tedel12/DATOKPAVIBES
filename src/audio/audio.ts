// Audio du jeu (Web Audio). Les vrais fichiers de public/audio/ (npm run audio, voir scripts/build-audio.mjs)
// remplacent un par un les sons de synthèse : musique, brouhaha, effets, cris de vendeurs.
// Tout ce qui manque reste généré par le code. Aucun son avant le premier geste : unlock() est appelé par « Jouer ».

interface AudioManifest {
  formats: string[];
  music: string | null;
  ambience: string | null;
  sfx: Record<string, string>;
  calls: string[];
  /** Répliques des vendeuses (voix enregistrées, scripts/build-audio.mjs, dossier lines/). */
  lines?: Record<string, string>;
}

/** Répliques enregistrées : la clé, et le texte affiché quand elle est dite. */
export type VoiceLine = 'regarde' | 'pascher' | 'rabais' | 'aurevoir' | 'nonmerci' | 'payer' | 'momo';

type Sfx = 'pickup' | 'deliver' | 'horn' | 'splash' | 'basin' | 'combo' | 'phone' | 'bump' | 'fail' | 'crash' | 'click';

const CHORDS = [
  [55, 59, 62], // Sol
  [60, 64, 67], // Do
  [62, 66, 69], // Ré
  [55, 59, 62], // Sol
  [52, 55, 59], // Mi mineur
  [60, 64, 67], // Do
  [62, 66, 69], // Ré
  [55, 59, 62], // Sol
];
const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);

const CALLS = ["Viens voir, prix d'ami !", 'Tomates fraîches !', 'Pagne wax, pagne wax !', 'Bonne fête, mon fils !', 'Approche, approche !', 'Ça, c’est la qualité !', 'Prends ça pour Noël !', 'Je te fais un bon prix !'];

export class GameAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private amb!: GainNode;
  private noise!: AudioBuffer;
  private nextStep = 0;
  private step = 0;
  private timer = 0;
  private callCooldown = 5;
  /** Tempo en BPM, accéléré dans la dernière minute. */
  tempo = 112;
  /** Échantillons chargés (vrais sons) ; vides tant que rien n'est fourni. */
  private samples: { music?: AudioBuffer; ambience?: AudioBuffer; sfx: Map<string, AudioBuffer>; calls: AudioBuffer[]; lines: Map<string, AudioBuffer> } = {
    sfx: new Map(),
    calls: [],
    lines: new Map(),
  };
  /** Dernière réplique dite (pour ne pas couvrir une phrase par une autre). */
  private lineUntil = 0;
  private musicSrc: AudioBufferSourceNode | null = null;
  private synthAmb: GainNode | null = null;
  soundOn = true;
  musicOn = true;

  /** Débloque l'audio (doit être appelé dans un geste de l'utilisateur). */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(ctx.destination);
    this.music = ctx.createGain();
    this.sfx = ctx.createGain();
    this.amb = ctx.createGain();
    this.music.gain.value = this.musicOn ? 0.42 : 0;
    this.sfx.gain.value = this.soundOn ? 0.9 : 0;
    this.amb.gain.value = 0;
    this.music.connect(this.master);
    this.sfx.connect(this.master);
    this.amb.connect(this.master);
    // Bruit blanc réutilisé (2 s).
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.startAmbience();
    this.nextStep = ctx.currentTime + 0.1;
    void this.loadSamples();
  }

  /** Charge public/audio/manifest.json et les fichiers listés (Opus/WebM si lisible, sinon MP3). */
  private async loadSamples(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const base = `${import.meta.env.BASE_URL}audio/`;
    let man: AudioManifest;
    try {
      const r = await fetch(`${base}manifest.json`);
      if (!r.ok) return;
      man = (await r.json()) as AudioManifest;
    } catch {
      return;
    }
    const opus = man.formats.includes('webm') && new Audio().canPlayType('audio/webm; codecs=opus') !== '';
    const ext = opus ? 'webm' : 'mp3';
    const load = async (name: string): Promise<AudioBuffer | undefined> => {
      try {
        // Les noms avec extension (.m4a copiés sans ffmpeg) sont pris tels quels.
        const r = await fetch(`${base}${name.includes('.') ? name : `${name}.${ext}`}`);
        return r.ok ? await ctx.decodeAudioData(await r.arrayBuffer()) : undefined;
      } catch {
        return undefined;
      }
    };
    // Effets et cris d'abord (courts), musique et ambiance ensuite.
    await Promise.all(
      Object.entries(man.sfx).map(async ([k, f]) => {
        const b = await load(f);
        if (b) this.samples.sfx.set(k, b);
      }),
    );
    await Promise.all(
      Object.entries(man.lines ?? {}).map(async ([k, f]) => {
        const b = await load(f);
        if (b) this.samples.lines.set(k, b);
      }),
    );
    for (const f of man.calls) {
      const b = await load(f);
      if (b) this.samples.calls.push(b);
    }
    if (man.ambience) {
      const b = await load(man.ambience);
      if (b) {
        this.samples.ambience = b;
        // Le brouhaha enregistré remplace le bruit filtré et les murmures.
        if (this.synthAmb) this.synthAmb.gain.value = 0;
        const src = ctx.createBufferSource();
        src.buffer = b;
        src.loop = true;
        src.connect(this.amb);
        src.start();
      }
    }
    if (man.music) this.samples.music = await load(man.music);
  }

  setSound(on: boolean): void {
    this.soundOn = on;
    if (this.ctx) this.sfx.gain.value = on ? 0.9 : 0;
    if (this.ctx) this.amb.gain.value = on ? this.amb.gain.value : 0;
  }
  setMusic(on: boolean): void {
    this.musicOn = on;
    if (this.ctx) this.music.gain.value = on ? 0.42 : 0;
  }

  // ---------- Brouhaha du marché ----------
  private ambFilter!: BiquadFilterNode;
  private startAmbience(): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.ambFilter = ctx.createBiquadFilter();
    this.ambFilter.type = 'bandpass';
    this.ambFilter.frequency.value = 700;
    this.ambFilter.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.value = 0.18;
    // Ondulation lente du volume : la foule qui parle.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.31;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.06;
    lfo.connect(lfoG).connect(g.gain);
    lfo.start();
    src.connect(this.ambFilter).connect(g).connect(this.amb);
    src.start();
    this.synthAmb = g;
  }

  /** Murmures : petites bouffées de « voix » filtrées, au hasard. */
  private murmur(): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 500 + Math.random() * 900;
    f.Q.value = 7;
    const g = ctx.createGain();
    const len = 0.15 + Math.random() * 0.35;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.25, t + 0.04);
    g.gain.linearRampToValueAtTime(0, t + len);
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 2 - 1;
    src.connect(f).connect(g).connect(pan).connect(this.amb);
    src.start(t, Math.random(), len + 0.05);
  }

  // ---------- Musique ----------
  private env(t: number, node: AudioParam, peak: number, attack: number, decay: number): void {
    node.setValueAtTime(0.0001, t);
    node.exponentialRampToValueAtTime(peak, t + attack);
    node.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private tone(t: number, freq: number, type: OscillatorType, peak: number, decay: number, out: AudioNode, attack = 0.004, endFreq?: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + decay);
    const g = ctx.createGain();
    this.env(t, g.gain, peak, attack, decay);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  private noiseHit(t: number, peak: number, decay: number, type: BiquadFilterType, freq: number, out: AudioNode, q = 1): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    this.env(t, g.gain, peak, 0.002, decay);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 1.5, decay + 0.05);
  }

  private playStep(t: number, s: number): void {
    const out = this.music;
    const bar = Math.floor(s / 16) % CHORDS.length;
    const k = s % 16;
    const chord = CHORDS[bar];
    // Grosse caisse.
    if (k === 0 || k === 7 || k === 10) this.tone(t, 120, 'sine', 0.9, 0.22, out, 0.002, 45);
    // Shaker sur les doubles croches.
    this.noiseHit(t, k % 2 ? 0.08 : 0.14, 0.05, 'highpass', 7000, out);
    // Cloche agogo (motif ouest-africain), deux tons.
    if ([0, 3, 6, 8, 10, 12, 14].includes(k)) this.tone(t, k === 0 || k === 8 ? 830 : 1250, 'triangle', 0.13, 0.12, out);
    // Conga.
    if (k === 4 || k === 12 || k === 15) this.tone(t, k === 15 ? 260 : 200, 'sine', 0.35, 0.16, out, 0.002, 150);
    // Basse.
    if ([0, 3, 6, 8, 11, 14].includes(k)) {
      const n = chord[0] - 24 + (k === 6 || k === 14 ? 7 : 0);
      this.tone(t, midi(n), 'triangle', 0.42, 0.2, out, 0.01);
    }
    // Guitare highlife : arpèges pincés.
    if (k % 2 === 1 || k === 0) {
      const pat = [0, 1, 2, 1, 2, 0, 1, 2];
      const n = chord[pat[(k >> 1) % pat.length]] + 12 + ((k >> 1) % 4 === 3 ? 12 : 0);
      this.tone(t, midi(n), 'triangle', 0.11, 0.22, out, 0.003);
      this.tone(t, midi(n) * 1.004, 'sawtooth', 0.025, 0.12, out, 0.003);
    }
    // Petite mélodie aux cuivres toutes les deux mesures.
    if (bar % 2 === 1 && [0, 2, 4, 7, 10].includes(k)) {
      const n = chord[[2, 1, 2, 0, 1][[0, 2, 4, 7, 10].indexOf(k)]] + 12;
      this.tone(t, midi(n), 'square', 0.05, 0.18, out, 0.02);
    }
  }

  /** À appeler à chaque image : planifie la musique et l'ambiance. density : 0 calme → 1 foule. */
  update(dt: number, playing: boolean, density: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const music = this.samples.music;
    if (music) {
      // Vraie musique en boucle ; un peu plus rapide pendant le rush.
      if (playing && this.musicOn && !this.musicSrc) {
        this.musicSrc = ctx.createBufferSource();
        this.musicSrc.buffer = music;
        this.musicSrc.loop = true;
        this.musicSrc.connect(this.music);
        this.musicSrc.start();
      } else if ((!playing || !this.musicOn) && this.musicSrc) {
        this.musicSrc.stop();
        this.musicSrc = null;
      }
      if (this.musicSrc) this.musicSrc.playbackRate.value = this.tempo > 115 ? 1.05 : 1;
    } else if (playing && this.musicOn) {
      const stepDur = 60 / this.tempo / 4;
      while (this.nextStep < ctx.currentTime + 0.12) {
        this.playStep(this.nextStep, this.step++);
        this.nextStep += stepDur;
      }
    } else this.nextStep = ctx.currentTime + 0.05;
    const target = playing && this.soundOn ? 0.5 + density * 0.6 : 0;
    this.amb.gain.value += (target - this.amb.gain.value) * Math.min(1, dt * 2);
    this.timer -= dt;
    if (playing && this.soundOn && this.timer <= 0 && !this.samples.ambience) {
      this.timer = 0.15 + Math.random() * (0.6 - density * 0.4);
      this.murmur();
    }
  }

  private rainGain: GainNode | null = null;

  /** Averse : bruit filtré en continu (d'après Benin3D), volume selon la force de la pluie (0-1). */
  setRain(v: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.rainGain) {
      if (v < 0.01) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2400;
      f.Q.value = 0.5;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;
      src.connect(f).connect(this.rainGain).connect(this.amb);
      src.start();
    }
    this.rainGain.gain.setTargetAtTime(v * 0.5, ctx.currentTime, 0.4);
  }

  /** Vrai si la réplique enregistrée existe (sinon le dialogue garde son texte habituel). */
  hasLine(key: VoiceLine): boolean {
    return this.samples.lines.has(key);
  }

  /** Dit une réplique enregistrée de vendeuse ; rien si elle manque ou si une autre est en cours. */
  line(key: VoiceLine, pan = 0): boolean {
    const b = this.samples.lines.get(key);
    if (!this.ctx || !this.soundOn || !b) return false;
    const now = this.ctx.currentTime;
    if (now < this.lineUntil) return false;
    this.lineUntil = now + b.duration;
    this.callCooldown = Math.max(this.callCooldown, b.duration + 2);
    this.playBuffer(b, pan, 1);
    return true;
  }

  /**
   * Cri de vendeur (synthèse vocale française, provisoire), joué près des étals.
   * dist : distance à la vendeuse (m).
   */
  vendorCall(dt: number, dist: number, pan = 0): void {
    this.callCooldown -= dt;
    if (!this.ctx || !this.soundOn || this.callCooldown > 0 || dist > 7) return;
    const calls = this.samples.calls;
    if (calls.length) {
      // Cri enregistré, spatialisé : plus fort de près et du bon côté.
      this.callCooldown = 4 + Math.random() * 5;
      this.playBuffer(calls[Math.floor(Math.random() * calls.length)], pan, Math.max(0.2, 1 - dist / 8));
      return;
    }
    if (!('speechSynthesis' in window)) return;
    this.callCooldown = 7 + Math.random() * 7;
    const u = new SpeechSynthesisUtterance(CALLS[Math.floor(Math.random() * CALLS.length)]);
    u.lang = 'fr-FR';
    u.rate = 1.05;
    u.pitch = 1.1 + Math.random() * 0.3;
    u.volume = Math.max(0.15, 0.7 - dist / 10);
    speechSynthesis.speak(u);
  }

  /** Effet sonore. pan : -1 gauche → 1 droite. vol : 0 → 1. */
  private playBuffer(b: AudioBuffer, pan: number, vol: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = b;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(p).connect(g).connect(this.sfx);
    src.start();
  }

  play(name: Sfx, pan = 0, vol = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.soundOn) return;
    const sample = this.samples.sfx.get(name);
    if (sample) return this.playBuffer(sample, pan, vol);
    const t = ctx.currentTime + 0.01;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    const g = ctx.createGain();
    g.gain.value = vol;
    p.connect(g).connect(this.sfx);
    switch (name) {
      case 'pickup':
        this.tone(t, 520, 'sine', 0.5, 0.12, p, 0.003, 1100);
        this.tone(t + 0.06, 1300, 'triangle', 0.2, 0.1, p);
        break;
      case 'deliver':
        // Tiroir-caisse puis clochettes de Noël.
        this.noiseHit(t, 0.5, 0.06, 'bandpass', 3000, p, 2);
        this.tone(t + 0.05, 1568, 'sine', 0.35, 0.6, p);
        this.tone(t + 0.05, 2093, 'sine', 0.25, 0.7, p);
        for (let k = 0; k < 6; k++) this.tone(t + 0.15 + k * 0.07, [2637, 3136, 2637, 3520, 3136, 3951][k], 'sine', 0.12, 0.35, p);
        break;
      case 'horn':
        for (const dt2 of [0, 0.22]) {
          this.tone(t + dt2, 410, 'square', 0.2, 0.16, p, 0.01);
          this.tone(t + dt2, 520, 'square', 0.15, 0.16, p, 0.01);
        }
        break;
      case 'splash':
        this.noiseHit(t, 0.45, 0.25, 'lowpass', 1800, p);
        this.noiseHit(t + 0.05, 0.2, 0.18, 'highpass', 4000, p);
        break;
      case 'basin':
        for (const f of [523, 1187, 1790, 2471]) this.tone(t, f, 'sine', 0.18, 0.9, p);
        this.noiseHit(t, 0.5, 0.3, 'highpass', 2500, p);
        break;
      case 'combo':
        [0, 4, 7, 12].forEach((n, k) => this.tone(t + k * 0.06, midi(72 + n), 'square', 0.12, 0.12, p));
        break;
      case 'phone':
        for (let k = 0; k < 3; k++) {
          const o = ctx.createOscillator();
          o.type = 'square';
          o.frequency.value = 160;
          const gg = ctx.createGain();
          gg.gain.setValueAtTime(0, t + k * 0.18);
          gg.gain.linearRampToValueAtTime(0.12, t + k * 0.18 + 0.01);
          gg.gain.linearRampToValueAtTime(0, t + k * 0.18 + 0.12);
          o.connect(gg).connect(p);
          o.start(t + k * 0.18);
          o.stop(t + k * 0.18 + 0.14);
        }
        this.tone(t + 0.05, 1318, 'sine', 0.15, 0.15, p);
        this.tone(t + 0.2, 1760, 'sine', 0.15, 0.2, p);
        break;
      case 'bump':
        this.tone(t, 160, 'sine', 0.6, 0.18, p, 0.003, 70);
        break;
      case 'crash':
        this.tone(t, 110, 'sine', 0.9, 0.35, p, 0.002, 40);
        this.noiseHit(t, 0.7, 0.4, 'lowpass', 1200, p);
        break;
      case 'fail':
        [0, -3, -7].forEach((n, k) => this.tone(t + k * 0.12, midi(67 + n), 'triangle', 0.25, 0.25, p));
        break;
      case 'click':
        this.tone(t, 900, 'sine', 0.2, 0.05, p);
        break;
    }
  }
}

export const audio = new GameAudio();
