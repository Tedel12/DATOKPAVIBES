// Démarrage : chargement, écrans, partie (logique + rendu).
import * as THREE from 'three';
import './ui/styles.css';
import { Input } from './core/input';
import { startLoop } from './core/loop';
import { FpsMeter, guessQuality, lower, settingsFor, type Quality } from './core/quality';
import { mulberry32, randomSeed } from './core/rng';
import { loadSave, writeSave } from './core/save';
import { loadGltf, loadModel, loadTexture, loadedBytes } from './assets/loader';
import { loadBenin } from './world/build/benin';
import { AnimationBank, createKoffi, prepareBase, type CharacterBase, type Sex } from './assets/characters';
import { Crowd } from './entities/crowd';
import { OFFER_PRICE } from './entities/vendeuse';
import { Obstacles } from './game/obstacles';
import { ZemSystem } from './entities/zem';
import { buildHazards, type HazardsView } from './world/build/hazards';
import { buildBedroom } from './world/build/bedroom';
import { buildMintKit } from './world/build/mint';
import { buildPeople, type PeopleView } from './world/build/people';
import { createPlayer, resolveCircle, stepPlayer, type PlayerState } from './entities/player';
import { BIKE_SPEED, Game, HAND_TIME, MOTO_PRICE, MOTO_SPEED, PHONE_TIME } from './game/state';
import { evening, formatClock, GAME_LENGTH, isRush } from './game/clock';
import { audio } from './audio/audio';
import { buildDecor, type DecorView } from './world/build/decor';
import { buildCity, type CityView } from './world/build/city';
import { buildTraffic, type TrafficView } from './world/build/traffic';
import { ZemAlert } from './ui/zem-alert';
import { Phone } from './ui/phone';
import { Dialog } from './ui/dialog';
import { Conversations } from './ui/conversations';
import { buildDoors, type DoorsView } from './world/build/doors';
import { doorPoint } from './game/orders';
import { computeTip } from './game/scoring';
import { pickupPoint } from './game/orders';
import { generateMarket, type Market } from './world/generator';
import { cellCenter, DIRS, GRID, idx, inMarket, toCell } from './world/grid';
import { findPath } from './world/pathfinding';
import { ITEM_BY_ID } from './world/catalog';
import { kenneyPieces } from './world/kit';
import { buildMarket, type MarketView } from './world/build/market';
import { buildExits, type ExitsView } from './world/build/exits';
import { ThirdPersonCamera } from './render/camera';
import { applyQuality, createRenderer, makeEnvironment } from './render/renderer';
import { Lights } from './render/lights';
import { Sky } from './render/sky';
import { Markers, makeItemAtlas } from './render/markers';
import { Exchange } from './render/exchange';
import { Rain } from './render/rain';
import { loadTripoCast, type TripoCast } from './assets/tripo';
import { makeShowers, rainAt, type Shower } from './game/weather';
import { PathLine } from './render/pathline';
import { Confetti } from './render/particles';
import { Dust } from './render/dust';
import { Post } from './render/post';
import { DebugPanel } from './ui/debug';
import { iconSvg } from './ui/icons';
import { Hud } from './ui/hud';
import { OrderCards } from './ui/orders-cards';
import { Minimap } from './ui/minimap';
import { endScreenHtml, showScreen, showShop, showTitle, showTutorial } from './ui/menus';
import { optionsFor } from './game/shop';
import { Cell } from './world/grid';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLDivElement;
const save = loadSave();
const autoQuality = save.settings.quality === 'auto';
const quality: Quality = autoQuality
  ? guessQuality({ coarse: matchMedia('(pointer: coarse)').matches, cores: navigator.hardwareConcurrency || 4, memory: (navigator as { deviceMemory?: number }).deviceMemory ?? 4, width: innerWidth })
  : save.settings.quality === 'auto' ? 'high' : save.settings.quality;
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
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer);
  scene.environmentIntensity = 0.35;
  scene.fog = new THREE.Fog('#e8a77a', 30, 105);
  const sky = new Sky();
  scene.add(sky.mesh);
  const lights = new Lights(scene, q);
  sky.set('#5a78b8', '#ffb36b', lights.sunDir);

  // Rocketbox : Koffi et le policier en pleine définition, les autres en LOD (passants proches) et « far » (figées lointaines).
  const CAST: [string, Sex][] = [
    ['f1', 'f'], ['f2', 'f'], ['f3', 'f'], ['f4', 'f'], ['f5', 'f'], ['f6', 'f'],
    ['m1', 'm'], ['m2', 'm'], ['m3', 'm'], ['m4', 'm'], ['m5', 'm'], ['m6', 'm'],
  ];
  const [koffiGltf, policeGltf, animsGltf, kitGltf, steel, steelNormal, itemAtlas, plaster, propsGltf, benin, ...castGltf] = await Promise.all([
    loadModel('koffi'),
    loadModel('police'),
    loadModel('anims'),
    loadGltf('kit'),
    loadTexture('steel-color', quality),
    loadTexture('steel-normal', quality, false),
    makeItemAtlas(),
    loadTexture('plaster-color', quality),
    loadGltf('props'),
    loadBenin(quality),
    ...CAST.map(([id]) => loadModel(`${id}_lod`)),
    ...CAST.map(([id]) => loadModel(`${id}_far`)),
  ]);
  const peopleBases: CharacterBase[] = CAST.map(([id, sex], i) => prepareBase(castGltf[i], id, sex));
  const farBases: CharacterBase[] = CAST.map(([id, sex], i) => prepareBase(castGltf[CAST.length + i], `${id}_far`, sex));
  const femaleBases = peopleBases.filter((b) => b.sex === 'f');
  const policeBase = prepareBase(policeGltf, 'police', 'm');
  const kit = kenneyPieces(kitGltf);
  const bank = new AnimationBank(animsGltf);
  const koffi = createKoffi(prepareBase(koffiGltf, 'koffi', 'm'), bank);
  koffi.setCosmetics(save.owned);
  scene.add(koffi.object);
  // Chambre de Koffi : sous le sol, visible seulement pendant l'intro.
  const mintKit = buildMintKit(propsGltf);
  const bedroom = buildBedroom(propsGltf, plaster);
  bedroom.group.position.set(0, -60, 0);
  scene.add(bedroom.group);
  /** Intro : assis au lit -> le téléphone sonne -> se lève -> va à la porte -> fondu -> devant chez lui. */
  let intro: 'room' | 'standup' | 'walk' | null = null;
  let introT = 0;
  const fade = document.createElement('div');
  fade.className = 'fade';
  ui.appendChild(fade);
  const introPos = new THREE.Vector3();
  const markers = new Markers(itemAtlas.texture, itemAtlas.slot);
  // Échange à l'achat : billet vers la vendeuse, article vers la main de Koffi.
  const exchange = new Exchange(itemAtlas);
  scene.add(exchange.group);
  const handPos = new THREE.Vector3();
  let kioskCool = 0;
  // Averses de la soirée (weather.ts), pluie autour de la caméra (rain.ts).
  const rain = new Rain(q.level === 'low' ? 900 : 2200);
  scene.add(rain.mesh);
  let showers: Shower[] = [];
  /** Le sol sèche plus lentement que la pluie ne s'arrête. */
  let wet = 0;
  const koffiHand = (): THREE.Vector3 => {
    if (koffi.hand) return koffi.hand.getWorldPosition(handPos);
    return handPos.set(player.x, 1.1, player.z);
  };
  const pathLine = new PathLine();
  const confetti = new Confetti();
  scene.add(markers.group, pathLine.mesh, confetti.mesh);
  const dust = new Dust(q.rich ? 600 : 220);
  scene.add(dust.points);

  const tpc = new ThirdPersonCamera(innerWidth / innerHeight, 0);
  const post = new Post(renderer, scene, tpc.camera, ui, q.post);
  /** Niveau de qualité courant (peut baisser en cours de partie en mode auto). */
  let level: Quality = q.level;
  const autoMeter = new FpsMeter(32, 4);
  const input = new Input(canvas, ui);
  const hud = new Hud(ui);
  const cards = new OrderCards(hud.root);
  const minimap = new Minimap(hud.root);
  const zemAlert = new ZemAlert(hud.root);
  const phone = new Phone(hud.root);
  const dialog = new Dialog(hud.root);
  /** Temps pendant lequel le chemin reste affiché après l'avoir demandé à un policier. */
  let wayShown = 0;
  const talk = new Conversations(dialog, {
    game: () => game,
    market: () => market,
    walkers: () => crowd.walkers,
    traffic: () => obstacles.traffic,
    owned: () => save.owned,
    toast: (t, k) => hud.toast(t, k),
    voice: (k) => audio.line(k),
    showWay: () => {
      wayShown = 12;
      guideTimer = 0;
    },
  });
  const debug = new DebugPanel(ui);
  const fps = new FpsMeter();

  let market: Market;
  let view: MarketView | null = null;
  let exits: ExitsView | null = null;
  let people: PeopleView | null = null;
  let hazards: HazardsView | null = null;
  let decor: DecorView | null = null;
  let city: CityView | null = null;
  let traffic: TrafficView | null = null;
  let doors: DoorsView | null = null;
  // Personnages Benin3D (clientes, bassines) : chargés une fois, après le premier départ, hors qualité basse.
  let tripo: TripoCast | null = null;
  let tripoLoading = false;
  const applyTripo = (): void => {
    if (tripo) {
      doors?.useTripo(tripo);
      hazards?.setBasins(tripo.basins);
      return;
    }
    if (tripoLoading || q.level === 'low') return;
    tripoLoading = true;
    void loadTripoCast().then((c) => {
      tripo = c;
      applyTripo();
    });
  };
  let obstacles: Obstacles;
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
  /** Itinéraire courant (pour la mini-carte) et sa longueur en mètres. */
  let routePts: { x: number; z: number }[] = [];
  let routeLen = 0;
  /** Véhicule choisi au départ (Koffi y revient quand il rend la moto louée). */
  let baseVehicle: 'pied' | 'velo' | 'moto' = 'pied';
  /** Cases où Koffi peut aller : à vélo ou à moto, les ruelles d'une case sont fermées. */
  let moveCells: Uint8Array;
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
    if (hazards) {
      scene.remove(hazards.group);
      hazards.dispose();
    }
    if (decor) {
      scene.remove(decor.group);
      decor.dispose();
    }
    if (city) {
      scene.remove(city.group);
      city.dispose();
    }
    if (traffic) {
      scene.remove(traffic.group);
      traffic.dispose();
    }
    if (doors) {
      scene.remove(doors.group);
      doors.dispose();
    }
    phone.hide();
    dialog.hide();
    market = generateMarket(seed);
    view = buildMarket(market, kit, { steel, steelNormal }, q, mintKit, benin);
    scene.add(view.group);
    city = buildCity(market, kit, benin, q);
    scene.add(city.group);
    exits = await buildExits(market);
    scene.add(exits.group);
    doors = buildDoors(market, femaleBases, bank);
    scene.add(doors.group);
    decor = await buildDecor(market);
    scene.add(decor.group);
    minimap.setMarket(market);
    cards.clear();
    const opts = optionsFor(save);
    game = new Game(market, opts);
    showers = makeShowers(market.seed ^ Date.now(), GAME_LENGTH);
    const vehicle = opts.noRuelles ? save.vehicle : 'pied';
    baseVehicle = vehicle;
    koffi.setVehicle(vehicle);
    routePts = [];
    routeLen = 0;
    moveCells = market.cells;
    if (opts.noRuelles) {
      moveCells = market.cells.slice();
      for (let i = 0; i < moveCells.length; i++) if (market.lane[i] === 1 && moveCells[i] === Cell.Alley) moveCells[i] = Cell.Wall;
    }
    lights.headlamp = save.owned.includes('lampe');
    bindGameEvents();
    // Koffi part de chez lui, sur le trottoir devant sa porte, dos à la maison.
    const home = market.doors[market.home];
    const hp = doorPoint(market, market.home);
    const [hx, hy] = DIRS[home.face];
    player = createPlayer(hp.x + hx * 0.8, hp.z + hy * 0.8, Math.atan2(hx, hy));
    intro = 'room';
    introT = 0;
    bedroom.group.visible = true;
    koffi.setOverride('SitYawn');
    game.delayCall(4);
    prev.set(player.x, player.z);
    crowd = new Crowd(market.cells, market.lane, mulberry32(seed ^ 0xc0), q.rich ? 8 : 3, peopleBases.length, 1, player.x, player.z);
    people = buildPeople(market, peopleBases, farBases, peopleBases, bank, crowd, new Set(market.pushy));
    scene.add(people.group);
    obstacles = new Obstacles(market, vehicle === 'moto', q.rich ? 14 : 7);
    hazards = buildHazards(obstacles, peopleBases, bank, seed);
    scene.add(hazards.group);
    applyTripo();
    traffic = buildTraffic(obstacles.traffic, policeBase, bank, q.rich ? 3 : 1);
    scene.add(traffic.group);
    bindObstacleEvents();
    hud.showHold(false);
    tpc.yaw = player.heading;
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
      hud.toast(`Commande de ${o.client} acceptée`, 'small');
      guideTimer = 0;
    });
    game.events.on('ready', () => {
      audio.play('combo', 0, 0.7);
      hud.toast('Tout est acheté ! Sors du marché pour livrer');
      guideTimer = 0;
    });
    game.events.on('notReady', (items) => {
      hud.toast(`Il manque encore : ${items.map((i) => ITEM_BY_ID[i].name).join(', ')}`, 'bad');
    });
    game.events.on('tour', (list) => {
      audio.play('deliver', 0, 0.6);
      hud.toast(`Tournée : ${list.length} livraison${list.length > 1 ? 's' : ''} !`);
      guideTimer = 0;
    });
    game.events.on('leg', (o) => {
      hud.toast(`Direction : ${o.address}`, 'small', 500);
      guideTimer = 0;
    });
    game.events.on('tourDone', ({ delivered, failed }) => {
      hud.toast(failed ? `Tournée finie : ${delivered} livrée${delivered > 1 ? 's' : ''}, ${failed} ratée${failed > 1 ? 's' : ''}` : 'Tournée réussie ! Retourne au marché', failed ? 'bad' : undefined);
      guideTimer = 0;
    });
    game.events.on('phone', (o) => {
      vibrate([80, 80, 80, 80]);
      audio.play('phone');
      const hint = computeTip({ items: o.items.length, timeLeft: o.limit * 0.6, timeLimit: o.limit, combo: 1 }).tip;
      phone.show(o, Math.round((hint * 1.3) / 50) * 50);
    });
    game.events.on('phoneEnd', ({ order, accepted }) => {
      phone.hide();
      // Intro : la première commande acceptée, Koffi se lève et part.
      if (intro === 'room' && accepted) {
        intro = 'standup';
        introT = 0;
        koffi.setOverride('Standup', false);
      }
      if (!accepted) hud.toast(`${order.client} appellera quelqu'un d'autre`, 'small');
    });
    game.events.on('broke', ({ item, price }) => {
      audio.play('fail', 0, 0.4);
      hud.toast(`Pas assez d'argent : ${ITEM_BY_ID[item].name} coûte ${price.toLocaleString('fr-FR')} F`, 'bad');
    });
    game.events.on('pickup', ({ item, price, stall }) => {
      vibrate(30);
      if (stall >= 0) {
        // La vendeuse est derrière sa table (people.ts) : sa main au-dessus du plateau.
        const s = market.stalls[stall];
        const [dx, dy] = DIRS[Math.max(0, s.face)];
        const v = new THREE.Vector3(cellCenter(s.x) - dx * 0.2, 1.2, cellCenter(s.y) - dy * 0.2);
        exchange.buy(item, koffiHand, () => v);
      }
      audio.play('pickup');
      hud.toast(`${ITEM_BY_ID[item].name} : -${price.toLocaleString('fr-FR')} F`, 'small');
      koffi.setBagFill(game.bagCount(), game.opts.capacity);
      koffi.react('pick');
      guideTimer = 0;
    });
    game.events.on('full', () => hud.toast('Sac plein !', 'bad'));
    game.events.on('treat', (t) => {
      audio.play('pickup');
      if (t.id === 'kluikui') sprintCool = 0;
      if (t.id === 'bissap') hud.toast('Bissap : plus rapide !', 'small');
      if (t.kind === 'cosmetic' && !save.owned.includes(t.id)) {
        save.owned.push(t.id);
        writeSave(save);
        koffi.setCosmetics(save.owned);
        hud.toast(`${t.name} : à toi !`, 'small');
      }
    });
    game.events.on('handStart', (o) => {
      audio.play('pickup', 0, 0.8);
      koffi.react('pick');
      hud.toast(`${o.client} : « Merci Koffi ! »`, 'small');
    });
    game.events.on('ride', (on) => {
      koffi.setVehicle(on ? 'moto' : baseVehicle);
      audio.play(on ? 'combo' : 'pickup', 0, 0.6);
      hud.toast(on ? `Moto louée (${MOTO_PRICE} F) : fonce chez la cliente !` : 'Tournée finie : tu rends la moto', 'small');
    });
    game.events.on('bike', (on) => {
      koffi.setVehicle(on ? 'velo' : baseVehicle);
      audio.play('pickup', 0, 0.6);
      hud.toast(on ? 'Koffi prend son vélo pour la tournée' : 'Tournée finie : Koffi range son vélo', 'small');
    });
    game.events.on('deliver', ({ order, tip, fast, combo, refund }) => {
      vibrate([40, 40, 90]);
      audio.play('deliver');
      if (combo > 1) audio.play('combo', 0, 0.8);
      confetti.burst(pos.x, 1.6, pos.z);
      shake = 0.35;
      hud.toast(`+${tip.toLocaleString('fr-FR')} F de pourboire`);
      hud.toast(`${order.client} rembourse ${refund.toLocaleString('fr-FR')} F`, 'small', 400);
      if (fast) hud.toast('Rapide !', 'small', 350);
      if (combo > 1) hud.toast(`Combo x${combo}`, 'small', 700);
      koffi.setBagFill(game.bagCount(), game.opts.capacity);
      guideTimer = 0;
    });
    game.events.on('fail', (o) => {
      vibrate(220);
      audio.play('fail');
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
        showScreen(ui, endScreenHtml(r, save.best, record), { '.again': () => void play(), '.shop': () => showShop(ui, save, persist, title) });
      }, 600);
    });
  };

  const bindObstacleEvents = (): void => {
    obstacles.events.on('zemWarn', (z) => {
      const p = ZemSystem.pos(z);
      const [pan, vol] = spatial(p.x, p.z);
      // Le klaxon vient du bout de l'artère où le zem va apparaître.
      audio.play('horn', pan, Math.max(0.35, vol));
    });
    obstacles.events.on('zemHit', () => {
      audio.play('crash');
      koffi.react('down');
      const lost = game.dropRandomItem();
      game.resetCombo();
      koffi.setBagFill(game.bagCount(), game.opts.capacity);
      vibrate([120, 60, 200]);
      shake = 0.6;
      hud.toast('Aïe, un zem !', 'bad');
      if (lost) hud.toast(`${ITEM_BY_ID[lost].name} perdu`, 'small', 500);
      guideTimer = 0;
    });
    obstacles.events.on('bump', () => {
      koffi.react('bump');
      audio.play('bump');
      vibrate(80);
      shake = 0.2;
      hud.toast('Pardon, Maman !', 'small');
    });
    obstacles.events.on('honk', (c) => {
      const [pan, vol] = spatial(c.x, c.z);
      audio.play('horn', pan, vol * 0.8);
    });
    obstacles.events.on('carHit', () => {
      koffi.react('bump');
      audio.play('bump');
      audio.play('horn', 0, 0.9);
      vibrate(100);
      shake = 0.3;
      hud.toast('Attention aux voitures !', 'bad');
    });
    obstacles.events.on('basin', () => {
      game.resetCombo();
      audio.play('basin');
      vibrate([80, 40, 80]);
      hud.toast('La bassine est tombée ! Combo perdu', 'bad');
    });
    obstacles.events.on('splash', () => {
      vibrate(20);
      audio.play('splash', 0, 0.7);
    });
    obstacles.events.on('hold', (h) => {
      vibrate(40);
      hud.showHold(true, h.offer ? { item: h.offer, price: OFFER_PRICE } : null);
    });
    obstacles.events.on('dense', (zones) => {
      people!.setDense(zones);
      hud.toast(game.t >= 180 ? 'Rush de 21h !' : '20h : la foule arrive', 'small');
    });
  };

  /** Panoramique et volume d'une source (m) selon la caméra. */
  const spatial = (x: number, z: number): [number, number] => {
    const cam = tpc.camera.position;
    const dx = x - cam.x;
    const dz = z - cam.z;
    const d = Math.hypot(dx, dz) || 1;
    // Droite de la caméra = (-cos yaw, sin yaw).
    const rx = -Math.cos(tpc.yaw);
    const rz = Math.sin(tpc.yaw);
    return [(dx * rx + dz * rz) / d, Math.max(0, 1 - d / 60)];
  };

  const noThanks = (): void => {
    if (!obstacles.vendeuses.hold) return;
    obstacles.vendeuses.dismiss();
    hud.showHold(false);
    hud.toast('Non merci !', 'small');
    audio.line('nonmerci');
  };
  hud.noThanksBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    noThanks();
  });
  hud.takeBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const h = obstacles.vendeuses.hold;
    if (!h?.offer) return;
    const why = game.whyCantBuy(h.offer, ITEM_BY_ID[h.offer].price);
    if (why) {
      hud.toast(why, 'bad');
      return;
    }
    if (game.buyOffer(h.offer, OFFER_PRICE)) {
      obstacles.vendeuses.dismiss();
      hud.showHold(false);
    }
  });

  /** Change le niveau en direct : densité de pixels, ombres, post-traitement (le reste au prochain lancement). */
  const setLevel = (l: Quality): void => {
    level = l;
    const st = settingsFor(l);
    applyQuality(renderer, st);
    lights.sun.castShadow = st.shadows;
    post.setEnabled(st.post);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.needsUpdate = true;
    });
    resize();
  };

  /** Sous 40 images/s pendant 5 s : on propose le mode léger (appliqué tout de suite, en partie). */
  const offerLight = (): void => {
    paused = true;
    showScreen(
      ui,
      `<h1>Ça rame un peu…</h1><p>Le mode léger réduit les ombres et la définition pour un jeu plus fluide.</p>
       <div class="row"><button class="btn light">Mode léger</button><button class="btn alt keep">Continuer</button></div>`,
      {
        '.light': () => {
          save.settings.quality = 'low';
          writeSave(save);
          setLevel('low');
          hud.toast('Mode léger activé', 'small');
          paused = false;
        },
        '.keep': () => (paused = false),
      },
    );
  };

  const persist = (): void => {
    writeSave(save);
    audio.setSound(save.settings.sound);
    audio.setMusic(save.settings.music);
  };
  /** Écran titre ; le guide de prise en main passe avant la toute première partie. */
  function title(): void {
    showTitle(ui, save, {
      changed: persist,
      play: () => {
        audio.unlock();
        if (save.tutorialDone) return void play();
        showTutorial(ui, () => {
          save.tutorialDone = true;
          persist();
          void play();
        });
      },
    });
  }

  const play = async (): Promise<void> => {
    audio.unlock();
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
       <div class="row"><button class="btn resume">Reprendre</button><button class="btn alt restart">Recommencer</button><button class="btn alt home">Menu</button></div>`,
      {
        '.resume': () => (paused = false),
        '.restart': () => void play(),
        '.home': () => {
          running = false;
          paused = false;
          title();
        },
      },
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

  const rentMoto = (): void => {
    if (game.phase !== 'deliver' || game.riding) return;
    if (game.cash < MOTO_PRICE) {
      hud.toast(`Il faut ${MOTO_PRICE} F pour louer la moto`, 'bad');
      return;
    }
    game.rentMoto();
  };
  const takeBike = (): void => {
    if (game.phase !== 'deliver') {
      hud.toast('Le vélo, c’est pour les livraisons', 'small');
      return;
    }
    if (baseVehicle === 'pied') game.takeBike();
  };
  hud.bikeBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (running && !paused) takeBike();
  });
  hud.giveBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (running && !paused) game.handOver();
  });
  hud.motoBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (running && !paused) rentMoto();
  });

  hud.talkBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (running && !paused) talk.open(player.x, player.z);
  });

  phone.onAnswer = (yes) => {
    if (!running) return;
    if (yes) game.acceptOffer();
    else game.refuseOffer();
  };

  input.onAction = (a) => {
    if (a === 'debug') debug.toggle();
    if (a === 'reseed' && running) void newGame(randomSeed());
    if (a === 'pause') pause();
    if (a === 'sprint') sprint();
    if (a === 'noThanks') {
      if (game.atDoor) game.handOver();
      else noThanks();
    }
    if (a === 'moto' && running && !paused) rentMoto();
    if (a === 'bike' && running && !paused) takeBike();
    if (a === 'talk' && running && !paused) talk.open(player.x, player.z);
    if (a.startsWith('choice')) dialog.pick(Number(a.slice(6)) - 1);
    if (a === 'accept' && running) game.acceptOffer();
    if (a === 'refuse' && running) game.refuseOffer();
  };

  const resize = (): void => {
    renderer.setSize(innerWidth, innerHeight, false);
    post.setSize(innerWidth, innerHeight);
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
  audio.setSound(save.settings.sound);
  audio.setMusic(save.settings.music);
  title();
  // Accès de débogage en développement seulement (tests dans un navigateur automatisé).
  if (import.meta.env.DEV)
    Object.assign(window, {
      __dd: {
        game: () => game,
        scene: () => scene,
        city: () => city,
        /** Oriente la caméra (captures de test). */
        yaw: (y: number) => {
          tpc.yaw = y;
        },
        /** Force une averse (0 = sec). */
        rain: (v: number) => {
          showers = v > 0 ? [{ start: 0, end: 1e9, peak: v }] : [];
        },
        /** Joue l'échange billet / article avec un point à 1,6 m devant Koffi. */
        exchange: (item: string) => {
          const v = new THREE.Vector3(player.x + Math.sin(player.heading) * 1.6, 1.2, player.z + Math.cos(player.heading) * 1.6);
          exchange.buy(item, koffiHand, () => v);
        },
        player: () => player,
        market: () => market,
        obstacles: () => obstacles,
        doorPoint,
        /** Saute l'intro (tests sans GPU, trop lents pour la jouer). */
        skipIntro: () => {
          intro = 'walk';
          introT = 99;
        },
        /** Avance l'horloge du jeu (secondes réelles de partie). */
        setTime: (t: number) => {
          game.t = t;
        },
      },
    });


  // Bulle de la vendeuse insistante la plus proche (ou de celle qui retient Koffi).
  const bubblePos = new THREE.Vector3();
  const updateBubble = (): void => {
    if (!running || paused) return hud.setBubble(0, 0, null);
    const hold = obstacles.vendeuses.hold;
    let best: { stall: number; d: number } | null = null;
    for (const v of obstacles.vendeuses.list) {
      const d = Math.hypot(v.x - player.x, v.z - player.z);
      if (d < 7 && (!best || d < best.d) && (v.cooldown <= 0 || hold?.vendeuse === v)) best = { stall: v.stall, d };
    }
    if (hold) best = { stall: hold.vendeuse.stall, d: 0 };
    if (!best) return hud.setBubble(0, 0, null);
    const s = market.stalls[best.stall];
    const [dx, dy] = DIRS[s.face];
    bubblePos.set(cellCenter(s.x) - dx * 0.45, 2.05, cellCenter(s.y) - dy * 0.45).project(tpc.camera);
    if (bubblePos.z > 1) return hud.setBubble(0, 0, null);
    const x = (bubblePos.x * 0.5 + 0.5) * innerWidth;
    const y = (-bubblePos.y * 0.5 + 0.5) * innerHeight;
    const html = hold?.offer
      ? `${iconSvg(hold.offer, 22)}<span>${ITEM_BY_ID[hold.offer].name} ? Prix d'ami : ${OFFER_PRICE} F !</span>`
      : "<span>Viens voir, prix d'ami !</span>";
    hud.setBubble(x, y, html, !!hold?.offer);
  };

  let vendorTimer = 0;
  let vendorDist = 99;
  let vendorPan = 0;
  const nearestVendor = (): number => {
    vendorTimer -= 1 / 60;
    if (vendorTimer > 0) return vendorDist;
    vendorTimer = 0.5;
    vendorDist = 99;
    for (const s of market.stalls) {
      if (s.face < 0) continue;
      const dx = cellCenter(s.x) - player.x;
      const dz = cellCenter(s.y) - player.z;
      const d = Math.hypot(dx, dz);
      if (d < vendorDist) {
        vendorDist = d;
        // Côté du cri : projection sur la droite de la caméra (yaw : caméra derrière Koffi).
        vendorPan = d > 0.1 ? (dx * -Math.cos(tpc.yaw) + dz * Math.sin(tpc.yaw)) / d : 0;
      }
    }
    return vendorDist;
  };

  let guideTargetCache: ReturnType<Game['guideTarget']> = null;
  /** Bandeau d'objectif : ce que Koffi doit faire maintenant. */
  const objective = (): string => {
    if (!running) return '';
    if (game.phase === 'deliver') {
      const o = game.orders[0];
      if (!o) return '';
      const left = Math.max(0, Math.ceil(o.left));
      if (game.handing > 0) return `${iconSvg('gift', 20)}<span><b>${o.client}</b> reçoit sa commande…</span>`;
      if (game.atDoor) return `${iconSvg('gift', 20)}<span>Tu es chez <b>${o.client}</b> : appuie sur <b>Remettre (E)</b></span>`;
      return `${iconSvg('house', 20)}<span>Livraison : <b>${o.client}</b>, ${o.address}${routeLen ? ` · ${Math.round(routeLen / 10) * 10} m` : ''}</span><span class="obj-time ${left < 10 ? 'hurry' : ''}">${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</span>${game.orders.length > 1 ? `<small>+${game.orders.length - 1} après</small>` : ''}`;
    }
    if (intro === 'room' && !game.offer) return `${iconSvg('house', 20)}<span>18 h, Koffi se réveille de sa sieste… le téléphone va sonner</span>`;
    if (intro && !game.offer) return `${iconSvg('house', 20)}<span>Koffi part au marché acheter la commande</span>`;
    if (game.offer) return `${iconSvg('phone', 20)}<span>Le téléphone sonne ! Accepte (Y) ou refuse (N)</span>`;
    if (!game.orders.length) return `${iconSvg('phone', 20)}<span>Attends l'appel d'une cliente…</span>`;
    if (game.allReady) return `${iconSvg('check', 20)}<span>Tout est prêt : <b>sors du marché</b> pour livrer ${game.orders.length} commande${game.orders.length > 1 ? 's' : ''}</span>`;
    if (!inMarket(toCell(player.x), toCell(player.z)))
      return `${iconSvg('shop', 20)}<span>Va au <b>marché</b> : suis le chemin sur la carte</span>`;
    const need = [...game.neededItems()];
    return `${iconSvg('shop', 20)}<span>Achète :</span>${need.map((i) => iconSvg(i, 22)).join('')}<small>pas de chrono au marché</small>`;
  };

  const updateGuide = (): void => {
    const target = game.guideTarget(player.x, player.z);
    guideTargetCache = target;
    routePts = [];
    routeLen = 0;
    if (target) {
      const from = idx(Math.max(0, Math.min(GRID - 1, toCell(player.x))), Math.max(0, Math.min(GRID - 1, toCell(player.z))));
      const path = findPath(market.cells, market.lane, from, target.cell, { noRuelles: game.opts.noRuelles || game.riding || game.biking });
      if (path) {
        routePts = [{ x: player.x, z: player.z }, ...path.cells.slice(1).map((c) => ({ x: cellCenter(c % GRID), z: cellCenter(Math.floor(c / GRID)) }))];
        routeLen = path.length;
      }
    }
    // Le chemin au sol peut être coupé dans les réglages ; la mini-carte garde toujours l'itinéraire.
    if (!routePts.length || (!save.settings.guide && wayShown <= 0)) pathLine.hide();
    else pathLine.set(routePts, target!.kind === 'stall' ? '#ffb347' : '#7bff9a');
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
      // En moto louée, la vitesse remplace celle du véhicule de départ.
      const mul = (sprintLeft > 0 ? 1.5 : 1) * (game.riding ? MOTO_SPEED : game.biking ? Math.max(BIKE_SPEED, game.opts.speed / 5) : game.opts.speed / 5) * game.speedBoost;
      if (wayShown > 0) wayShown -= dt;
      const fx = obstacles.update(dt, game.t, player, game.neededItems());
      // Pendant la remise du sac, Koffi s'arrête face à la cliente.
      const handing = game.handing > 0 || intro !== null;
      if (fx.frozen || handing) player.vx = player.vz = 0;
      stepPlayer(player, fx.frozen || handing ? { x: 0, y: 0 } : st.move, tpc.yaw, dt, moveCells, mul * fx.speed, fx.grip);
      if (game.handing > 0 && game.orders[0]) {
        const d = doorPoint(market, game.orders[0].door);
        player.heading = Math.atan2(d.x - player.x, d.z - player.z);
      }
      crowd.update(dt, player.x, player.z);
      if (crowd.pushOut(player)) resolveCircle(player, moveCells);
      // Pas d'achat automatique pendant une discussion (on marchande d'abord).
      game.update(dt, player.x, player.z, fx.down || dialog.visible);
      talk.update(dt, player.x, player.z);
      if (!obstacles.vendeuses.hold) hud.showHold(false);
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
      let introSpeed = 0;
      if (intro) {
        introT += dt;
        const b = bedroom;
        if (intro === 'standup' && introT > 2.2) {
          intro = 'walk';
          introT = 0;
          koffi.setOverride(null);
        }
        // Assis au bord du lit, puis marche jusqu'à la porte.
        const k = intro === 'walk' ? Math.min(1, introT / 2.4) : 0;
        introPos.lerpVectors(b.seat, b.door, k);
        koffi.object.position.copy(b.group.localToWorld(introPos));
        koffi.object.rotation.y = intro === 'walk' ? Math.atan2(b.door.x - b.seat.x, b.door.z - b.seat.z) : b.seatHeading;
        introSpeed = intro === 'walk' && k < 1 ? 1.3 : 0;
        b.update(performance.now() / 1000);
        if (intro === 'walk' && introT > 1.9) fade.classList.add('on');
        if (intro === 'walk' && introT > 2.6) {
          // Fondu au noir : Koffi est dehors, devant sa porte.
          intro = null;
          b.group.visible = false;
          koffi.object.position.copy(pos);
          koffi.object.rotation.y = player.heading;
          tpc.yaw = player.heading;
          tpc.snap();
          setTimeout(() => fade.classList.remove('on'), 150);
          hud.toast('En route pour le marché de Dantokpa !');
          guideTimer = 0;
        }
      }
      koffi.update(paused ? 0 : frameDt, live ? (intro ? introSpeed : speed) : 0, intro ? 0 : dh / Math.max(frameDt, 1e-3));
      tpc.update(frameDt, pos, player.heading, speed, input.takeCamDelta(), input.state.sinceCam, market.cells, input.state.move.x);
      if (intro) {
        // Caméra fixe dans la chambre.
        tpc.camera.position.copy(bedroom.group.localToWorld(introPos.copy(bedroom.cam)));
        tpc.camera.lookAt(bedroom.group.localToWorld(introPos.copy(bedroom.look)));
      }
      if (shake > 0) {
        shake = Math.max(0, shake - frameDt);
        tpc.camera.position.x += (Math.random() - 0.5) * shake * 0.5;
        tpc.camera.position.y += (Math.random() - 0.5) * shake * 0.5;
      }
      view!.update(frameDt, tpc.camera.position, pos);
      people!.update(dt, pos, tpc.camera.position);
      hazards!.update(dt, pos, lights.night);
      decor!.update(frameDt, lights.night, game.t >= 120);
      city!.update(frameDt, pos, lights.night);
      exchange.update(frameDt);
      // Le tenancier d'un kiosque de dépôt-retrait interpelle Koffi quand il passe.
      kioskCool -= frameDt;
      if (kioskCool <= 0 && city!.kiosks.some((k) => Math.hypot(k.x - player.x, k.z - player.z) < 4) && audio.line('momo')) kioskCool = 25;
      traffic!.update(frameDt, pos, lights.night);
      lights.rain = rainAt(showers, game.t);
      lights.setTime(evening(game.t), sky, renderer);
      rain.update(performance.now() / 1000, tpc.camera.position, lights.rain, lights.night);
      audio.setRain(lights.rain);
      wet += (lights.rain - wet) * Math.min(1, frameDt * 0.25);
      city!.setWet(wet);
      dust.update(performance.now() / 1000, pos, lights.sun.color, lights.night);
      updateBubble();
      hud.showTalk(live && !!talk.target && !dialog.visible && !obstacles.vendeuses.hold, talk.target ? { vendeuse: 'Vendeuse', policier: 'Policier', passant: 'Passant' }[talk.target.kind] : '');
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
      doors!.update(frameDt, game.orders, game.phase === 'deliver' ? (game.orders[0]?.id ?? null) : null, pos);
      doors!.handoff(game.handing > 0 && game.orders[0] ? 1 - game.handing / HAND_TIME : -1, pos, game.orders[0]?.id ?? -1);
      {
        const o = game.orders[0];
        const far = game.phase === 'deliver' && o ? Math.hypot(doorPoint(market, o.door).x - player.x, doorPoint(market, o.door).z - player.z) > 45 : false;
        const free = live && game.phase === 'deliver' && !game.riding && game.handing <= 0 && !game.atDoor;
        hud.showDelivery(live && game.atDoor, free && far && baseVehicle !== 'moto', free && !game.biking && baseVehicle === 'pied');
      }
      hud.setObjective(objective());
      if (game.offer) phone.update(game.offerLeft / PHONE_TIME);
      hud.setCash(game.cash);
      lights.follow(pos, player.heading);
      audio.tempo = isRush(game.t) ? 124 : 112;
      const dense = obstacles.dense.some((d) => Math.hypot(pos.x - d.x, pos.z - d.z) < d.r + 4) ? 1 : 0.2 + evening(game.t) * 0.4;
      audio.update(frameDt, live, dense);
      if (live) audio.vendorCall(frameDt, nearestVendor(), vendorPan);
      // Compteurs (appels de dessin, triangles) sur l'image entière, post-traitement compris.
      renderer.info.reset();
      post.render(lights.night);

      hud.update(game.score, formatClock(game.t), isRush(game.t), game.stars, game.combo, Math.max(0, sprintCool) / 5.5);
      cards.update(game.orders, game.trackedOrder()?.id ?? null, game.phase);
      const zems = obstacles.zems.zems.filter((z) => z.state !== 'idle').map((z) => ({ ...ZemSystem.pos(z), riding: z.state === 'ride' }));
      if (live && !intro) zemAlert.update(tpc.camera, zems, player);
      else zemAlert.hide();
      const movers: { x: number; z: number; kind: 'zem' | 'car' }[] = zems.map((z) => ({ x: z.x, z: z.z, kind: 'zem' as const }));
      for (const c of obstacles.traffic.cars) movers.push({ x: c.x, z: c.z, kind: 'car' });
      const tracked = game.trackedOrder();
      const gt = guideTargetCache;
      // En ville avec des achats à faire : itinéraire jusqu'au marché, entrée marquée (sinon on se perd).
      const toMarket = game.phase === 'collect' && gt?.kind === 'stall' && !inMarket(toCell(player.x), toCell(player.z));
      const entry = toMarket ? (routePts.find((p) => inMarket(toCell(p.x), toCell(p.z))) ?? null) : null;
      const ex =
        game.phase === 'deliver' && tracked
          ? doorPoint(market, tracked.door)
          : gt?.kind === 'exit'
            ? { x: cellCenter(gt.cell % GRID), z: cellCenter(Math.floor(gt.cell / GRID)) }
            : entry;
      minimap.draw(
        player.x,
        player.z,
        player.heading,
        tpc.yaw,
        mapTargets,
        ex,
        movers,
        game.phase === 'deliver' || guideTargetCache?.kind === 'exit' || toMarket ? routePts : [],
      );
      const slow = fps.tick(frameDt);
      if (live && autoQuality) {
        // Mode auto : sous 32 images/s pendant 4 s, on descend d'un cran sans rien demander.
        if (autoMeter.tick(frameDt) && level !== 'low') {
          const next = lower(level);
          setLevel(next);
          hud.toast(next === 'low' ? 'Qualité basse (fluidité)' : 'Qualité moyenne (fluidité)', 'small');
          autoMeter.reset();
        }
      } else if (slow && live && level !== 'low') offerLight();
      debug.update(frameDt, renderer.info, {
        fps: fps.fps,
        poids: `${(loadedBytes() / 1024 / 1024).toFixed(2)} Mo`,
        graine: market.seed,
        qualité: level + (autoQuality ? ' (auto)' : ''),
      });
    },
  );
}

boot().catch((err) => {
  console.error(err);
  loading.innerHTML = `Oups, le marché n'a pas pu charger.<small>${String(err)}</small>`;
});
