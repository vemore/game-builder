// Entry point. Boot sequence required by the studio contract:
//   load config -> load asset slots -> build the game -> ready()
import {
  loadConfig,
  loadAssetSlots,
  ready,
  onConfigUpdate,
  onRestart,
  reportError,
} from '/vendor/gb-bridge.js';
import { loadSlotModels } from './assets.js';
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
  const { slots } = await loadAssetSlots();
  const models = await loadSlotModels(slots); // null entries when no asset is set
  const input = await createInput(document.body);

  const game = new Game({
    container: document.getElementById('stage'),
    hudRoot: document.getElementById('hud'),
    values: { ...values },
    models,
    input,
  });

  onConfigUpdate((changed) => game.applyConfig(changed));
  onRestart(() => game.restart());

  loading.remove();
  ready();
}

boot().catch((err) => reportError(String(err?.message ?? err), err?.stack));
