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

/** Fetch ./assets.json. Returns { slots } (empty when the file is absent or invalid). */
export async function loadAssetSlots() {
  try {
    const data = await fetchJson('./assets.json');
    const slots = data && typeof data.slots === 'object' && data.slots ? data.slots : {};
    return { slots };
  } catch {
    return { slots: {} };
  }
}

/** Tell the studio the game has booted (it answers with the current values). */
export function ready() {
  post({ type: 'ready' });
}

/** Gameplay event: score ({value}), lives ({value}), win, lose... */
export function emit(name, data) {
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

window.addEventListener('message', (event) => {
  if (!parentWindow || event.source !== parentWindow) return;
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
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
