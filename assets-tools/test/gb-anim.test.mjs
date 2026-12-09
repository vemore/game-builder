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

// ---------------------------------------------------------------------------------------------
// Rectangles of sheets (GB-064)
// ---------------------------------------------------------------------------------------------

test('keyOutPixels makes exactly the key colour transparent', () => {
  assert.deepEqual(anim.parseKeyColor('#ff00ff'), [255, 0, 255]);
  assert.equal(anim.parseKeyColor('ff00ff'), null);
  assert.equal(anim.parseKeyColor(undefined), null);
  const data = new Uint8ClampedArray([255, 0, 255, 255, 255, 0, 254, 255, 10, 20, 30, 255]);
  anim.keyOutPixels(data, [255, 0, 255]);
  assert.deepEqual([...data], [255, 0, 255, 0, 255, 0, 254, 255, 10, 20, 30, 255]);
});

/** A browser with canvases that remember what was drawn into them. */
function withFakeBrowser(fn) {
  const canvases = [];
  const keyed = new Uint8ClampedArray([255, 0, 255, 255, 1, 2, 3, 255]);
  globalThis.document = {
    createElement: () => {
      const calls = [];
      const canvas = {
        width: 0,
        height: 0,
        calls,
        getContext: () => ({
          drawImage: (...a) => calls.push(a),
          getImageData: () => ({ data: keyed }),
          putImageData: () => calls.push(['put']),
          set imageSmoothingEnabled(v) {
            calls.push(['smooth', v]);
          },
        }),
      };
      canvases.push(canvas);
      return canvas;
    },
  };
  const done = () => delete globalThis.document;
  try {
    const result = fn({ canvases, keyed });
    if (result && typeof result.then === 'function') return result.finally(done);
    done();
    return result;
  } catch (error) {
    done();
    throw error;
  }
}

const sheetAnim = {
  id: 'p/roles/enemy-0',
  fps: 5,
  loop: true,
  width: 17,
  height: 8,
  keyColor: '#ff00ff',
  frames: [
    { path: 'p/sheet.png', x: 466, y: 196, w: 13, h: 10 },
    { path: 'p/sheet.png', x: 487, y: 198, w: 17, h: 8 },
  ],
};

test('cutSheetCell copies the rectangle into a canvas of its own and keys the background out', () => {
  withFakeBrowser(({ canvases, keyed }) => {
    const sheet = { name: 'sheet' };
    const canvas = anim.cutSheetCell(sheet, sheetAnim.frames[0], '#ff00ff');
    assert.equal(canvas, canvases[0]);
    assert.deepEqual([canvas.width, canvas.height], [13, 10]);
    assert.deepEqual(
      canvas.calls.find((c) => c[0] === sheet),
      [sheet, 466, 196, 13, 10, 0, 0, 13, 10],
    );
    assert.equal(keyed[3], 0); // the key pixel is transparent
    assert.equal(keyed[7], 255); // the others stay
    // A trimmed frame is placed in the box of the whole animation.
    const boxed = anim.cutSheetCell(sheet, { x: 1, y: 2, w: 3, h: 4 }, undefined, {
      width: 10,
      height: 10,
      ox: 2,
      oy: 5,
    });
    assert.deepEqual([boxed.width, boxed.height], [10, 10]);
    assert.deepEqual(
      boxed.calls.find((c) => c[0] === sheet),
      [sheet, 1, 2, 3, 4, 2, 5, 3, 4],
    );
  });
});

/** A fake Phaser scene that holds sheet textures and the canvases added from them. */
function sheetScene() {
  const textures = new Map([
    [anim.pictureKey('p/sheet.png'), { getSourceImage: () => ({ name: 'sheet' }) }],
  ]);
  const created = {};
  return {
    created,
    textures: {
      exists: (k) => textures.has(k),
      get: (k) => textures.get(k),
      addCanvas: (k, canvas) => textures.set(k, { getSourceImage: () => canvas, canvas }),
    },
    anims: { exists: (k) => k in created, create: (cfg) => (created[cfg.key] = cfg) },
  };
}

test('in a browser every rectangle of a sheet is a texture of its own (no bleeding)', () => {
  withFakeBrowser(() => {
    const scene = sheetScene();
    assert.equal(anim.buildAnimation(scene, sheetAnim, 'anim_enemy'), true);
    const frames = scene.created.anim_enemy.frames;
    assert.equal(frames.length, 2);
    assert.ok(
      frames.every((f) => f.frame === '__BASE' && f.key !== anim.pictureKey('p/sheet.png')),
    );
    assert.notEqual(frames[0].key, frames[1].key);
    assert.equal(anim.textureOf(sheetAnim), frames[0].key);
    assert.equal(anim.firstFrame(sheetAnim), '__BASE');
    // The still picture of the slot is the first rectangle, not the whole sheet.
    assert.equal(anim.aliasStillPicture(scene, sheetAnim, 'art_enemy'), true);
    assert.equal(scene.textures.get('art_enemy').getSourceImage().width, 13);
  });
});

