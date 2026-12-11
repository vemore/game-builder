// Entry point. Boot sequence required by the studio contract:
//   load config -> load asset slots -> build the game -> ready()
import {
  loadConfig,
  loadAssetSlots,
  ready,
  onConfigUpdate,
  onRestart,
  reportError,
  setTestState,
} from '/vendor/gb-bridge.js';
import { loadSlotModels, loadSlotSky } from './assets.js';
import { createInput } from './input.js';
import { Game } from './game.js';
import { t } from './strings.js';

function hasWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

async function boot() {
  const loading = document.getElementById('loading');
  loading.textContent = t('loading');

  if (!hasWebGL()) {
    reportError(t('error.noWebgl'));
    loading.textContent = t('error.noWebgl');
    return;
  }

  const { values } = await loadConfig();
  // The theme id picks the dressing of the world (a recoloured world keeps its theme).
  const { slots, theme } = await loadAssetSlots();
  const [models, sky] = await Promise.all([loadSlotModels(slots), loadSlotSky(slots, values.sky)]); // null entries when no asset is set
  const input = await createInput(document.body);

  const game = new Game({
    container: document.getElementById('stage'),
    hudRoot: document.getElementById('hud'),
    // The race is always a car, and nothing to jump over: these are not parameters.
    values: {
      ...values,
      ...(theme ? { theme } : {}),
      heroMode: 'vehicle',
      jumpPower: 0,
      gravity: 24,
    },
    models,
    sky,
    slotSkyUrl: slots?.sky?.url,
    input,
  });

  // GB-062: what the test hook (?gbtest=1) reports about the running level.
  setTestState(() => ({
    status: game.state,
    player: { x: Math.round(game.hero.x * 100) / 100, z: Math.round(game.hero.z * 100) / 100 },
    score: game.score,
    skyPicture: game.world.skyPicture,
    world: {
      layout: game.world.layout,
      decorModels: game.world.decorStats.models,
      decorPrimitives: game.world.decorStats.primitives,
    },
    race: game.testRace(),
  }));

  onConfigUpdate((changed) => game.applyConfig(changed));
  onRestart(() => game.restart());

  loading.remove();
  ready();
}

boot().catch((err) => reportError(String(err?.message ?? err), err?.stack));
