// The hero chosen by the child, read from the `hero` slot of assets.json (GB-002).
// Games import it from /vendor/gb-hero.js. It only describes the hero and picks the picture to
// show: each template draws it with its own engine (Phaser, canvas 2D, three.js).
//
// 2D slot value: { url, frames: { idle: [url], walk: [url...], jump: [url], hurt: [url] },
//   rects?: { idle: [{x, y, w, h}], walk: [...] }, keyColor?: '#rrggbb',
//   facing: 'side' | 'rotate' | 'rotate-up' | 'front', pixelArt?: boolean }. A drawing sent by the child has
//   only `url` (a single picture). 3D: `url` is a .glb / .gltf model.
//   Characters of packs that only ship sheets (GB-064) have `rects`: each frame url is then the
//   sheet and `rects[anim][i]` the part of it to show. `loadHeroTextures` (Phaser) and
//   `loadHeroImages` (canvas) cut every rectangle into a picture of its own (no pixel of the
//   neighbouring tiles can bleed in) and make `keyColor`, the opaque background of the sheet,
//   transparent: games never draw `url` as it is.
//   facing: side   = drawn in profile, facing right (mirror it to go left);
//           rotate = seen from above, facing right (turn it toward the walking direction);
//           rotate-up = seen from above, nose pointing up (ships; a quarter turn further);
//           front  = facing the viewer (mirror it, let it bob).

import { canCutSheets, cutSheetCell } from './gb-anim.js';

const IMAGE_URL = /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i;
const MODEL_URL = /\.(glb|gltf)(\?.*)?$/i;

/** Animation names in the order they are looked up. */
export const HERO_ANIMATIONS = ['idle', 'walk', 'jump', 'hurt'];

/**
 * Normalise the `hero` slot. Returns null when the slot is empty or unusable.
 * @param {Record<string, any>} slots content of assets.json (`slots`)
 * @returns {{kind: 'sprite'|'model', url: string, facing: string, pixelArt: boolean,
 *   frames: Record<string, string[]>, rects: Record<string, {x:number,y:number,w:number,h:number}[]>,
 *   keyColor: string|null, name: {fr?: string, en?: string}|null}|null}
 */
export function readHero(slots) {
  const slot = slots?.hero;
  const url = slot?.url;
  if (typeof url !== 'string') return null;
  const base = {
    url,
    facing: ['side', 'rotate', 'rotate-up', 'front'].includes(slot.facing) ? slot.facing : 'front',
    pixelArt: slot.pixelArt === true,
    name: slot.name ?? null,
  };
  if (MODEL_URL.test(url)) return { ...base, kind: 'model', frames: {}, rects: {}, keyColor: null };
  if (!IMAGE_URL.test(url)) return null;
  const frames = {};
  const rects = {};
  for (const anim of HERO_ANIMATIONS) {
    const list = slot.frames?.[anim];
    if (Array.isArray(list)) {
      const urls = list.filter((u) => typeof u === 'string' && IMAGE_URL.test(u));
      if (urls.length) frames[anim] = urls;
      const cuts = slot.rects?.[anim];
      if (urls.length && urls.length === list.length && Array.isArray(cuts)) {
        const valid = cuts.length === urls.length && cuts.every(isRect);
        if (valid) rects[anim] = cuts.map(({ x, y, w, h }) => ({ x, y, w, h }));
      }
    }
  }
  if (!frames.idle) {
    frames.idle = [url];
    const own = slot.previewRect ?? slot.rects?.idle?.[0];
    if (isRect(own)) rects.idle = [{ x: own.x, y: own.y, w: own.w, h: own.h }];
  }
  const keyColor = /^#[0-9a-f]{6}$/i.test(slot.keyColor ?? '') ? slot.keyColor : null;
  return { ...base, kind: 'sprite', frames, rects, keyColor };
}

const isRect = (r) =>
  !!r &&
  [r.x, r.y, r.w, r.h].every((n) => Number.isInteger(n)) &&
  r.w > 0 &&
  r.h > 0 &&
  r.x >= 0 &&
  r.y >= 0;

/** Texture key of one frame, e.g. `art_hero_walk_1`. */
export const heroFrameKey = (anim, index, prefix = 'art_hero') => `${prefix}_${anim}_${index}`;

/**
 * Every picture of the hero, as [{ key, url, rect? }]. `rect` ({ x, y, w, h }) says the frame is a
 * part of the picture at `url` (a sheet, GB-064). Phaser games call {@link loadHeroTextures}.
 */
export function heroTextures(hero, prefix = 'art_hero') {
  if (!hero || hero.kind !== 'sprite') return [];
  const out = [];
  for (const anim of HERO_ANIMATIONS) {
    (hero.frames[anim] ?? []).forEach((url, i) => {
      const rect = hero.rects?.[anim]?.[i];
      out.push({ key: heroFrameKey(anim, i, prefix), url, ...(rect ? { rect } : {}) });
    });
  }
  return out;
}

