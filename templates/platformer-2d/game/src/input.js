// One input source for the game: keyboard + touch overlay merged into a single state.
//   x, y        -1..1 movement (analog when the touch stick is used)
//   jumpHeld / jumpPressed     main action (Space, Z, Enter, touch A)
//   actionHeld / actionPressed second action (X, Shift, touch B)
// `consumeRestart()` returns true once after R was pressed (or requestRestart() was called).
import { createTouchControls } from './touch.js';

// KeyboardEvent.code is the physical key position, so WASD also works on AZERTY (ZQSD).
const KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  main: ['Space', 'KeyZ', 'Enter'],
  second: ['KeyX', 'ShiftLeft', 'ShiftRight'],
};

export function createInput({ touchMode = 'dpad', touchButtons } = {}) {
  const down = new Set();
  let restartRequested = false;

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyR' && !e.repeat) restartRequested = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    down.add(e.code);
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());
  // No window.focus() here: a click inside the iframe already focuses it natively, and calling it
  // triggers a focus-without-user-activation policy violation in the studio iframe.

  const touch = createTouchControls({ mode: touchMode, buttons: touchButtons });
  const held = (names) => names.some((k) => down.has(k));

  const state = {
    x: 0,
    y: 0,
    jumpHeld: false,
    jumpPressed: false,
    actionHeld: false,
    actionPressed: false,
  };
  let prevMain = false;
  let prevSecond = false;

  return {
    state,
    /** Refresh `state` from keyboard + touch. Call once per frame. */
    poll() {
      const left = held(KEYS.left) || touch.left;
      const right = held(KEYS.right) || touch.right;
      const up = held(KEYS.up) || touch.up;
      const dn = held(KEYS.down) || touch.down;
      const kx = (right ? 1 : 0) - (left ? 1 : 0);
      const ky = (dn ? 1 : 0) - (up ? 1 : 0);
      // Analog stick wins when it is being used, otherwise the digital keys.
      state.x = touch.ax !== 0 ? touch.ax : kx;
      state.y = touch.ay !== 0 ? touch.ay : ky;
      const main = held(KEYS.main) || touch.a;
      const second = held(KEYS.second) || touch.b;
      state.jumpPressed = main && !prevMain;
      state.actionPressed = second && !prevSecond;
      state.jumpHeld = main;
      state.actionHeld = second;
      prevMain = main;
      prevSecond = second;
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
