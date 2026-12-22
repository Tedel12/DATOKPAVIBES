// Démarrage : chargement, écrans, partie (logique + rendu).
import * as THREE from 'three';
import './ui/styles.css';
import { Input } from './core/input';
import { startLoop } from './core/loop';
import { FpsMeter, settingsFor } from './core/quality';
import { mulberry32, randomSeed } from './core/rng';
import { loadSave, writeSave } from './core/save';
import { loadGltf, loadTexture, loadedBytes } from './assets/loader';
import { AnimationBank, createKoffi, prepareBase, randomLook, type CharacterBase, type Look } from './assets/characters';
import { Crowd } from './entities/crowd';
import { buildPeople, type PeopleView } from './world/build/people';
import { createPlayer, resolveCircle, stepPlayer, type PlayerState } from './entities/player';
import { Game, DEFAULT_OPTIONS } from './game/state';
import { formatClock, isRush } from './game/clock';
import { pickupPoint } from './game/orders';
import { generateMarket, type Market } from './world/generator';
import { cellCenter, DIRS, GRID, idx, toCell } from './world/grid';
import { findPath } from './world/pathfinding';
import { ITEM_BY_ID } from './world/catalog';
import { kenneyPieces } from './world/kit';
import { buildMarket, type MarketView } from './world/build/market';
import { buildExits, type ExitsView } from './world/build/exits';
import { ThirdPersonCamera } from './render/camera';
import { createRenderer, makeEnvironment } from './render/renderer';
import { Lights } from './render/lights';
import { Sky } from './render/sky';
import { Markers, makeItemAtlas } from './render/markers';
import { PathLine } from './render/pathline';
import { Confetti } from './render/particles';
import { DebugPanel } from './ui/debug';
import { Hud } from './ui/hud';
import { OrderCards } from './ui/orders-cards';
import { Minimap } from './ui/minimap';
import { endScreenHtml, showScreen } from './ui/menus';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLDivElement;
const save = loadSave();
const quality = save.settings.quality === 'low' ? 'low' : 'high';
const q = settingsFor(quality);

const loading = document.createElement('div');
loading.className = 'loading';
loading.innerHTML = 'Dantokpa Dash<small>Chargement du marché…</small>';
ui.appendChild(loading);

