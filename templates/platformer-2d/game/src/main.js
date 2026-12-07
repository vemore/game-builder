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
import { readSlotAnimations, resolveArtUrls } from './assets.js';
import { readHero } from '/vendor/gb-hero.js';
import { GameScene } from './GameScene.js';
import { HudScene } from './hud.js';
import { t } from './strings.js';

// Changing one of these needs a new level: the scene restarts (debounced, so dragging a slider is fine).
// Every other parameter is read every frame or redrawn live.
const STRUCTURAL_KEYS = new Set([
  'levelLength',
  'pitCount',
  'levelSeed',
  'collectCoins',
  'coinCount',
  'enemies',
  'enemyCount',
  'reachTheEnd',
  'showScore',
  'useLives',
  'livesCount',
  'useTimer',
  'timeLimit',
  'useLibraryArt',
]);
// These only need the textures redrawn.
const LOOK_KEYS = new Set(['visualStyle', 'heroColor', 'skyColor', 'groundColor', 'sound']);

// Which manifest tags identify library art for each optional art slot (see assets.js).
const ART_SLOTS = {
  enemy: ['enemy', 'slime'],
  coin: ['coin'],
  // Scenery of a theme: never looked up in the manifest (no tags).
  decor: [],
  decor2: [],
  decor3: [],
};

async function boot() {
  const loading = document.getElementById('loading');
  loading.textContent = t('loading');

  const { values } = await loadConfig();
  const { slots, theme } = await loadAssetSlots();
  ctx.settings = { ...values };
  ctx.artUrls = await resolveArtUrls(ART_SLOTS, slots, { theme });
  ctx.artAnims = readSlotAnimations(Object.keys(ART_SLOTS), slots);
  ctx.hero = readHero(slots);
  ctx.input = createInput({ touchMode: 'dpad', touchButtons: [{ id: 'a', label: '⤒' }] });

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: ctx.settings.skyColor,
    pixelArt: ctx.settings.visualStyle === 'pixel-art',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: 'arcade', arcade: { gravity: { y: 0 }, debug: false } },
    scene: [GameScene, HudScene], // the HUD scene is started by GameScene
  });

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

  // GB-042: what the test hook (?gbtest=1) reports about the running level.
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
      score: scene.score,
      lives: scene.lives,
      coinsTaken: scene.coinsTaken,
      totalCoins: scene.totalCoins,
      animatedSlots: Object.keys(ctx.artAnims),
    };
  }, game);

  game.events.once('ready', () => {
    loading.remove();
    ready();
  });
}

boot().catch((err) => reportError(String(err?.message ?? err), err?.stack));
