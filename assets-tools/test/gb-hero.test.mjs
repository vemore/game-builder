import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const { pickHeroFrame, readHero, heroTextures, loadHeroTextures, loadHeroImages, heroFrameKey } =
  await import(
    pathToFileURL(resolve(import.meta.dirname, '../../templates/_shared/gb-hero.js')).href
  );

const list = (n) => Array.from({ length: n }, (_, i) => `f${i}.png`);
const hero = { frames: { idle: list(1), walk: list(4), jump: list(5), hurt: list(4) } };

test('jump frame follows the vertical speed: up, peak, down', () => {
  const at = (vy) => pickHeroFrame(hero, { airborne: true, vy, jumpSpeed: 500 });
  assert.deepEqual(at(-500), { anim: 'jump', index: 0 });
  assert.equal(at(0).index, 2);
  assert.equal(at(500).index, 4);
  assert.equal(at(-5000).index, 0);
  assert.equal(at(5000).index, 4);
});

test('jump frame falls back to the air time, clamped to the last frame', () => {
  const at = (airTime) => pickHeroFrame(hero, { airborne: true, airTime }).index;
  assert.equal(at(0), 0);
  assert.equal(at(0.25), 2);
  assert.equal(at(9), 4);
});

test('hurt frames play over the hit and win over the jump', () => {
  const at = (hurtProgress) => pickHeroFrame(hero, { hurt: true, airborne: true, hurtProgress });
  assert.deepEqual(at(0), { anim: 'hurt', index: 0 });
  assert.equal(at(0.5).index, 2);
  assert.equal(at(1).index, 3);
  assert.equal(pickHeroFrame(hero, { hurt: true }).index, 0);
});

test('single-picture animations and missing animations behave as before', () => {
  const one = { frames: { idle: list(1), jump: list(1), hurt: list(1) } };
  assert.deepEqual(pickHeroFrame(one, { airborne: true, vy: -100, jumpSpeed: 500 }), {
    anim: 'jump',
    index: 0,
  });
  assert.equal(pickHeroFrame(one, { hurt: true, hurtProgress: 0.9 }).index, 0);
  assert.equal(pickHeroFrame({ frames: { idle: list(1) } }, { airborne: true }).anim, 'idle');
});

// Rectangles of sheets (GB-064)

const SHEET = '/assets/kenney-platformer-art-pixel-redux/spritesheet.png';
const rect = (x) => ({ x, y: 2, w: 17, h: 21 });
const sheetSlot = {
  url: SHEET,
  facing: 'front',
  pixelArt: true,
  previewRect: rect(441),
  keyColor: '#5e81a2',
  frames: { idle: [SHEET], walk: [SHEET, SHEET], hurt: [SHEET] },
  rects: { idle: [rect(441)], walk: [rect(441), rect(464)], hurt: [rect(533)] },
};

test('readHero keeps the rectangles of a hero cut from a sheet', () => {
  const hero = readHero({ hero: sheetSlot });
  assert.deepEqual(hero.rects.walk, [rect(441), rect(464)]);
  assert.equal(hero.keyColor, '#5e81a2');
  assert.deepEqual(
    heroTextures(hero).map((t) => [t.key, t.rect?.x]),
    [
      ['art_hero_idle_0', 441],
      ['art_hero_walk_0', 441],
      ['art_hero_walk_1', 464],
      ['art_hero_hurt_0', 533],
    ],
  );
  // Rectangles that do not match the frames are dropped (the frames then show the whole sheet).
  const bad = readHero({ hero: { ...sheetSlot, rects: { walk: [rect(441)] } } });
  assert.equal(bad.rects.walk, undefined);
  // A hero without frames of its own is its still picture, a part of a sheet when it says so.
  const still = readHero({ hero: { url: SHEET, previewRect: rect(441), keyColor: '#5e81a2' } });
  assert.deepEqual(still.rects.idle, [rect(441)]);
  // A plain hero has no rectangle and no key colour.
  const plain = readHero({ hero: { url: '/assets/p/hero.png' } });
  assert.deepEqual(plain.rects, {});
  assert.equal(plain.keyColor, null);
  assert.equal(readHero({ hero: { url: SHEET, keyColor: 'red' } }).keyColor, null);
});

test('loadHeroTextures loads a sheet once and cuts each rectangle into its own texture', () => {
  const textures = new Map();
  const loaded = [];
  let onComplete;
  const scene = {
    load: {
      image: (key, url) => {
        loaded.push([key, url]);
        textures.set(key, { getSourceImage: () => ({ sheet: key }) });
      },
      once: (event, fn) => event === 'complete' && (onComplete = fn),
    },
    textures: {
      exists: (k) => textures.has(k),
      get: (k) => textures.get(k),
      addCanvas: (k, canvas) => textures.set(k, { getSourceImage: () => canvas }),
    },
  };
  const calls = [];
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: (...a) => calls.push(a),
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
        putImageData: () => {},
      }),
    }),
  };
  try {
    loadHeroTextures(scene, readHero({ hero: sheetSlot }));
    assert.deepEqual(loaded, [['art_hero_sheet_0', SHEET]]); // one download for four frames
    onComplete();
    for (const key of [
      'art_hero_idle_0',
      'art_hero_walk_0',
      'art_hero_walk_1',
      'art_hero_hurt_0',
    ]) {
      assert.ok(textures.has(key), key);
    }
    assert.equal(textures.get(heroFrameKey('walk', 1)).getSourceImage().width, 17);
    assert.equal(calls.length, 4);
  } finally {
    delete globalThis.document;
  }
});

test('loadHeroTextures loads whole pictures one by one, as before', () => {
  const loaded = [];
  const scene = {
    load: { image: (k, u) => loaded.push([k, u]), once: () => assert.fail('no cut') },
  };
  loadHeroTextures(
    scene,
    readHero({
      hero: {
        url: '/assets/p/a.png',
        frames: { idle: ['/assets/p/a.png'], walk: ['/assets/p/b.png', '/assets/p/c.png'] },
      },
    }),
  );
  assert.deepEqual(
    loaded.map(([k]) => k),
    ['art_hero_idle_0', 'art_hero_walk_0', 'art_hero_walk_1'],
  );
});

test('loadHeroImages gives canvases for the rectangles of a sheet', async () => {
  const real = globalThis.Image;
  let downloads = 0;
  const modes = [];
  globalThis.Image = class {
    set src(v) {
      downloads++;
      modes.push(this.crossOrigin);
      queueMicrotask(() => this.onload());
    }
  };
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: () => {},
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
        putImageData: () => {},
      }),
    }),
  };
  try {
    const images = await loadHeroImages(readHero({ hero: sheetSlot }));
    assert.equal(downloads, 1);
    // Sandboxed games have an opaque origin: CORS is needed to read the pixels (keyColor).
    assert.deepEqual(modes, ['anonymous']);
    assert.equal(images.walk.length, 2);
    assert.deepEqual([images.idle[0].width, images.idle[0].height], [17, 21]);
  } finally {
    globalThis.Image = real;
    delete globalThis.document;
  }
});

// GB-065: ships drawn nose up

test('readHero keeps the facing rotate-up and falls back to front for an unknown one', () => {
  const slot = (facing) => ({ hero: { url: '/assets/p/ship.png', facing } });
  assert.equal(readHero(slot('rotate-up')).facing, 'rotate-up');
  assert.equal(readHero(slot('rotate')).facing, 'rotate');
  assert.equal(readHero(slot('sideways')).facing, 'front');
});
