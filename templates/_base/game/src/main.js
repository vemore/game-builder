// Neutral base (GB-003): the boot sequence every game must keep, and a waiting screen where the
// hero walks around while the AI builds the real game.
//   load config -> load asset slots -> build -> ready()
import {
  loadConfig,
  loadAssetSlots,
  ready,
  onConfigUpdate,
  onRestart,
  reportError,
} from '/vendor/gb-bridge.js';
import { createInput } from './input.js';
import { s } from './strings.js';

const W = 800;
const H = 600;

/** Fit the canvas in the window (keeps 4:3) and handle high-DPI screens. */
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

/** Load an image, or null when the slot is empty or the file is missing. */
function loadImage(url) {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function boot() {
  const ctx = setupCanvas(document.getElementById('game'));
  const { values } = await loadConfig();
  const { slots } = await loadAssetSlots();
  // The "hero" slot is the player character chosen in the wizard.
  const heroImage = await loadImage(slots.hero?.url);
  const input = await createInput();

  const hero = { x: W / 2, y: H / 2 + 60 };
  const reset = () => Object.assign(hero, { x: W / 2, y: H / 2 + 60 });
  onRestart(reset);
  input.onRestartKey(reset);
  onConfigUpdate((changed) => Object.assign(values, changed));

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const speed = 220 * Number(values.gameSpeed ?? 1);
    const st = input.state;
    hero.x += ((st.right ? 1 : 0) - (st.left ? 1 : 0)) * speed * dt;
    hero.y += ((st.down ? 1 : 0) - (st.up ? 1 : 0)) * speed * dt;
    hero.x = Math.max(40, Math.min(W - 40, hero.x));
    hero.y = Math.max(160, Math.min(H - 40, hero.y));

    ctx.fillStyle = '#1d1b3a';
    ctx.fillRect(0, 0, W, H);
    // Building-site stripes.
    ctx.save();
    ctx.globalAlpha = 0.25;
    const offset = (now / 40) * Number(values.gameSpeed ?? 1);
    for (let i = -2; i < 20; i++) {
      ctx.fillStyle = i % 2 ? '#f5b700' : '#1d1b3a';
      ctx.fillRect(((i * 50 + offset) % (W + 100)) - 50, H - 24, 50, 24);
    }
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.fillText(s('title'), W / 2, 90);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText(s('hint'), W / 2, 125);
    if (heroImage) {
      const size = 72 / Math.max(heroImage.width, heroImage.height);
      const w = heroImage.width * size;
      const h = heroImage.height * size;
      ctx.drawImage(heroImage, hero.x - w / 2, hero.y - h / 2, w, h);
    } else {
      ctx.fillStyle = '#7ad3ff';
      ctx.beginPath();
      ctx.arc(hero.x, hero.y, 28, 0, Math.PI * 2);
      ctx.fill();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  ready();
}

boot().catch((err) => reportError(err?.message ?? String(err), err?.stack));