/**
 * Queues the pictures of the hero in the loader of a Phaser scene (call it in `preload()`): whole
 * pictures with `load.image`, and for the rectangles of a sheet the sheet is loaded once, then
 * each rectangle becomes a texture of its own under the usual key (`heroFrameKey`), background
 * made transparent. Frames are used exactly as before: `this.textures.exists(heroFrameKey(...))`,
 * `sprite.setTexture(heroFrameKey(...))`.
 */
export function loadHeroTextures(scene, hero, prefix = 'art_hero') {
  const sheets = new Map();
  const cuts = [];
  for (const { key, url, rect } of heroTextures(hero, prefix)) {
    if (!rect || !canCutSheets()) {
      scene.load.image(key, url);
      continue;
    }
    let sheetKey = sheets.get(url);
    if (!sheetKey) {
      sheetKey = `${prefix}_sheet_${sheets.size}`;
      sheets.set(url, sheetKey);
      scene.load.image(sheetKey, url);
    }
    cuts.push({ key, sheetKey, rect });
  }
  if (!cuts.length) return;
  scene.load.once('complete', () => {
    for (const { key, sheetKey, rect } of cuts) {
      if (scene.textures.exists(key) || !scene.textures.exists(sheetKey)) continue;
      const canvas = cutSheetCell(
        scene.textures.get(sheetKey).getSourceImage(),
        rect,
        hero.keyColor ?? undefined,
      );
      if (canvas) scene.textures.addCanvas(key, canvas);
    }
  });
}

/** Frame index of `n` frames spread over a progress of 0..1 (clamped). */
function spanIndex(progress, n) {
  const p = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  return Math.min(n - 1, Math.floor(p * n));
}

/**
 * Which animation and frame to show.
 * @param {{ frames: Record<string, string[]> }} hero
 * @param {{ moving?: boolean, airborne?: boolean, hurt?: boolean, clock?: number,
 *   vy?: number, jumpSpeed?: number, airTime?: number, hurtProgress?: number }} state
 *   `clock` grows while the hero walks (one unit = one walk frame). Jump: with `vy` (vertical
 *   speed, negative = up) and `jumpSpeed` (launch speed) the frame follows the speed (first frame
 *   going up at full speed, last one falling at the same speed); otherwise it follows `airTime`
 *   (seconds in the air, 0.1 s per frame). Hurt: `hurtProgress` (0..1 over the hit) picks the frame.
 * @returns {{ anim: string, index: number }}
 */
export function pickHeroFrame(hero, state = {}) {
  const has = (anim) => (hero.frames[anim]?.length ?? 0) > 0;
  if (state.hurt && has('hurt')) {
    return { anim: 'hurt', index: spanIndex(state.hurtProgress ?? 0, hero.frames.hurt.length) };
  }
  if (state.airborne && has('jump')) {
    const n = hero.frames.jump.length;
    if (Number.isFinite(state.vy) && state.jumpSpeed > 0) {
      return { anim: 'jump', index: spanIndex((state.vy / state.jumpSpeed + 1) / 2, n) };
    }
    return {
      anim: 'jump',
      index: Math.min(n - 1, Math.max(0, Math.floor((state.airTime ?? 0) * 10))),
    };
  }
  if (state.moving && has('walk')) {
    return { anim: 'walk', index: Math.floor(state.clock ?? 0) % hero.frames.walk.length };
  }
  return { anim: 'idle', index: 0 };
}

/**
 * Load every picture of a 2D hero as images drawable with `drawImage` (canvas games): an
 * HTMLImageElement, or for the rectangles of a sheet (GB-064) a canvas holding just that part with
 * the background made transparent. Both have `width` and `height`. Missing ones are skipped.
 */
export async function loadHeroImages(hero) {
  const images = {};
  if (!hero || hero.kind !== 'sprite') return images;
  const sheets = new Map();
  const sheet = (url) => {
    if (!sheets.has(url)) {
      sheets.set(
        url,
        new Promise((resolve) => {
          const img = new Image();
          // Needed to read the pixels of the sheet in a sandboxed (opaque origin) game, see gb-anim.js.
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = url;
        }),
      );
    }
    return sheets.get(url);
  };
  await Promise.all(
    HERO_ANIMATIONS.flatMap((anim) =>
      (hero.frames[anim] ?? []).map(async (url, i) => {
        const img = await sheet(url);
        if (!img) return;
        const rect = hero.rects?.[anim]?.[i];
        const picture =
          rect && canCutSheets() ? cutSheetCell(img, rect, hero.keyColor ?? undefined) : img;
        if (picture) (images[anim] ??= [])[i] = picture;
      }),
    ),
  );
  if (!images.idle?.[0]) return {};
  return images;
}

/** The image of {@link pickHeroFrame} among those of {@link loadHeroImages}. */
export function heroImageFor(images, hero, state) {
  const { anim, index } = pickHeroFrame(hero, state);
  return images[anim]?.[index] ?? images.idle?.[0] ?? null;
}
