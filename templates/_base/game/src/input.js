// One input source for the whole game: keyboard merged with the touch overlay.
//   state: { left, right, up, down, a, b } booleans, read every frame.
//   onRestartKey(fn): fn() when R is pressed.

const KEYS = {
  left: ['ArrowLeft', 'KeyA', 'KeyQ'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW', 'KeyZ'],
  down: ['ArrowDown', 'KeyS'],
  a: ['Space', 'Enter'],
  b: ['KeyX'],
};

/** Create the merged input. The touch overlay comes from /vendor/gb-touch.js when available. */
export async function createInput() {
  const keyboard = { left: false, right: false, up: false, down: false, a: false, b: false };
  const restartListeners = [];
  const setKey = (code, down) => {
    for (const [name, codes] of Object.entries(KEYS))
      if (codes.includes(code)) keyboard[name] = down;
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyR' && !e.repeat) restartListeners.forEach((fn) => fn());
    setKey(e.code, true);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => setKey(e.code, false));
  window.addEventListener('blur', () =>
    Object.keys(keyboard).forEach((k) => (keyboard[k] = false)),
  );

  let touch = null;
  try {
    const mod = await import('/vendor/gb-touch.js');
    touch = mod.createTouchControls({ mode: 'dpad', buttons: ['a'] });
  } catch {
    touch = null; // keyboard only
  }

  const state = {};
  for (const name of Object.keys(keyboard)) {
    Object.defineProperty(state, name, {
      get: () => keyboard[name] || Boolean(touch?.[name]),
      enumerable: true,
    });
  }
  return {
    state,
    onRestartKey(fn) {
      restartListeners.push(fn);
    },
  };
}
