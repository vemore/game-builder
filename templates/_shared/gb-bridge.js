// Studio <-> game bridge, served as /vendor/gb-bridge.js (docs/CONTRACTS.md B.3 and B.4).
//
// The game runs in a sandboxed iframe with an opaque origin, so messages use targetOrigin '*'
// and the game only accepts messages whose source is its parent window. Relative fetches
// (./game.config.json, ./assets.json) resolve against the game document, not this module.

const parentWindow = window.parent !== window ? window.parent : null;
const configListeners = [];
const restartListeners = [];

function post(message) {
  if (!parentWindow) return;
  try {
    parentWindow.postMessage(message, '*');
  } catch {
    // Non-cloneable payload: drop it rather than crash the game.
  }
}

// Test hook (GB-042). With ?gbtest=1 in the game URL the bridge loads /vendor/gb-test.js, which
// the server only serves when it runs with GB_TEST_HOOK=1 (never in production: 404, ignored).
// The bridge records the gameplay events and errors for it; without the parameter nothing is kept.
const testMode = new URLSearchParams(location.search).get('gbtest') === '1';
const testEvents = [];
const testErrors = [];
let testState = null;
let testPhaserGame = null;

/**
 * The template tells the test hook what its game state is: `fn()` returns a plain JSON object.
 * A Phaser game passes its `Phaser.Game` too, so the hook can list its animations and the sprites
 * that play them.
 */
export function setTestState(fn, phaserGame = null) {
  testState = typeof fn === 'function' ? fn : null;
  testPhaserGame = phaserGame;
}

if (testMode) {
  import('/vendor/gb-test.js')
    .then((m) =>
      m.installTestHook({
        post,
        parent: parentWindow,
        events: testEvents,
        errors: testErrors,
        getState: () => testState?.() ?? null,
        getPhaser: () => testPhaserGame,
      }),
    )
    .catch(() => {
      // Hook not enabled on this server: the game runs normally.
    });
}

async function fetchJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

/** Fetch ./game.config.json. Returns { config, values } where values is the flat key -> value map. */
export async function loadConfig() {
  const config = await fetchJson('./game.config.json');
  if (!config || !Array.isArray(config.params)) throw new Error('game.config.json: invalid format');
  const values = {};
  for (const p of config.params) {
    if (p && typeof p.key === 'string') values[p.key] = p.value ?? p.default;
  }
  return { config, values };
}

/**
 * Fetch ./assets.json. Returns { slots, theme } (empty slots when the file is absent or invalid;
 * `theme` is the theme id of the game, or null). A game with a theme takes its art from its slots
 * only: it must not look pictures up in the global manifest (any style).
 */
export async function loadAssetSlots() {
  try {
    const data = await fetchJson('./assets.json');
    const slots = data && typeof data.slots === 'object' && data.slots ? data.slots : {};
    const theme = data && typeof data.theme === 'string' && data.theme ? data.theme : null;
    return { slots, theme };
  } catch {
    return { slots: {}, theme: null };
  }
}

/** Tell the studio the game has booted (it answers with the current values). */
export function ready() {
  post({ type: 'ready' });
}

/** Gameplay event: score ({value}), lives ({value}), win, lose... */
export function emit(name, data) {
  if (testMode)
    testEvents.push({
      name,
      ...(data === undefined ? {} : { data }),
      t: Math.round(performance.now()),
    });
  post(data === undefined ? { type: 'event', name } : { type: 'event', name, data });
}

/** fn(valuesMap) on each config:update from the studio (slider moved). */
export function onConfigUpdate(fn) {
  configListeners.push(fn);
  return () => configListeners.splice(configListeners.indexOf(fn) >>> 0, 1);
}

/** fn() on each restart request from the studio. */
export function onRestart(fn) {
  restartListeners.push(fn);
  return () => restartListeners.splice(restartListeners.indexOf(fn) >>> 0, 1);
}

let lastError = '';
/** Report a load or runtime error; the studio shows it and can ask the AI to fix it. */
export function reportError(message, stack) {
  const text = String(message ?? 'Unknown error').slice(0, 2000);
  // Avoid flooding the studio with the same error every frame.
  if (text === lastError) return;
  lastError = text;
  if (testMode) testErrors.push(text);
  const msg = { type: 'error', message: text };
  if (stack) msg.stack = String(stack).slice(0, 8000);
  post(msg);
}

function safeCall(fn, ...args) {
  try {
    fn(...args);
  } catch (err) {
    reportError(err?.message ?? String(err), err?.stack);
  }
}

// Home thumbnails (GB-001): the studio asks for a picture of the canvas. WebGL canvases are
// cleared after each composite unless the context keeps its drawing buffer, so every WebGL context
// created after this module loads asks for `preserveDrawingBuffer` (negligible cost on these games).
try {
  const nativeGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function getContext(type, attributes) {
    if (typeof type === 'string' && type.startsWith('webgl')) {
      return nativeGetContext.call(this, type, { ...attributes, preserveDrawingBuffer: true });
    }
    return nativeGetContext.call(this, type, attributes);
  };
} catch {
  // Keep the game running without thumbnails.
}

/** JPEG data URL of the biggest canvas of the page, scaled to `maxWidth`, or null. */
export function captureScreenshot(maxWidth = 480) {
  try {
    let best = null;
    for (const canvas of document.querySelectorAll('canvas')) {
      if (!best || canvas.width * canvas.height > best.width * best.height) best = canvas;
    }
    if (!best || best.width < 2 || best.height < 2) return null;
    const scale = Math.min(1, maxWidth / best.width);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(best.width * scale));
    out.height = Math.max(1, Math.round(best.height * scale));
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#14112b';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(best, 0, 0, out.width, out.height);
    return out.toDataURL('image/jpeg', 0.8);
  } catch {
    // Tainted or lost canvas.
    return null;
  }
}

window.addEventListener('message', (event) => {
  if (!parentWindow || event.source !== parentWindow) return;
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'screenshot:request') {
    const maxWidth = Number.isFinite(msg.maxWidth)
      ? Math.min(1280, Math.max(64, msg.maxWidth))
      : 480;
    // Wait for the next frame so a game that just restarted has drawn something.
    requestAnimationFrame(() => post({ type: 'screenshot', dataUrl: captureScreenshot(maxWidth) }));
    return;
  }
  if (msg.type === 'config:update' && msg.config && typeof msg.config === 'object') {
    for (const fn of [...configListeners]) safeCall(fn, { ...msg.config });
  } else if (msg.type === 'restart') {
    for (const fn of [...restartListeners]) safeCall(fn);
  }
});

window.addEventListener('error', (event) => {
  reportError(event.message || 'Script error', event.error?.stack);
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  reportError(reason?.message ?? String(reason), reason?.stack);
});
