// Tiny procedural sound effects (Web Audio, no asset files). The audio context is created
// lazily on the first key press / touch because browsers block sound before a user gesture.

let ctx = null;
let enabled = true;

export function setSoundEnabled(on) {
  enabled = on;
}

function beep(freq, duration, type = 'square', volume = 0.08) {
  if (!enabled) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Sound is a bonus: never break the game because of it.
  }
}

export const sfx = {
  paddle: () => beep(330, 0.08),
  wall: () => beep(220, 0.05, 'triangle'),
  brick: (row = 0) => beep(440 + row * 60, 0.09),
  hard: () => beep(180, 0.07, 'square'),
  lose: () => beep(110, 0.4, 'sawtooth', 0.1),
  win: () => {
    beep(523, 0.15);
    setTimeout(() => beep(659, 0.15), 150);
    setTimeout(() => beep(784, 0.3), 300);
  },
  power: () => beep(880, 0.15, 'sine'),
  hazard: () => beep(140, 0.2, 'sawtooth'),
};
