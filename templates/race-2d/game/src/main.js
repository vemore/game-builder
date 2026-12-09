// Entry point. Boot sequence required by the studio contract:
//   load config -> load asset slots -> build the game -> ready()
// Phaser is a global (<script src="/vendor/phaser.js">).
import {
  loadConfig,
  loadAssetSlots,
  ready,
  onConfigUpdate,
  onRestart,
  reportError,
  setTestState,
} from '/vendor/gb-bridge.js';
import { ctx, GAME_WIDTH, GAME_HEIGHT } from './context.js';
import { createInput } from './input.js';
import { readSlotAnimations, resolveArtUrls, resolveHurtUrls } from './assets.js';
import { readHero } from '/vendor/gb-hero.js';
import { GameScene } from './GameScene.js';
import { HudScene } from './hud.js';
import { t } from './strings.js';

// Changing one of these needs a new track: the scene restarts (debounced, so dragging a slider is
// fine). Every other parameter (speeds, gravity, jump) is read every frame or redrawn live.
const STRUCTURAL_KEYS = new Set([
  'trackLength',
  'hilliness',
  'rampCount',
  'rampHeight',
  'obstacleCount',
  'boostCount',
  'trackSeed',
  'collectCoins',
  'coinCount',
  'enemies',
  'enemyCount',
  'showScore',
  'useLives',
  'livesCount',
  'useTimer',
  'timeLimit',
  'useLibraryArt',
]);
// These only need the textures redrawn.
const LOOK_KEYS = new Set(['visualStyle', 'heroColor', 'skyColor', 'groundColor', 'sound']);

// Optional art slots filled in assets.json by the studio (see assets.js).
const ART_SLOTS = ['enemy', 'coin', 'decor', 'decor2', 'decor3'];

async function boot() {
  const loading = document.getElementById('loading');
  loading.textContent = t('loading');

  const { values } = await loadConfig();
  const { slots } = await loadAssetSlots();
  ctx.settings = { ...values };
  ctx.artUrls = resolveArtUrls(ART_SLOTS, slots);
  ctx.artAnims = readSlotAnimations(ART_SLOTS, slots);
  ctx.artHurt = resolveHurtUrls(ART_SLOTS, slots);
  ctx.hero = readHero(slots);
  ctx.input = createInput({ touchMode: 'dpad', touchButtons: [{ id: 'a', label: '⤒' }] });

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: ctx.settings.skyColor,
    pixelArt: ctx.settings.visualStyle === 'pixel-art',
    autoFocus: false, // Phaser's own window.focus() runs without a user gesture and is refused in an iframe
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [GameScene, HudScene], // the HUD scene is started by GameScene
  });

  // Phaser cancels mousedown, so a click would not focus the studio iframe and the keys would never
  // arrive. Focus on the gesture itself. Not on pointerdown: for a finger it is no user activation.
  for (const type of ['mousedown', 'touchend'])
    window.addEventListener(type, () => window.focus(), { capture: true, passive: true });

  // The bars around the canvas (letterbox) take the colour of the sky, from the start.
  game.canvas.parentElement.style.background = ctx.settings.skyColor;

  let restartTimer = null;
  const scheduleRestart = () => {
    clearTimeout(restartTimer);
    restartTimer = setTimeout(() => ctx.scene?.restart(), 200);
  };

  onConfigUpdate((changed) => {
    let structural = false;
    let look = false;
    for (const [key, value] of Object.entries(changed)) {
      if (!(key in ctx.settings) || ctx.settings[key] === value) continue;
      ctx.settings[key] = value;
      if (STRUCTURAL_KEYS.has(key)) structural = true;
      else if (LOOK_KEYS.has(key)) look = true;
    }
    game.canvas.parentElement.style.background = ctx.settings.skyColor;
    if (structural) scheduleRestart();
    else if (look) ctx.scene?.applyLive();
  });
  onRestart(() => ctx.scene?.restart());

  // What the test hook (?gbtest=1) reports about the running race.
  setTestState(() => {
    const scene = ctx.scene;
    if (!scene?.player) return { scene: false };
    const car = scene.player.car;
    return {
      status: scene.status,
      countdown: Math.max(0, Math.round(scene.countdown * 10) / 10),
      player: {
        x: Math.round(car.x),
        y: Math.round(car.y),
        vx: Math.round(car.vx),
        vy: Math.round(car.vy),
        onGround: car.onGround,
      },
      track: {
        length: scene.track.length,
        startX: scene.track.startX,
        finishX: Math.round(scene.track.finishX),
        ramps: scene.track.ramps.length,
        obstacles: scene.track.obstacles.length,
        boosts: scene.track.boosts.length,
      },
      raceTime: Math.round(scene.raceTime * 10) / 10,
      place: scene.place,
      rivals: scene.rivals.map((r) => Math.round(r.car.x)),
      hero: { inKart: scene.heroArt ?? false },
      score: scene.score,
      lives: scene.lives,
      coinsTaken: scene.coinsTaken,
      totalCoins: scene.totalCoins,
      animatedSlots: Object.keys(ctx.artAnims).filter((k) => ctx.artAnims[k].frames.length >= 2),
    };
  }, game);

  game.events.once('ready', () => {
    loading.remove();
    ready();
  });
}

boot().catch((err) => reportError(String(err?.message ?? err), err?.stack));
