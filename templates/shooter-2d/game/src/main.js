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

// Changing one of these needs a new map: the scene restarts (debounced, so dragging a slider is fine).
// Every other parameter is read every frame or redrawn live.
const STRUCTURAL_KEYS = new Set([
  'mapLayout',
  'worldSize',
  'obstacleCount',
  'pondCount',
  'levelSeed',
  'collectCoins',
  'gemCount',
  'waveCount',
  'enemies',
  'reachTheEnd',
  'showScore',
  'useLives',
  'livesCount',
  'useTimer',
  'timeLimit',
  'useLibraryArt',
]);
// These only need the textures redrawn.
const LOOK_KEYS = new Set(['visualStyle', 'heroColor', 'grassColor', 'waterColor', 'sound']);

// Optional art slots filled in assets.json by the studio (see assets.js).
const ART_SLOTS = ['enemy', 'gem', 'decor', 'decor2', 'decor3', 'ground'];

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
  ctx.input = createInput({ touchMode: 'stick', touchButtons: [{ id: 'a', label: '✦' }] });

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: ctx.settings.grassColor,
    pixelArt: ctx.settings.visualStyle === 'pixel-art',
    autoFocus: false, // Phaser's own window.focus() runs without a user gesture and is refused in an iframe
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: 'arcade', arcade: { gravity: { y: 0 }, debug: false } },
    scene: [GameScene, HudScene], // the HUD scene is started by GameScene
  });

  // Phaser cancels mousedown, so a click would not focus the studio iframe and the keys would never
  // arrive. Focus on the gesture itself. Not on pointerdown: for a finger it is no user activation.
  for (const type of ['mousedown', 'touchend'])
    window.addEventListener(type, () => window.focus(), { capture: true, passive: true });

  // The bars around the canvas (letterbox) take the colour of the ground, from the start.
  game.canvas.parentElement.style.background = ctx.settings.grassColor;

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
    if (structural) scheduleRestart();
    else if (look) ctx.scene?.applyLive();
  });
  onRestart(() => ctx.scene?.restart());

  // GB-081: what the test hook (?gbtest=1) reports about the running map.
  setTestState(() => {
    const scene = ctx.scene;
    if (!scene?.player) return { scene: false };
    return {
      status: scene.status,
      player: {
        x: Math.round(scene.player.x),
        y: Math.round(scene.player.y),
        vx: Math.round(scene.player.body?.velocity.x ?? 0),
        vy: Math.round(scene.player.body?.velocity.y ?? 0),
      },
      hero: {
        facing: ctx.hero?.facing ?? null,
        texture: scene.player.texture?.key ?? null,
        rotation: Math.round(scene.player.rotation * 1000) / 1000,
      },
      score: scene.score,
      lives: scene.lives,
      gemsTaken: scene.gemsTaken,
      totalGems: scene.totalGems,
      wave: scene.wave,
      totalWaves: scene.totalWaves,
      wavesDone: scene.wavesDone,
      enemiesAlive: scene.enemiesAlive(),
      monsters: scene.enemies
        .getChildren()
        .filter((e) => e.enemy?.alive)
        .slice(0, 12)
        .map((e) => ({ x: Math.round(e.x), y: Math.round(e.y) })),
      kills: scene.kills,
      shots: scene.shots,
      animatedSlots: Object.keys(ctx.artAnims).filter((k) => ctx.artAnims[k].frames.length >= 2),
      // GB-145: the shape of the map and what it is made of.
      map: scene.mapSummary?.() ?? null,
    };
  }, game);

  game.events.once('ready', () => {
    loading.remove();
    ready();
  });
}

boot().catch((err) => reportError(String(err?.message ?? err), err?.stack));
