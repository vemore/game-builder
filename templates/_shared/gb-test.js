// Test hook of the games (GB-042), served as /vendor/gb-test.js ONLY when the server runs with
// GB_TEST_HOOK=1 (never in the deployed container: the file is then a 404 and nothing happens).
// gb-bridge.js loads it when the game URL has ?gbtest=1.
//
// Why: synthetic key events of a browser automation are too short for a game that reads its input
// once per frame, and the game of the studio runs in a cross-origin sandboxed iframe that the
// tester cannot script. This hook holds keys for as long as asked and reports the state of the game.
//
// In the game page (window.__gbtest):
//   hold(...keys)    start holding keys (friendly names or KeyboardEvent codes), added to the held set
//   release(...keys) release these keys (no argument: all of them)
//   setKeys(keys)    held keys = exactly this list
//   held()           the keys held now (codes)
//   state()          snapshot, see below
//   events()         the gameplay events emitted so far: [{ name, data?, t }]
//
// From the studio page (the iframe is cross-origin): postMessage to the iframe window
//   { type: 'gbtest:keys', keys: ['right', 'jump'] }       held keys = this list ([] releases all)
//   { type: 'gbtest:state:request', id? }                  answered with { type: 'gbtest:state', id?, state }
// The studio itself installs window.__gbtest on its own page when its URL has ?gbtest=1
// (apps/web/src/lib/test-hook.ts): hold / release / state() with the same names.
//
// state() = {
//   t, held, events, errors,           time (performance.now), held codes, gameplay events, error messages
//   canvases: [{ width, height }],
//   game,                              what the template registered with setTestState() in gb-bridge.js
//   phaser: { scenes: [{ key, children, animated: [{ texture, anim }] }], animations: [keys],
//             art: { textureKey: [width, height] } } | null   (the `art_*` textures: GB-064)
// }

/** Friendly names -> KeyboardEvent.code, key and legacy keyCode. */
const KEYS = {
  left: ['ArrowLeft', 'ArrowLeft', 37],
  right: ['ArrowRight', 'ArrowRight', 39],
  up: ['ArrowUp', 'ArrowUp', 38],
  down: ['ArrowDown', 'ArrowDown', 40],
  jump: ['Space', ' ', 32],
  action: ['KeyX', 'x', 88],
  restart: ['KeyR', 'r', 82],
  enter: ['Enter', 'Enter', 13],
};
const CODES = {
  KeyW: ['w', 87],
  KeyA: ['a', 65],
  KeyS: ['s', 83],
  KeyD: ['d', 68],
  KeyZ: ['z', 90],
  ShiftLeft: ['Shift', 16],
};
for (const [code, key, keyCode] of Object.values(KEYS)) CODES[code] = [key, keyCode];

/** Resolve a friendly name or a code to { code, key, keyCode }; unknown codes are used as they are. */
function resolveKey(name) {
  const entry = KEYS[name];
  if (entry) return { code: entry[0], key: entry[1], keyCode: entry[2] };
  const known = CODES[name];
  return known
    ? { code: name, key: known[0], keyCode: known[1] }
    : { code: String(name), key: String(name), keyCode: 0 };
}

function keyEvent(type, k, repeat) {
  return new KeyboardEvent(type, {
    code: k.code,
    key: k.key,
    keyCode: k.keyCode,
    which: k.keyCode,
    repeat,
    bubbles: true,
    cancelable: true,
  });
}

/** What a Phaser game is showing: its animations, and the sprites that are playing one. */
function phaserSnapshot(game) {
  if (!game) return null;
  const animations = Object.keys(game.anims?.anims?.entries ?? {});
  const scenes = [];
  for (const scene of game.scene?.getScenes?.(true) ?? []) {
    const animated = [];
    const list = scene.children?.list ?? [];
    for (const child of list) {
      if (child?.anims?.isPlaying)
        animated.push({
          texture: child.texture?.key ?? null,
          anim: child.anims.currentAnim?.key ?? null,
          frame: child.anims.currentFrame?.index ?? null,
        });
    }
    scenes.push({ key: scene.sys?.settings?.key ?? null, children: list.length, animated });
  }
  // Size of the pictures of the library art (art_enemy, art_hero_idle_0...): a rectangle cut out of
  // a sheet must be as big as the rectangle, not as the sheet (GB-064).
  const art = {};
  for (const key of game.textures?.getTextureKeys?.() ?? []) {
    if (!key.startsWith('art_')) continue;
    const image = game.textures.get(key)?.getSourceImage?.();
    if (image) art[key] = [image.width, image.height];
  }
  return { scenes, animations, art };
}

/**
 * Install the hook. `bridge` gives it the studio side: `post(message)`, the `parent` window, the
 * gameplay events and errors seen so far (`events`, `errors`, live arrays), `getState()` (the
 * provider registered by the template) and `getPhaser()` (its Phaser game, or null).
 */
export function installTestHook(bridge) {
  const held = new Map(); // code -> resolved key
  const t0 = performance.now();

  const target = () => document.body ?? document;
  const fire = (type, k, repeat = false) => target().dispatchEvent(keyEvent(type, k, repeat));

  function setKeys(names) {
    const wanted = new Map();
    for (const name of names.flat()) {
      const k = resolveKey(name);
      wanted.set(k.code, k);
    }
    for (const [code, k] of [...held]) {
      if (!wanted.has(code)) {
        held.delete(code);
        fire('keyup', k);
      }
    }
    for (const [code, k] of wanted) {
      if (!held.has(code)) {
        held.set(code, k);
        fire('keydown', k);
      }
    }
  }

  // A held key repeats like a real one: games that clear their keys on `blur` (an iframe that is
  // not focused) still see it down on the next frame.
  setInterval(() => {
    for (const k of held.values()) fire('keydown', k, true);
  }, 30);

  function state() {
    let game;
    try {
      game = bridge.getState?.() ?? null;
    } catch (err) {
      game = { error: String(err?.message ?? err) };
    }
    return {
      t: Math.round(performance.now() - t0),
      held: [...held.keys()],
      events: bridge.events.map((e) => ({ ...e })),
      errors: [...bridge.errors],
      canvases: [...document.querySelectorAll('canvas')].map((c) => ({
        width: c.width,
        height: c.height,
      })),
      game,
      phaser: phaserSnapshot(bridge.getPhaser?.()),
    };
  }

  const api = {
    hold: (...names) => setKeys([...held.keys(), ...names]),
    release: (...names) => {
      if (!names.length) return setKeys([]);
      const gone = new Set(names.flat().map((n) => resolveKey(n).code));
      setKeys([...held.keys()].filter((code) => !gone.has(code)));
    },
    setKeys: (names) => setKeys(names),
    held: () => [...held.keys()],
    state,
    events: () => bridge.events.map((e) => ({ ...e })),
    /** The Phaser game of the template (or null), for tests that drive a scene directly (GB-103). */
    phaser: () => bridge.getPhaser?.() ?? null,
  };
  window.__gbtest = api;

  window.addEventListener('message', (event) => {
    if (!bridge.parent || event.source !== bridge.parent) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'gbtest:keys' && Array.isArray(msg.keys)) setKeys(msg.keys);
    else if (msg.type === 'gbtest:state:request')
      bridge.post({
        type: 'gbtest:state',
        ...(msg.id !== undefined ? { id: msg.id } : {}),
        state: state(),
      });
  });
  return api;
}