const vibrate = (p: number | number[]): void => {
  if ('vibrate' in navigator) navigator.vibrate(p);
};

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

  const [koffiGltf, kitGltf, steel, steelNormal, itemAtlas, ...peopleGltf] = await Promise.all([
    loadGltf('koffi'),
    loadGltf('kit'),
    loadTexture('steel-color', quality),
    loadTexture('steel-normal', quality, false),
    makeItemAtlas(),
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => loadGltf(`p${i}`)),
  ]);
  const peopleBases: CharacterBase[] = peopleGltf.map((g) => prepareBase(g));
  const lookRng = mulberry32(99);
  const looks: Look[] = Array.from({ length: 16 }, () => randomLook(lookRng));
  const kit = kenneyPieces(kitGltf);
  const bank = new AnimationBank(koffiGltf);
  const koffi = createKoffi(prepareBase(koffiGltf), bank);
  scene.add(koffi.object);
  const markers = new Markers(itemAtlas.texture, itemAtlas.slot);
  const pathLine = new PathLine();
  const confetti = new Confetti();
  scene.add(markers.group, pathLine.mesh, confetti.mesh);

  const tpc = new ThirdPersonCamera(innerWidth / innerHeight, 0);
  const input = new Input(canvas, ui);
  const hud = new Hud(ui);
  const cards = new OrderCards(hud.root);
  const minimap = new Minimap(hud.root);
  const debug = new DebugPanel(ui);
  const fps = new FpsMeter();

  let market: Market;
  let view: MarketView | null = null;
  let exits: ExitsView | null = null;
  let people: PeopleView | null = null;
  let crowd: Crowd;
  let game: Game;
  let player: PlayerState;
  let running = false;
  let paused = false;
  let sprintLeft = 0;
  let sprintCool = 0;
  let shake = 0;
  let guideTimer = 0;
  let mapTargets: { x: number; z: number }[] = [];
  const prev = new THREE.Vector2();
  const pos = new THREE.Vector3();

  cards.onTrack = (id) => {
    game.track(id);
    guideTimer = 0;
  };

  const newGame = async (seed: number): Promise<void> => {
    if (view) {
      scene.remove(view.group);
      view.dispose();
    }
    if (exits) {
      scene.remove(exits.group);
      exits.dispose();
    }
    if (people) {
      scene.remove(people.group);
      people.dispose();
    }
    market = generateMarket(seed);
    view = buildMarket(market, kit, { steel, steelNormal }, q);
    scene.add(view.group);
    exits = await buildExits(market);
    scene.add(exits.group);
    minimap.setMarket(market);
    cards.clear();
    game = new Game(market, { ...DEFAULT_OPTIONS, maxActive: 2, noGuide: !save.settings.guide });
    bindGameEvents();
    const e0 = market.exits[0];
    const [dx, dy] = DIRS[e0.inward];
    const heading = Math.atan2(dx, dy);
    player = createPlayer(cellCenter(market.start.x), cellCenter(market.start.y), heading);
    prev.set(player.x, player.z);
    crowd = new Crowd(market.cells, market.lane, mulberry32(seed ^ 0xc0), q.level === 'high' ? 8 : 3, peopleBases.length, looks.length, player.x, player.z);
    people = buildPeople(market, peopleBases, bank, crowd, looks);
    scene.add(people.group);
    tpc.yaw = heading;
    tpc.snap();
    sprintLeft = sprintCool = 0;
    koffi.setBagFill(0, game.opts.capacity);
    markers.set([]);
    mapTargets = [];
    pathLine.hide();
    history.replaceState(null, '', `#seed=${seed}`);
  };

  const bindGameEvents = (): void => {
    game.events.on('order', (o) => {
      vibrate([60, 60, 60]);
      hud.toast(`Nouvelle commande : ${o.client}`, 'small');
      guideTimer = 0;
    });
    game.events.on('pickup', ({ item }) => {
      vibrate(30);
      hud.toast(ITEM_BY_ID[item].name, 'small');
      koffi.setBagFill(game.bagCount(), game.opts.capacity);
      guideTimer = 0;
    });
    game.events.on('full', () => hud.toast('Sac plein !', 'bad'));
    game.events.on('deliver', ({ tip, fast, combo }) => {
      vibrate([40, 40, 90]);
      confetti.burst(pos.x, 1.6, pos.z);
      shake = 0.35;
      hud.toast(`+${tip.toLocaleString('fr-FR')} F`);
      if (fast) hud.toast('Rapide !', 'small', 350);
      if (combo > 1) hud.toast(`Combo x${combo}`, 'small', 700);
      koffi.setBagFill(game.bagCount(), game.opts.capacity);
      guideTimer = 0;
    });
    game.events.on('fail', (o) => {
      vibrate(220);
      shake = 0.25;
      hud.toast(`${o.client} a annulé…`, 'bad');
      koffi.setBagFill(game.bagCount(), game.opts.capacity);
      guideTimer = 0;
    });
    game.events.on('over', () => {
      running = false;
      const r = game.over!;
      const record = r.score > save.best;
      save.best = Math.max(save.best, r.score);
      save.wallet += r.score;
      save.games++;
      writeSave(save);
      setTimeout(() => {
        showScreen(ui, endScreenHtml(r, save.best, record), { '.again': () => void play() });
      }, 600);
    });
  };

  const play = async (): Promise<void> => {
    await newGame(randomSeed());
    running = true;
    paused = false;
  };

  const pause = (): void => {
    if (!running || paused) return;
    paused = true;
    showScreen(
      ui,
      `<h1>Pause</h1><p>${formatClock(game.t)} · ${game.score.toLocaleString('fr-FR')} F</p>
       <div class="row"><button class="btn resume">Reprendre</button><button class="btn alt restart">Recommencer</button></div>`,
      { '.resume': () => (paused = false), '.restart': () => void play() },
    );
  };

  const sprint = (): void => {
    if (!running || paused || sprintCool > 0) return;
    sprintLeft = 1.5;
    sprintCool = 1.5 + 4;
  };
  hud.sprintBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    sprint();
  });
  hud.menuBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    pause();
  });

  input.onAction = (a) => {
    if (a === 'debug') debug.toggle();
    if (a === 'reseed' && running) void newGame(randomSeed());
    if (a === 'pause') pause();
    if (a === 'sprint') sprint();
  };

  const resize = (): void => {
    renderer.setSize(innerWidth, innerHeight, false);
    tpc.camera.aspect = innerWidth / innerHeight;
    tpc.camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  // Le marché du menu : une graine fixe tirée au hasard, Koffi attend à l'entrée.
  const hashSeed = Number(/seed=(\d+)/.exec(location.hash)?.[1]);
  await newGame(Number.isFinite(hashSeed) && hashSeed > 0 ? hashSeed : randomSeed());
  loading.style.opacity = '0';
  setTimeout(() => loading.remove(), 600);
  showScreen(
    ui,
    `<h1>Dantokpa Dash</h1><h2>24 décembre, 18h00. Les commandes tombent !</h2>
     ${save.best ? `<p>Record : ${save.best.toLocaleString('fr-FR')} F · Pourboires : ${save.wallet.toLocaleString('fr-FR')} F</p>` : '<p>Ramasse les articles dans les allées, livre-les à la bonne sortie avant la fin du chrono.</p>'}
     <div class="row" style="margin-top:12px"><button class="btn play">Jouer</button></div>`,
    {
      '.play': () => {
        running = true;
      },
    },
  );

  const updateGuide = (): void => {
    const target = game.guideTarget(player.x, player.z);
    const tracked = game.trackedOrder();
    exits!.setBeacon(tracked?.exit ?? null, tracked ? game.isReady(tracked) : false);
    if (!target || !save.settings.guide) {
      pathLine.hide();
    } else {
      const from = idx(Math.max(0, Math.min(GRID - 1, toCell(player.x))), Math.max(0, Math.min(GRID - 1, toCell(player.z))));
      const path = findPath(market.cells, market.lane, from, target.cell);
      if (path) {
        const pts = [{ x: player.x, z: player.z }, ...path.cells.slice(1).map((c) => ({ x: cellCenter(c % GRID), z: cellCenter(Math.floor(c / GRID)) }))];
        pathLine.set(pts, target.kind === 'exit' ? '#7bff9a' : '#ffb347');
      }
    }
    const marked = game.markedStalls(player.x, player.z).map(({ stall, item }) => {
      const s = market.stalls[stall];
      const p = pickupPoint(s);
      return { x: cellCenter(s.x), y: 3.5, z: cellCenter(s.y), item, gx: p.x, gz: p.z };
    });
    markers.set(marked);
    mapTargets = marked.map((m) => ({ x: m.gx, z: m.gz }));
  };

  let lastHeading = player!.heading;
  startLoop(
    (dt) => {
      const st = input.poll(dt);
      prev.set(player.x, player.z);
      if (!running || paused) return;
      if (sprintLeft > 0) sprintLeft -= dt;
      if (sprintCool > 0) sprintCool -= dt;
      const mul = (sprintLeft > 0 ? 1.5 : 1) * (game.opts.speed / 5);
      stepPlayer(player, st.move, tpc.yaw, dt, market.cells, mul);
      crowd.update(dt, player.x, player.z);
      if (crowd.pushOut(player)) resolveCircle(player, market.cells);
      game.update(dt, player.x, player.z);
    },
    (alpha, frameDt) => {
      const live = running && !paused;
      const dt = live ? frameDt : 0;
      pos.set(prev.x + (player.x - prev.x) * alpha, 0, prev.y + (player.z - prev.y) * alpha);
      const speed = Math.hypot(player.vx, player.vz);
      let dh = player.heading - lastHeading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      lastHeading = player.heading;
      koffi.object.position.copy(pos);
      koffi.object.rotation.y = player.heading;
      koffi.update(frameDt, live ? speed : 0, dh / Math.max(frameDt, 1e-3));
      tpc.update(frameDt, pos, player.heading, speed, input.takeCamDelta(), input.state.sinceCam, market.cells, input.state.move.x);
      if (shake > 0) {
        shake = Math.max(0, shake - frameDt);
        tpc.camera.position.x += (Math.random() - 0.5) * shake * 0.5;
        tpc.camera.position.y += (Math.random() - 0.5) * shake * 0.5;
      }
      view!.update(frameDt, tpc.camera.position, pos);
      people!.update(dt, pos);
      if (live) {
        guideTimer -= dt;
        if (guideTimer <= 0) {
          guideTimer = 0.3;
          updateGuide();
        }
      }
      markers.update(frameDt, pos, game.pickStall >= 0 ? game.pickProgress / 0.6 : 0);
      pathLine.update(dt);
      confetti.update(frameDt);
      exits!.update(frameDt);
      lights.follow(pos);
      renderer.render(scene, tpc.camera);

      hud.update(game.score, formatClock(game.t), isRush(game.t), game.stars, game.combo, Math.max(0, sprintCool) / 5.5);
      cards.update(game.orders, game.trackedOrder()?.id ?? null);
      const tracked = game.trackedOrder();
      const ex = tracked ? market.exits.find((e) => e.id === tracked.exit)! : null;
      minimap.draw(
        player.x,
        player.z,
        player.heading,
        tpc.yaw,
        mapTargets,
        ex ? { x: cellCenter(ex.x), z: cellCenter(ex.y) } : null,
      );
      fps.tick(frameDt);
      debug.update(frameDt, renderer.info, {
        fps: fps.fps,
        poids: `${(loadedBytes() / 1024 / 1024).toFixed(2)} Mo`,
        graine: market.seed,
        qualité: quality,
      });
    },
  );
}

boot().catch((err) => {
  console.error(err);
  loading.innerHTML = `Oups, le marché n'a pas pu charger.<small>${String(err)}</small>`;
});
