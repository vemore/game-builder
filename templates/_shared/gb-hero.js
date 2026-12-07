// The hero chosen by the child, read from the `hero` slot of assets.json (GB-002).
// Games import it from /vendor/gb-hero.js. It only describes the hero and picks the picture to
// show: each template draws it with its own engine (Phaser, canvas 2D, three.js).
//
// 2D slot value: { url, frames: { idle: [url], walk: [url...], jump: [url], hurt: [url] },
//   facing: 'side' | 'rotate' | 'front', pixelArt?: boolean }. A drawing sent by the child has
//   only `url` (a single picture). 3D: `url` is a .glb / .gltf model.
//   facing: side   = drawn in profile, facing right (mirror it to go left);
//           rotate = seen from above, facing right (turn it toward the walking direction);
//           front  = facing the viewer (mirror it, let it bob).

const IMAGE_URL = /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i;
const MODEL_URL = /\.(glb|gltf)(\?.*)?$/i;

/** Animation names in the order they are looked up. */
export const HERO_ANIMATIONS = ['idle', 'walk', 'jump', 'hurt'];

/**
 * Normalise the `hero` slot. Returns null when the slot is empty or unusable.
 * @param {Record<string, any>} slots content of assets.json (`slots`)
 * @returns {{kind: 'sprite'|'model', url: string, facing: string, pixelArt: boolean,
 *   frames: Record<string, string[]>, name: {fr?: string, en?: string}|null}|null}
 */
export function readHero(slots) {
  const slot = slots?.hero;
  const url = slot?.url;
  if (typeof url !== 'string') return null;
  const base = {
    url,
    facing: ['side', 'rotate', 'front'].includes(slot.facing) ? slot.facing : 'front',
    pixelArt: slot.pixelArt === true,
    name: slot.name ?? null,
  };
  if (MODEL_URL.test(url)) return { ...base, kind: 'model', frames: {} };
  if (!IMAGE_URL.test(url)) return null;
  const frames = {};
  for (const anim of HERO_ANIMATIONS) {
    const list = slot.frames?.[anim];
    if (Array.isArray(list)) {
      const urls = list.filter((u) => typeof u === 'string' && IMAGE_URL.test(u));
      if (urls.length) frames[anim] = urls;
    }
  }
  if (!frames.idle) frames.idle = [url];
  return { ...base, kind: 'sprite', frames };
}

/** Texture key of one frame, e.g. `art_hero_walk_1`. */
export const heroFrameKey = (anim, index, prefix = 'art_hero') => `${prefix}_${anim}_${index}`;

/** Every picture to load, as [{ key, url }] (for `this.load.image(key, url)` in Phaser). */
export function heroTextures(hero, prefix = 'art_hero') {
  if (!hero || hero.kind !== 'sprite') return [];
  const out = [];
  for (const anim of HERO_ANIMATIONS) {
    (hero.frames[anim] ?? []).forEach((url, i) =>
      out.push({ key: heroFrameKey(anim, i, prefix), url }),
    );
  }
  return out;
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

/** Load every picture of a 2D hero as HTMLImageElements (canvas games). Missing ones are skipped. */
export async function loadHeroImages(hero) {
  const images = {};
  if (!hero || hero.kind !== 'sprite') return images;
  await Promise.all(
    HERO_ANIMATIONS.flatMap((anim) =>
      (hero.frames[anim] ?? []).map(
        (url, i) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              (images[anim] ??= [])[i] = img;
              resolve();
            };
            img.onerror = () => resolve();
            img.src = url;
          }),
      ),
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
