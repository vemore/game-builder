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
import { applyCanvasStyle, canvasPixelFactor, styleOfTheme } from '/vendor/gb-style.js';

/**
 * Fit the canvas in the window (letterboxed, keeps 4:3) and handle high-DPI screens. The style of
 * the theme (retro = big pixels, sketch = pencil on paper...) is applied here; `setTheme` changes it.
 */
function setupCanvas(canvas, theme) {
  const ctx = canvas.getContext('2d');
  let factor = 1;
  const fit = () => {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = `${W * scale}px`;
    canvas.style.height = `${H * scale}px`;
    // The pixel-art look draws on a small buffer that the browser enlarges without smoothing.
    canvas.width = Math.max(1, Math.round((W * scale * dpr) / factor));
    canvas.height = Math.max(1, Math.round((H * scale * dpr) / factor));
    ctx.setTransform((scale * dpr) / factor, 0, 0, (scale * dpr) / factor, 0, 0);
  };
  const setTheme = (name) => {
    const style = styleOfTheme(name);
    factor = canvasPixelFactor(style);
    applyCanvasStyle(canvas, style);
    fit();
  };
  new ResizeObserver(fit).observe(document.body);
  setTheme(theme);
  return { ctx, setTheme };
}

async function boot() {
  const canvas = document.getElementById('game');
  const { values } = await loadConfig();
  const { ctx, setTheme } = setupCanvas(canvas, values.theme);
  const { slots } = await loadAssetSlots();
  const images = await loadSlotImages(slots); // null entries when no image is set
  const input = await createInput(canvas, document.body);
  const game = new Game({ ...values }, input);
  game.images = images;
  game.hero = images.hero;

  let theme = values.theme;
  onConfigUpdate((changed) => {
    game.applyConfig(changed);
    if (changed.theme !== undefined && changed.theme !== theme) {
      theme = changed.theme;
      setTheme(theme);
    }
  });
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
