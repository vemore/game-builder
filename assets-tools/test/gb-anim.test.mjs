import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const anim = await import(path.join(REPO_ROOT, 'templates/_shared/gb-anim.js'));

const strip = {
  id: 'p/anim/bee-move',
  fps: 10,
  loop: true,
  width: 64,
  height: 64,
  frames: [
    { path: 'p/Sheet one.png', x: 0, y: 0, w: 64, h: 64 },
    { path: 'p/Sheet one.png', x: 64, y: 0, w: 60, h: 50, ox: 2, oy: 14 },
    { path: 'p/bee_c.png' },
  ],
};

test('animationUrl escapes every segment', () => {
  assert.equal(anim.animationUrl('p/Sheet one.png'), '/assets/p/Sheet%20one.png');
  assert.equal(anim.animationUrl('p/a&b/c#d.png'), '/assets/p/a%26b/c%23d.png');
});

test('frameIndexAt loops, or stays on the last frame of a one-shot animation', () => {
  assert.equal(anim.frameIndexAt(strip, 0), 0);
  assert.equal(anim.frameIndexAt(strip, 100), 1); // 10 fps
  assert.equal(anim.frameIndexAt(strip, 250), 2);
  assert.equal(anim.frameIndexAt(strip, 300), 0);
  assert.equal(anim.frameIndexAt({ ...strip, loop: false }, 5000), 2);
  assert.equal(anim.frameIndexAt({ ...strip, frames: [strip.frames[0]] }, 5000), 0);
  assert.equal(anim.frameIndexAt(strip, -50), 0);
});

test('pictures are loaded once and keyed by path', () => {
  assert.deepEqual(anim.animationPictures(strip), ['p/Sheet one.png', 'p/bee_c.png']);
  const keys = anim.animationTextureKeys(strip);
  assert.equal(keys.length, 2);
  assert.equal(keys[0].url, '/assets/p/Sheet%20one.png');
  assert.match(keys[0].key, /^gbanim_[A-Za-z0-9_]+$/);
  assert.equal(anim.textureOf(strip), keys[0].key);
  assert.equal(anim.firstFrame(strip), 'r_0_0_64_64');
  assert.equal(anim.frameName(strip.frames[2]), '__BASE');
});

test('frameLayout bottom-centres frames and honours trim offsets', () => {
  const box = { x: 100, y: 200, w: 128, h: 128 }; // 2x the animation size
  const full = anim.frameLayout(strip, { w: 64, h: 64 }, box);
  assert.deepEqual(full, { dx: 100, dy: 200, dw: 128, dh: 128, scale: 2 });
  // Smaller frame without offsets: centred horizontally, standing on the bottom.
  const small = anim.frameLayout(strip, { w: 32, h: 40 }, box);
  assert.deepEqual([small.dx, small.dy, small.dw, small.dh], [132, 248, 64, 80]);
  // Trimmed frame: placed by ox / oy.
  const trimmed = anim.frameLayout(strip, { w: 60, h: 50, ox: 2, oy: 14 }, box);
  assert.deepEqual([trimmed.dx, trimmed.dy], [104, 228]);
  // A tall box: the animation keeps its ratio and stands on the bottom.
  const tall = anim.frameLayout(strip, { w: 64, h: 64 }, { x: 0, y: 0, w: 64, h: 200 });
  assert.deepEqual([tall.dx, tall.dy, tall.dw, tall.dh], [0, 136, 64, 64]);
});

/** A fake Phaser scene: records loads, textures, frames and animations. */
function fakeScene() {
  const loaded = new Set();
  const handlers = {};
  const created = {};
  const scene = {
    loaded: [],
    created,
    started: 0,
    load: {
      image: (key, url) => scene.loaded.push([key, url]),
      once: (event, fn) => (handlers[event] = fn),
      start: () => {
        scene.started++;
        for (const [key] of scene.loaded) loaded.add(key);
        handlers.complete?.();
      },
    },
    textures: {
      exists: (key) => loaded.has(key),
      get: () => {
        const frames = new Map();
        return {
          frames,
          has: (n) => frames.has(n),
          add: (name, src, x, y, w, h) => {
            const f = { name, x, y, w, h, trim: null, setTrim: (...a) => (f.trim = a) };
            frames.set(name, f);
            return f;
          },
        };
      },
    },
    anims: { exists: (k) => k in created, create: (cfg) => (created[cfg.key] = cfg) },
  };
  return scene;
}

