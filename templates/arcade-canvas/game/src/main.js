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
import { W, H } from './constants.js';
import { createInput } from './input.js';
import { Game } from './game.js';
import { render } from './render.js';
import { loadSlotImages } from './assets.js';

/** Fit the canvas in the window (letterboxed, keeps 4:3) and handle high-DPI screens. */
function setupCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const fit = () => {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = `${W * scale}px`;
    canvas.style.height = `${H * scale}px`;
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  };
  new ResizeObserver(fit).observe(document.body);
  fit();
  return ctx;
}

async function boot() {
  const canvas = document.getElementById('game');
  const ctx = setupCanvas(canvas);
  const { values } = await loadConfig();
  const { slots } = await loadAssetSlots();
  const images = await loadSlotImages(slots); // null entries when no image is set
  const input = await createInput(canvas, document.body);
  const game = new Game({ ...values }, input);
  game.images = images;
  game.hero = images.hero;

  onConfigUpdate((changed) => game.applyConfig(changed));
  onRestart(() => game.restart());

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    game.update(dt);
    render(ctx, game);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  ready();
}

boot().catch((err) => reportError(String(err?.message ?? err), err?.stack));
