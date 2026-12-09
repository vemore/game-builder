// Tiny procedural sound effects (Web Audio, no files). Disabled with the `sound` parameter.
let audio = null;
let enabled = true;

export function setSoundEnabled(on) {
  enabled = !!on;
}

function context() {
  if (!audio) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    audio = new Ctor();
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  return audio;
}

/** One short note: a frequency sweep with a fast fade out. */
function tone(freq, endFreq, duration, type = 'square', volume = 0.07, delay = 0) {
  const ac = context();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + duration);
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

const SOUNDS = {
  jump: () => tone(320, 640, 0.16),
  coin: () => {
    tone(880, 880, 0.07, 'square', 0.06);
    tone(1320, 1320, 0.12, 'square', 0.06, 0.07);
  },
  crash: () => tone(220, 60, 0.32, 'sawtooth', 0.1),
  boost: () => tone(300, 1200, 0.35, 'triangle', 0.07),
  beep: () => tone(660, 660, 0.12, 'square', 0.06),
  go: () => tone(990, 990, 0.3, 'square', 0.07),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.18, 'square', 0.06, i * 0.12)),
  lose: () =>
    [440, 370, 311, 220].forEach((f, i) => tone(f, f * 0.9, 0.22, 'triangle', 0.08, i * 0.16)),
};

/** Play a named sound if sound is enabled. Never throws. */
export function play(name) {
  if (!enabled) return;
  try {
    SOUNDS[name]?.();
  } catch {
    // Audio can be blocked until the first user gesture; ignore.
  }
}
