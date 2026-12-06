// One input source: keyboard, pointer (mouse/finger drags the paddle) and the touch overlay.
//   state.dir     -1 | 0 | 1   keyboard / touch buttons direction
//   state.pointerX number|null  logical x (0..W) of the last pointer, null when unused
//   consumeLaunch() / consumeRestart()  true once per press
import { W } from './constants.js';

const KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
};

/** Minimal built-in overlay: two arrows on the left, one launch button on the right. */
function createFallbackTouch(parent) {
  const state = { left: false, right: false, up: false, down: false, a: false, b: false };
  const style = document.createElement('style');
  style.textContent = `
    .gbc-touch{position:fixed;left:0;right:0;bottom:0;height:120px;pointer-events:none;touch-action:none;z-index:20}
    .gbc-btn{position:absolute;bottom:20px;width:72px;height:72px;border-radius:50%;background:rgba(255,255,255,.28);
      border:2px solid rgba(255,255,255,.6);color:#fff;font-size:30px;display:flex;align-items:center;justify-content:center;
      pointer-events:auto;touch-action:none;user-select:none}`;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'gbc-touch';
  root.innerHTML =
    '<div class="gbc-btn" data-k="left" style="left:16px">◀</div>' +
    '<div class="gbc-btn" data-k="right" style="left:104px">▶</div>' +
    '<div class="gbc-btn" data-k="a" style="right:16px">●</div>';
  parent.appendChild(root);
  root.querySelectorAll('.gbc-btn').forEach((btn) => {
    const key = btn.dataset.k;
    btn.addEventListener('pointerdown', (e) => {
      btn.setPointerCapture(e.pointerId);
      state[key] = true;
    });
    const up = () => {
      state[key] = false;
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
  });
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
      const result = factory({ parent, container: parent, mode: 'dpad', buttons: ['a'] });
      const state = result?.state ?? result;
      if (state && 'left' in state && 'a' in state) return state;
    }
  } catch {
    // Shared module not available: use the fallback below.
  }
  return createFallbackTouch(parent);
}

/**
 * @param {HTMLCanvasElement} canvas used to convert pointer positions to logical coordinates
 */
export async function createInput(canvas, parent = document.body) {
  const down = new Set();
  let launch = false;
  let restart = false;
  let pointerX = null;
  let wasTouchA = false;

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat) launch = true;
    if (e.code === 'KeyR' && !e.repeat) restart = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    down.add(e.code);
    pointerX = null; // the keyboard takes over from the mouse
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());

  const toLogicalX = (e) => {
    const r = canvas.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * W;
  };
  canvas.addEventListener('pointerdown', (e) => {
    pointerX = toLogicalX(e);
    if (e.pointerType !== 'mouse') launch = true; // tapping the screen launches the ball
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.buttons) pointerX = toLogicalX(e);
  });
  canvas.addEventListener('click', () => {
    launch = true;
  });

  const touch = await createTouchState(parent);
  const held = (names) => names.some((k) => down.has(k));
  const state = { dir: 0, pointerX: null };

  return {
    state,
    /** Refresh `state`; call once per frame. */
    poll() {
      const left = held(KEYS.left) || touch.left;
      const right = held(KEYS.right) || touch.right;
      state.dir = (right ? 1 : 0) - (left ? 1 : 0);
      if (state.dir !== 0) pointerX = null;
      state.pointerX = pointerX;
      if (touch.a && !wasTouchA) launch = true;
      wasTouchA = touch.a;
      return state;
    },
    consumeLaunch() {
      const v = launch;
      launch = false;
      return v;
    },
    consumeRestart() {
      const v = restart;
      restart = false;
      return v;
    },
    requestRestart() {
      restart = true;
    },
  };
}
