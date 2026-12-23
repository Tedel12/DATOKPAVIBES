// Chaîne audio : assets-src/audio/ -> public/audio/ + manifest.json lu par le jeu.
//
// Dépose tes fichiers (wav, mp3, m4a, ogg, webm, flac) ainsi :
//   assets-src/audio/music.*            boucle de musique (90-120 s)
//   assets-src/audio/ambience.*         brouhaha du marché en boucle (~30 s)
//   assets-src/audio/sfx/<nom>.*        effets : pickup, deliver, horn, splash, basin, combo, phone, bump, fail, crash, click
//   assets-src/audio/calls/*.*          cris de vendeurs (1-2 s chacun, 15 à 25 fichiers, fon et français)
//   assets-src/audio/lines/<clé>.*      répliques des vendeuses (regarde, pascher, rabais, aurevoir, nonmerci, payer, momo)
//
// Avec ffmpeg : chaque son est normalisé, coupé de ses silences (cris) et encodé en Opus/WebM + MP3 (repli iPhone).
// Sans ffmpeg : les .mp3 et .m4a (AAC) sont copiés tels quels (lisibles partout) et gardent leur extension dans le
// manifeste ; les autres formats sont ignorés avec un avertissement.
// Le jeu garde ses sons de synthèse pour tout ce qui manque.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SRC = path.resolve('assets-src/audio');
const OUT = path.resolve('public/audio');
const EXT = ['.wav', '.mp3', '.m4a', '.ogg', '.webm', '.flac', '.aac'];
const SFX = ['pickup', 'deliver', 'horn', 'splash', 'basin', 'combo', 'phone', 'bump', 'fail', 'crash', 'click'];

let ffmpeg = false;
try {
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  ffmpeg = true;
} catch {
  console.warn('ffmpeg absent : seuls les .mp3 et .m4a sont copiés (brew install ffmpeg pour Opus/WebM).');
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const manifest = { formats: ffmpeg ? ['webm', 'mp3'] : ['mp3'], music: null, ambience: null, sfx: {}, calls: [], lines: {} };
let bytes = 0;

const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => EXT.includes(path.extname(f).toLowerCase())).sort() : []);
const find = (base) => list(SRC).find((f) => path.parse(f).name.toLowerCase() === base);

/** Encode (ou copie) un fichier ; renvoie le nom de sortie sans extension, ou null. */
function encode(src, name, kind) {
  if (ffmpeg) {
    // Musique et ambiance en stéréo 96 kb/s, effets et cris en mono 48 kb/s ; volume normalisé (EBU R128).
    const stereo = kind === 'music' || kind === 'ambience';
    const filters = ['loudnorm=I=-16:TP=-1.5:LRA=11'];
    if (kind === 'call' || kind === 'sfx') filters.unshift('silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=1:stop_threshold=-45dB');
    const common = ['-y', '-loglevel', 'error', '-i', src, '-af', filters.join(','), '-ac', stereo ? '2' : '1', '-ar', '48000'];
    execFileSync('ffmpeg', [...common, '-c:a', 'libopus', '-b:a', stereo ? '96k' : '48k', path.join(OUT, `${name}.webm`)]);
    execFileSync('ffmpeg', [...common, '-c:a', 'libmp3lame', '-b:a', stereo ? '112k' : '64k', path.join(OUT, `${name}.mp3`)]);
  } else {
    const ext = path.extname(src).toLowerCase();
    if (ext !== '.mp3' && ext !== '.m4a') {
      console.warn(`  ignoré (pas de ffmpeg) : ${path.relative(SRC, src)}`);
      return null;
    }
    fs.copyFileSync(src, path.join(OUT, `${name}${ext}`));
    bytes += fs.statSync(path.join(OUT, `${name}${ext}`)).size;
    // .m4a : l'extension va dans le manifeste (le jeu ajoute .mp3 ou .webm aux noms sans extension).
    return ext === '.mp3' ? name : `${name}${ext}`;
  }
  for (const f of fs.readdirSync(OUT)) if (path.parse(f).name === name) bytes += fs.statSync(path.join(OUT, f)).size;
  return name;
}

for (const kind of ['music', 'ambience']) {
  const f = find(kind);
  if (f) manifest[kind] = encode(path.join(SRC, f), kind, kind);
}
for (const f of list(path.join(SRC, 'sfx'))) {
  const n = path.parse(f).name.toLowerCase();
  if (!SFX.includes(n)) {
    console.warn(`  effet inconnu (noms possibles : ${SFX.join(', ')}) : ${f}`);
    continue;
  }
  const out = encode(path.join(SRC, 'sfx', f), `sfx-${n}`, 'sfx');
  if (out) manifest.sfx[n] = out;
}
list(path.join(SRC, 'calls')).forEach((f, i) => {
  const out = encode(path.join(SRC, 'calls', f), `call-${String(i + 1).padStart(2, '0')}`, 'call');
  if (out) manifest.calls.push(out);
});

for (const f of list(path.join(SRC, 'lines'))) {
  const n = path.parse(f).name.toLowerCase();
  const out = encode(path.join(SRC, 'lines', f), `line-${n}`, 'call');
  if (out) manifest.lines[n] = out;
}

fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
const mb = bytes / 1024 / 1024;
console.log(`Audio : musique ${manifest.music ? 'oui' : 'non'}, ambiance ${manifest.ambience ? 'oui' : 'non'}, ${Object.keys(manifest.sfx).length} effets, ${manifest.calls.length} cris, ${Object.keys(manifest.lines).length} répliques ; ${mb.toFixed(2)} Mo`);
if (mb > 1.5) console.warn('  Au-delà du budget audio (1,5 Mo, toutes versions comprises) : raccourcis ou baisse le débit.');
