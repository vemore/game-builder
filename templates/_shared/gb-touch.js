// Shared on-screen touch controls for every template, served as /vendor/gb-touch.js
// (docs/CONTRACTS.md B.5). Templates merge the returned state with their keyboard state.
// Pointer Events + multi-touch: every control tracks its own pointer, so "move + jump" works.
// The overlay is only shown on touch devices (pointer: coarse) or after the first touch.
//
// createTouchControls({ parent?, mode?, buttons? }) returns a state object updated in place:
//   { left, right, up, down, a, b, ax, ay }   (ax / ay are analog -1..1 in 'stick' mode)
//   mode:    'dpad' (left/right arrows, side-scrollers) | 'stick' (analog joystick; alias 'joystick')
//   buttons: action buttons, right side: [{ id: 'a'|'b', label }] or just ['a', 'b']

const CSS = `
.gb-touch{position:fixed;inset:0;pointer-events:none;touch-action:none;z-index:50;user-select:none;-webkit-user-select:none}
.gb-touch *{touch-action:none;-webkit-tap-highlight-color:transparent}
.gb-btn{position:absolute;bottom:22px;min-width:64px;min-height:64px;border-radius:50%;pointer-events:auto;
  background:rgba(255,255,255,.28);border:3px solid rgba(255,255,255,.75);color:#fff;font:700 28px system-ui,sans-serif;
  display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.35);text-shadow:0 1px 3px rgba(0,0,0,.6)}
.gb-btn.on{background:rgba(255,210,60,.7);transform:scale(.94)}
.gb-stick{position:absolute;left:22px;bottom:22px;width:150px;height:150px;border-radius:50%;pointer-events:auto;
  background:rgba(255,255,255,.2);border:3px solid rgba(255,255,255,.6)}
.gb-knob{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px;border-radius:50%;
  background:rgba(255,255,255,.7);box-shadow:0 2px 6px rgba(0,0,0,.35)}
`;

const DEFAULT_LABELS = { a: '⬆', b: '●' };

export function createTouchControls({
  mode = 'dpad',
  buttons = [{ id: 'a', label: '⬆' }],
  parent,
  container,
} = {}) {
  parent = parent ?? container ?? document.body;
  if (mode === 'joystick') mode = 'stick';
  buttons = buttons.map((b) =>
    typeof b === 'string' ? { id: b, label: DEFAULT_LABELS[b] ?? b } : b,
  );
  const state = {
    left: false,
    right: false,
    up: false,
    down: false,
    a: false,
    b: false,
    ax: 0,
    ay: 0,
  };

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.className = 'gb-touch';
  root.hidden = true;
  parent.appendChild(root);

  /** A button that sets state[key] while at least one pointer presses it. */
  function holdButton(el, keys) {
    const pointers = new Set();
    const apply = () => {
      const on = pointers.size > 0;
      for (const k of keys) state[k] = on;
      el.classList.toggle('on', on);
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      pointers.add(e.pointerId);
      apply();
    });
    const up = (e) => {
      pointers.delete(e.pointerId);
      apply();
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }

  if (mode === 'stick') {
    // Analog virtual joystick (top-down games).
    const stick = document.createElement('div');
    stick.className = 'gb-stick';
    const knob = document.createElement('div');
    knob.className = 'gb-knob';
    stick.appendChild(knob);
    root.appendChild(stick);
    let active = null;
    const move = (e) => {
      const r = stick.getBoundingClientRect();
      const radius = r.width / 2;
      let dx = (e.clientX - (r.left + radius)) / radius;
      let dy = (e.clientY - (r.top + radius)) / radius;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      knob.style.transform = `translate(${dx * radius * 0.6}px, ${dy * radius * 0.6}px)`;
      const dead = len < 0.18;
      state.ax = dead ? 0 : dx;
      state.ay = dead ? 0 : dy;
      state.left = state.ax < -0.35;
      state.right = state.ax > 0.35;
      state.up = state.ay < -0.35;
      state.down = state.ay > 0.35;
    };
    const end = (e) => {
      if (e.pointerId !== active) return;
      active = null;
      knob.style.transform = '';
      state.ax = state.ay = 0;
      state.left = state.right = state.up = state.down = false;
    };
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      active = e.pointerId;
      stick.setPointerCapture?.(e.pointerId);
      move(e);
    });
    stick.addEventListener('pointermove', (e) => e.pointerId === active && move(e));
    stick.addEventListener('pointerup', end);
    stick.addEventListener('pointercancel', end);
  } else {
    // Left / right arrow buttons (side-scrollers).
    const mk = (label, left, keys) => {
      const b = document.createElement('div');
      b.className = 'gb-btn';
      b.style.left = left + 'px';
      b.textContent = label;
      root.appendChild(b);
      holdButton(b, keys);
    };
    mk('◀', 20, ['left']);
    mk('▶', 104, ['right']);
  }

  // Action buttons on the right, laid out from the right edge.
  buttons.forEach((def, i) => {
    const b = document.createElement('div');
    b.className = 'gb-btn';
    b.style.right = 22 + i * 90 + 'px';
    b.style.width = b.style.height = (i === 0 ? 76 : 64) + 'px';
    b.style.bottom = (i === 0 ? 26 : 40) + 'px';
    b.textContent = def.label;
    root.appendChild(b);
    holdButton(b, [def.id]);
  });

  const show = () => {
    root.hidden = false;
  };
  if (window.matchMedia?.('(pointer: coarse)').matches) show();
  window.addEventListener('touchstart', show, { once: true, passive: true });
  window.addEventListener('pointerdown', (e) => e.pointerType === 'touch' && show(), {
    once: true,
  });

  // `state` is also exposed as a property so callers may use either `result` or `result.state`.
  Object.defineProperty(state, 'state', { value: state, enumerable: false });
  return state;
}