test('a still picture cut from a sheet (one frame) has a texture but no Phaser animation', () => {
  withFakeBrowser(() => {
    const scene = sheetScene();
    const still = { ...sheetAnim, frames: [sheetAnim.frames[0]] };
    assert.equal(anim.buildAnimation(scene, still, 'anim_coin'), true);
    assert.deepEqual(Object.keys(scene.created), []);
    assert.equal(scene.textures.exists(anim.textureOf(still)), true);
    assert.equal(anim.aliasStillPicture(scene, still, 'art_coin'), true);
  });
});

test('loadAnimationFrames cuts the rectangles for canvas games', async () => {
  const real = globalThis.Image;
  const modes = [];
  globalThis.Image = class {
    set src(v) {
      modes.push(this.crossOrigin);
      this.naturalWidth = 100;
      this.naturalHeight = 100;
      queueMicrotask(() => this.onload());
    }
  };
  try {
    await withFakeBrowser(async () => {
      const loaded = await anim.loadAnimationFrames(sheetAnim);
      assert.equal(loaded.frames.length, 2);
      const first = loaded.frames[0];
      assert.deepEqual([first.x, first.y, first.w, first.h], [0, 0, 13, 10]);
      assert.equal(first.img.width, 13);
      assert.deepEqual(modes, ['anonymous']); // pixels readable in a sandboxed game
    });
  } finally {
    globalThis.Image = real;
  }
});

test('cutSheetCell does not throw on a tainted canvas: the cell keeps its background', () => {
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: () => {},
        getImageData: () => {
          throw new Error('The canvas has been tainted by cross-origin data.');
        },
      }),
    }),
  };
  try {
    const canvas = anim.cutSheetCell({}, { x: 0, y: 0, w: 5, h: 6 }, '#ff00ff');
    assert.deepEqual([canvas.width, canvas.height], [5, 6]);
  } finally {
    delete globalThis.document;
  }
});

test('pickupScale (GB-104): a round pickup keeps its nominal size, an elongated one grows', () => {
  const size = 24;
  const long = (w, h) => Math.max(w, h) * anim.pickupScale(w, h, size);
  const short = (w, h) => Math.min(w, h) * anim.pickupScale(w, h, size);
  assert.equal(long(16, 16), size);
  // A key of the Desert Shooter pack: 16 x 10 in its 16 x 16 tile.
  assert.ok(long(16, 10) > size && long(16, 10) <= size * anim.PICKUP_MAX_LONG);
  assert.ok(short(16, 10) > (size * 10) / 16);
  // A thin bar: the longest side is capped, the short side is raised as far as the cap allows.
  assert.ok(Math.abs(long(16, 3) - size * anim.PICKUP_MAX_LONG) < 1e-9);
  assert.ok(short(16, 3) > (size * 3) / 16);
  // Upright objects are treated like flat ones.
  assert.ok(Math.abs(long(10, 16) - long(16, 10)) < 1e-9);
  // Degenerate sizes do not blow up.
  assert.equal(anim.pickupScale(0, 0, size), 1);
  assert.equal(anim.pickupScale(10, 0, size), size / 10);
});

test('fitPickupBody (GB-121): the body follows the visible pixels, with a forgiving minimum', () => {
  const calls = {};
  const sprite = {
    width: 64,
    height: 64,
    body: {
      setSize: (w, h, c) => Object.assign(calls, { w, h, c }),
      setOffset: (x, y) => Object.assign(calls, { x, y }),
    },
  };
  // A 16 x 16 coin in the middle of a 64 x 64 tile, scale 1.5 (24 px on screen).
  anim.fitPickupBody(sprite, { x: 24, y: 24, w: 16, h: 16 }, 24, 1.5);
  assert.deepEqual(calls, { w: 16, h: 16, c: false, x: 24, y: 24 });
  // A tiny drawing: the body keeps a minimum side (0.8 * size on screen), centred on the drawing.
  anim.fitPickupBody(sprite, { x: 30, y: 30, w: 4, h: 4 }, 24, 1);
  assert.ok(Math.abs(calls.w - 19.2) < 1e-9);
  assert.ok(Math.abs(calls.x - (32 - 9.6)) < 1e-9);
  // Never bigger than the frame; no body or no box leaves things alone.
  anim.fitPickupBody(sprite, { x: 0, y: 0, w: 64, h: 64 }, 24, 0.2);
  assert.equal(calls.w, 64);
  assert.doesNotThrow(() => anim.fitPickupBody({ width: 1, height: 1 }, null, 24, 1));
});
