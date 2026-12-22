// Démarrage : chargement, génération du marché, boucle de jeu et rendu.
import * as THREE from 'three';
import './ui/styles.css';
import { Input } from './core/input';
import { startLoop } from './core/loop';
import { FpsMeter, settingsFor, type Quality } from './core/quality';
import { randomSeed } from './core/rng';
import { loadGltf, loadTexture, loadedBytes } from './assets/loader';
import { AnimationBank, createKoffi } from './assets/characters';
import { createPlayer, stepPlayer, type PlayerState } from './entities/player';
import { generateMarket, type Market } from './world/generator';
import { cellCenter, DIRS } from './world/grid';
import { kenneyPieces } from './world/kit';
import { buildMarket, type MarketView } from './world/build/market';
import { ThirdPersonCamera } from './render/camera';
import { createRenderer, makeEnvironment } from './render/renderer';
import { Lights } from './render/lights';
import { Sky } from './render/sky';
import { DebugPanel } from './ui/debug';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLDivElement;

const quality: Quality = (localStorage.getItem('dd-quality') as Quality) || 'high';
const q = settingsFor(quality);

const loading = document.createElement('div');
loading.className = 'loading';
loading.innerHTML = 'Dantokpa Dash<small>Chargement du marché…</small>';
ui.appendChild(loading);

async function boot(): Promise<void> {
  const renderer = createRenderer(canvas, q);
  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer);
  scene.environmentIntensity = 0.35;
  scene.fog = new THREE.Fog('#e8a77a', 30, 105);
  const sky = new Sky();
  scene.add(sky.mesh);
  const lights = new Lights(scene, q);
  sky.set('#5a78b8', '#ffb36b', lights.sunDir);

  const [koffiGltf, kitGltf, steel, steelNormal] = await Promise.all([
    loadGltf('koffi'),
    loadGltf('kit'),
    loadTexture('steel-color', quality),
    loadTexture('steel-normal', quality, false),
  ]);
  const kit = kenneyPieces(kitGltf);
  const bank = new AnimationBank(koffiGltf);
  const koffi = createKoffi(koffiGltf, bank);
  scene.add(koffi.object);

  const tpc = new ThirdPersonCamera(innerWidth / innerHeight, 0);
  const input = new Input(canvas, ui);
  const debug = new DebugPanel(ui);
  const fps = new FpsMeter();

  let market: Market;
  let view: MarketView | null = null;
  let player: PlayerState;
  const prev = new THREE.Vector2();

  const newMarket = (seed: number): void => {
    if (view) {
      scene.remove(view.group);
      view.dispose();
    }
    market = generateMarket(seed);
    view = buildMarket(market, kit, { steel, steelNormal }, q);
    scene.add(view.group);
    const e0 = market.exits[0];
    const [dx, dy] = DIRS[e0.inward];
    const heading = Math.atan2(dx, dy);
    player = createPlayer(cellCenter(market.start.x), cellCenter(market.start.y), heading);
    prev.set(player.x, player.z);
    tpc.yaw = heading;
    tpc.snap();
    history.replaceState(null, '', `#seed=${seed}`);
  };
  const hashSeed = Number(/seed=(\d+)/.exec(location.hash)?.[1]);
  newMarket(Number.isFinite(hashSeed) && hashSeed > 0 ? hashSeed : randomSeed());

  input.onAction = (a) => {
    if (a === 'debug') debug.toggle();
    if (a === 'reseed') newMarket(randomSeed());
  };

  const resize = (): void => {
    renderer.setSize(innerWidth, innerHeight, false);
    tpc.camera.aspect = innerWidth / innerHeight;
    tpc.camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const pos = new THREE.Vector3();
  let lastHeading = player!.heading;
  loading.style.opacity = '0';
  setTimeout(() => loading.remove(), 600);

  startLoop(
    (dt) => {
      const st = input.poll(dt);
      prev.set(player.x, player.z);
      stepPlayer(player, st.move, tpc.yaw, dt, market.cells);
    },
    (alpha, frameDt) => {
      pos.set(prev.x + (player.x - prev.x) * alpha, 0, prev.y + (player.z - prev.y) * alpha);
      const speed = Math.hypot(player.vx, player.vz);
      let dh = player.heading - lastHeading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      lastHeading = player.heading;
      koffi.object.position.copy(pos);
      koffi.object.rotation.y = player.heading;
      koffi.update(frameDt, speed, dh / Math.max(frameDt, 1e-3));
      tpc.update(frameDt, pos, player.heading, speed, input.takeCamDelta(), input.state.sinceCam, market.cells);
      view!.update(frameDt, tpc.camera.position, pos);
      lights.follow(pos);
      renderer.render(scene, tpc.camera);
      fps.tick(frameDt);
      debug.update(frameDt, renderer.info, {
        fps: fps.fps,
        'poids': `${(loadedBytes() / 1024 / 1024).toFixed(2)} Mo`,
        'graine': market.seed,
        'qualité': quality,
      });
    },
  );
}

boot().catch((err) => {
  console.error(err);
  loading.innerHTML = `Oups, le marché n'a pas pu charger.<small>${String(err)}</small>`;
});
