// One input source for the game: keyboard + touch overlay merged into a single state.
//   state.x    -1..1  left(-) / right(+)
//   state.y    -1..1  back(-) / forward(+)
//   state.jump boolean (held)
// `consumeRestart()` returns true once after the R key was pressed.

// KeyboardEvent.code is the physical key position, so WASD also covers ZQSD on AZERTY keyboards.
const KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  jump: ['Space', 'Enter'],
};

/**
 * Minimal built-in touch overlay (joystick + jump button). Only used when the shared
 * /vendor/gb-touch.js module is missing or exposes an API this file does not recognise.
 */
function createFallbackTouch(parent) {
  const state = { left: false, right: false, up: false, down: false, a: false, b: false };
  const style = document.createElement('style');
  style.textContent = `
    .gb3d-touch{position:fixed;inset:0;pointer-events:none;touch-action:none;z-index:20}
    .gb3d-stick{position:absolute;left:24px;bottom:24px;width:140px;height:140px;border-radius:50%;
      background:rgba(255,255,255,.25);border:2px solid rgba(255,255,255,.5);pointer-events:auto;touch-action:none}
    .gb3d-knob{position:absolute;left:50%;top:50%;width:60px;height:60px;margin:-30px;border-radius:50%;background:rgba(255,255,255,.7)}
    .gb3d-btn{position:absolute;right:28px;bottom:36px;width:84px;height:84px;border-radius:50%;
      background:rgba(255,200,60,.55);border:2px solid rgba(255,255,255,.7);pointer-events:auto;touch-action:none;font-size:32px;
      display:flex;align-items:center;justify-content:center;color:#fff;user-select:none}`;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'gb3d-touch';
  root.innerHTML =
    '<div class="gb3d-stick"><div class="gb3d-knob"></div></div><div class="gb3d-btn">⬆</div>';
  parent.appendChild(root);
  const stick = root.querySelector('.gb3d-stick');
  const knob = root.querySelector('.gb3d-knob');
  const btn = root.querySelector('.gb3d-btn');
  let stickPointer = null;
  const moveStick = (e) => {
    const r = stick.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = dx / len,
      ny = dy / len;
    knob.style.transform = `translate(${nx * 40}px, ${ny * 40}px)`;
    state.left = nx < -0.3;
    state.right = nx > 0.3;
    state.up = ny < -0.3;
    state.down = ny > 0.3;
  };
  const endStick = () => {
    stickPointer = null;
    knob.style.transform = '';
    state.left = state.right = state.up = state.down = false;
  };
  stick.addEventListener('pointerdown', (e) => {
    stickPointer = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    moveStick(e);
  });
  stick.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickPointer) moveStick(e);
  });
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);
  btn.addEventListener('pointerdown', (e) => {
    btn.setPointerCapture(e.pointerId);
    state.a = true;
  });
  const release = () => {
    state.a = false;
  };
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  // Show only on touch devices (or after the first touch).
  root.style.display = matchMedia('(pointer: coarse)').matches ? '' : 'none';
  window.addEventListener(
    'touchstart',
    () => {
      root.style.display = '';
    },
    { once: true, passive: true },
  );
  return state;
}

/** Try the shared overlay from /vendor/gb-touch.js; fall back to the built-in one. */
async function createTouchState(parent) {
  try {
    const mod = await import('/vendor/gb-touch.js');
    const factory =
      mod.createTouchControls ??
      mod.createTouch ??
      mod.initTouchControls ??
      mod.mountTouchControls ??
      mod.default;
    if (typeof factory === 'function') {
      const result = factory({ parent, container: parent, mode: 'joystick', buttons: ['a'] });
      const state = result?.state ?? result;
      if (state && 'left' in state && 'a' in state) return state;
    }
  } catch {
    // Shared module not available: use the fallback below.
  }
  return createFallbackTouch(parent);
}

export async function createInput(parent = document.body) {
  const down = new Set();
  let restartRequested = false;

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyR' && !e.repeat) restartRequested = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    down.add(e.code);
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());

  const touch = await createTouchState(parent);
  const held = (names) => names.some((k) => down.has(k));

  const state = { x: 0, y: 0, jump: false };
  return {
    state,
    /** Refresh `state` from keyboard + touch. Call once per frame. */
    poll() {
      const left = held(KEYS.left) || touch.left;
      const right = held(KEYS.right) || touch.right;
      const up = held(KEYS.up) || touch.up;
      const downK = held(KEYS.down) || touch.down;
      state.x = (right ? 1 : 0) - (left ? 1 : 0);
      state.y = (up ? 1 : 0) - (downK ? 1 : 0);
      state.jump = held(KEYS.jump) || touch.a || touch.b;
      return state;
    },
    consumeRestart() {
      const r = restartRequested;
      restartRequested = false;
      return r;
    },
    requestRestart() {
      restartRequested = true;
    },
  };
}