test('loadAnimation queues each picture once and creates the Phaser animation when loaded', () => {
  const scene = fakeScene();
  anim.loadAnimation(scene, strip, 'bee');
  assert.deepEqual(
    scene.loaded.map(([, url]) => url),
    ['/assets/p/Sheet%20one.png', '/assets/p/bee_c.png'],
  );
  assert.equal(scene.started, 0); // preload: Phaser starts the loader itself
  scene.load.start(); // loading finished
  const cfg = scene.created.bee;
  assert.equal(cfg.frameRate, 10);
  assert.equal(cfg.repeat, -1);
  assert.deepEqual(
    cfg.frames.map((f) => f.frame),
    ['r_0_0_64_64', 'r_64_0_60_50', '__BASE'],
  );
});

test('loadAnimation with { start: true } starts the loader, a one-shot animation does not repeat', () => {
  const scene = fakeScene();
  anim.loadAnimation(scene, { ...strip, loop: false }, 'dead', { start: true });
  assert.equal(scene.started, 1);
  assert.equal(scene.created.dead.repeat, 0);
  // Already there: no new load.
  const again = scene.loaded.length;
  anim.loadAnimation(scene, strip, 'bee2');
  assert.equal(scene.loaded.length, again);
  assert.ok(scene.created.bee2);
});

test('buildAnimation does nothing while a picture is missing or when the animation exists', () => {
  const scene = fakeScene();
  assert.equal(anim.buildAnimation(scene, strip, 'x'), false);
  assert.equal('x' in scene.created, false);
});

test('stillIsFirstPicture compares the slot picture with the first frame (escaped or not)', () => {
  assert.equal(anim.stillIsFirstPicture(strip, '/assets/p/Sheet%20one.png'), true);
  assert.equal(anim.stillIsFirstPicture(strip, '/assets/p/Sheet one.png'), true);
  assert.equal(anim.stillIsFirstPicture(strip, '/assets/p/other.png'), false);
  assert.equal(anim.stillIsFirstPicture(undefined, '/assets/p/Sheet%20one.png'), false);
  assert.equal(anim.stillIsFirstPicture(strip, undefined), false);
});

test('aliasStillPicture shares the decoded picture instead of loading it again', () => {
  const source = { name: 'decoded' };
  const textures = new Map([
    [anim.pictureKey('p/Sheet one.png'), { getSourceImage: () => source }],
  ]);
  const added = [];
  const scene = {
    textures: {
      exists: (k) => textures.has(k) || added.some(([a]) => a === k),
      get: (k) => textures.get(k),
      addImage: (k, img) => added.push([k, img]),
    },
  };
  assert.equal(anim.aliasStillPicture(scene, strip, 'art_enemy'), true);
  assert.deepEqual(added, [['art_enemy', source]]);
  assert.equal(anim.aliasStillPicture(scene, strip, 'art_enemy'), true); // already there
  assert.equal(added.length, 1);
  textures.clear();
  assert.equal(anim.aliasStillPicture({ textures: { exists: () => false } }, strip, 'x'), false);
});

test('wobbleAngle rocks a lone picture within its limit and out of step per phase (GB-053)', () => {
  const samples = Array.from({ length: 200 }, (_, i) => anim.wobbleAngle(i * 17));
  assert.ok(samples.every((a) => Math.abs(a) <= anim.WOBBLE_DEGREES + 1e-9));
  assert.ok(Math.max(...samples) > anim.WOBBLE_DEGREES * 0.9);
  assert.ok(Math.min(...samples) < -anim.WOBBLE_DEGREES * 0.9);
  assert.equal(anim.wobbleAngle(0), 0);
  assert.notEqual(anim.wobbleAngle(100, 0), anim.wobbleAngle(100, 2));
  // A slower speed gives smaller steps between two close instants.
  assert.ok(
    Math.abs(anim.wobbleAngle(50, 0, 0.5) - anim.wobbleAngle(0, 0, 0.5)) <
      Math.abs(anim.wobbleAngle(50, 0, 1) - anim.wobbleAngle(0, 0, 1)),
  );
});

test('prefersReducedMotion is false without matchMedia', () => {
  assert.equal(anim.prefersReducedMotion(), false);
});
