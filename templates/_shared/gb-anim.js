// Plays the animations of the asset packs (GB-022 step C). Games import it from
// /vendor/gb-anim.js. An animation is an entry of `data/assets/animations.json` (see
// docs/CONTRACTS.md I.2), as returned by `GET /api/animations` and by the `get_animation` tool:
//
//   { id, fps, loop, width, height, keyColor?, frames: [{ path, x?, y?, w?, h?, ox?, oy? }] }
//
// `path` is relative to /assets/. A frame with x / y / w / h is a rectangle of a bigger picture
// (an atlas or a sheet); the others are pictures of their own. Frames of different sizes are
// bottom-centred in `width` x `height`, so they do not jitter. `ox` / `oy` place a trimmed
// rectangle inside the untrimmed frame. In a browser every rectangle is cut into a canvas of its
// own (GB-064: no pixel of the neighbouring tiles can bleed in, whatever the scale), and
// `keyColor` (`#rrggbb`), the opaque background of a sheet, is made transparent while cutting. A
// one-frame animation is a still picture cut out of a sheet.
//
//   Phaser:  preload() { loadAnimation(this, anim, 'bee'); }
//            create()  { this.add.sprite(x, y, textureOf(anim), firstFrame(anim)).setOrigin(0.5, 1).play('bee'); }
//   Canvas:  const loaded = await loadAnimationFrames(anim);
//            drawAnimationFrame(ctx, loaded, performance.now(), x, y, w, h);

/** URL of a picture of the packs (spaces and other characters of the path are escaped). */
export function animationUrl(path) {
  return `/assets/${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** Index of the frame shown `timeMs` after the start. A non-looping animation stays on its last frame. */
export function frameIndexAt(anim, timeMs) {
  const n = anim.frames.length;
  if (n <= 1) return 0;
  const step = Math.floor((Math.max(0, timeMs) / 1000) * (anim.fps || 8));
  return anim.loop === false ? Math.min(step, n - 1) : step % n;
}

/** Distinct pictures of an animation, in first-use order. */
export function animationPictures(anim) {
  return [...new Set(anim.frames.map((f) => f.path))];
}

/** Texture key of a picture (shared by every animation that uses it). */
export function pictureKey(path) {
  return `gbanim_${path.replace(/[^A-Za-z0-9]+/g, '_')}`;
}

/** Every picture to load, as [{ key, url }] (Phaser keys or any other loader). */
export function animationTextureKeys(anim) {
  return animationPictures(anim).map((path) => ({
    key: pictureKey(path),
    url: animationUrl(path),
  }));
}

// ---------------------------------------------------------------------------------------------
// Rectangles of sheets (GB-064)
// ---------------------------------------------------------------------------------------------

/** `#rrggbb` as [r, g, b], or null. */
export function parseKeyColor(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '');
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}

/** Makes every pixel of exactly the `key` colour ([r, g, b]) transparent (RGBA data, in place). */
export function keyOutPixels(data, key) {
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === key[0] && data[i + 1] === key[1] && data[i + 2] === key[2]) data[i + 3] = 0;
  }
}

/** True when this environment can cut rectangles into canvases (a browser). */
export function canCutSheets() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

/**
 * Cuts the rectangle `rect` ({ x, y, w, h }) of a loaded picture into a canvas of its own and makes
 * `keyColor` transparent. `into` ({ width, height, ox, oy }) puts the rectangle at (ox, oy) of a
 * bigger canvas (a trimmed atlas frame). Returns null when no 2D context is available.
 */
export function cutSheetCell(source, rect, keyColor, into) {
  const canvas = document.createElement('canvas');
  canvas.width = into?.width ?? rect.w;
  canvas.height = into?.height ?? rect.h;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.imageSmoothingEnabled = false;
  g.drawImage(source, rect.x, rect.y, rect.w, rect.h, into?.ox ?? 0, into?.oy ?? 0, rect.w, rect.h);
  const key = parseKeyColor(keyColor);
  if (key) {
    try {
      const pixels = g.getImageData(0, 0, canvas.width, canvas.height);
      keyOutPixels(pixels.data, key);
      g.putImageData(pixels, 0, 0);
    } catch {
      // Tainted canvas (picture loaded without CORS): show the cell with its background rather
      // than break the whole game.
    }
  }
  return canvas;
}

/** The size of the canvas of a frame: its rectangle, or the whole animation box when it is trimmed. */
function cellBox(anim, frame) {
  return frame.ox !== undefined && frame.oy !== undefined
    ? { width: anim.width, height: anim.height, ox: frame.ox, oy: frame.oy }
    : undefined;
}

/** Texture key of the canvas holding one rectangle of a picture (Phaser). */
export function cellKey(frame, anim) {
  const trim = frame.ox !== undefined && frame.oy !== undefined ? `_t${frame.ox}_${frame.oy}` : '';
  return `${pictureKey(frame.path)}__${frameName(frame)}${trim}${anim?.keyColor ? `_k${anim.keyColor.slice(1)}` : ''}`;
}

/** True when the frame of this animation is played from a canvas of its own. */
const isCell = (frame) => !!frame.w && canCutSheets();

/** Name of one frame of a Phaser texture: the rectangle, or `__BASE` for a whole picture. */
export function frameName(frame) {
  return frame.w ? `r_${frame.x}_${frame.y}_${frame.w}_${frame.h}` : '__BASE';
}

/**
 * Where a frame goes: the frame is bottom-centred in the animation's `width` x `height` (or placed
 * by `ox` / `oy` when trimmed), which is scaled to fit the box and bottom-centred in it.
 * `frame` is { w, h } (the size of the rectangle or of the picture).
 * @returns {{ dx: number, dy: number, dw: number, dh: number, scale: number }}
 */
export function frameLayout(anim, frame, box) {
  const scale = Math.min(box.w / anim.width, box.h / anim.height);
  const ox = frame.ox ?? Math.floor((anim.width - frame.w) / 2);
  const oy = frame.oy ?? anim.height - frame.h;
  const left = box.x + (box.w - anim.width * scale) / 2;
  const top = box.y + box.h - anim.height * scale;
  return {
    dx: left + ox * scale,
    dy: top + oy * scale,
    dw: frame.w * scale,
    dh: frame.h * scale,
    scale,
  };
}

// ---------------------------------------------------------------------------------------------
// Phaser
// ---------------------------------------------------------------------------------------------

/** Texture key of the first picture of an animation (for `this.add.sprite(x, y, key)`). */
export function textureOf(anim) {
  const first = anim.frames[0];
  return isCell(first) ? cellKey(first, anim) : pictureKey(first.path);
}

/** Frame name to give with {@link textureOf}: `this.add.sprite(x, y, textureOf(a), firstFrame(a))`. */
export function firstFrame(anim) {
  return isCell(anim.frames[0]) ? '__BASE' : frameName(anim.frames[0]);
}

/**
 * Creates the Phaser animation `key` once its pictures are loaded: adds the rectangles as frames
 * of their texture and registers `scene.anims` with the animation's `fps` and `loop`. Does nothing
 * when the animation exists already or a picture failed to load.
 */
export function buildAnimation(scene, anim, key) {
  if (scene.anims.exists(key)) return false;
  const frames = [];
  for (const f of anim.frames) {
    const texKey = pictureKey(f.path);
    if (!scene.textures.exists(texKey)) return false;
    const texture = scene.textures.get(texKey);
    if (isCell(f)) {
      // A rectangle of a sheet gets a texture of its own: nothing of its neighbours can bleed in.
      const cell = cellKey(f, anim);
      if (!scene.textures.exists(cell)) {
        const canvas = cutSheetCell(texture.getSourceImage(), f, anim.keyColor, cellBox(anim, f));
        if (!canvas) return false;
        scene.textures.addCanvas(cell, canvas);
      }
      frames.push({ key: cell, frame: '__BASE' });
      continue;
    }
    const name = frameName(f);
    if (f.w && !texture.has(name)) {
      const added = texture.add(name, 0, f.x, f.y, f.w, f.h);
      if (added && f.ox !== undefined && f.oy !== undefined) {
        added.setTrim(anim.width, anim.height, f.ox, f.oy, f.w, f.h);
      }
    }
    frames.push({ key: texKey, frame: name });
  }
  // One picture cut from a sheet: the texture is all there is to build, nothing to play.
  if (frames.length < 2 && isCell(anim.frames[0])) return true;
  scene.anims.create({
    key,
    frames,
    frameRate: anim.fps || 8,
    repeat: anim.loop === false ? 0 : -1,
  });
  return true;
}

/**
 * Loads the pictures of an animation (each picture once) and creates the Phaser animation `key`
 * when they are there. Call it in `preload()`; elsewhere pass `{ start: true }` to start the loader.
 * The sprite shows `textureOf(anim)` and plays `key`.
 */
export function loadAnimation(scene, anim, key, options = {}) {
  let queued = false;
  for (const { key: texKey, url } of animationTextureKeys(anim)) {
    if (scene.textures.exists(texKey)) continue;
    scene.load.image(texKey, url);
    queued = true;
  }
  if (!queued) {
    buildAnimation(scene, anim, key);
    return;
  }
  scene.load.once('complete', () => buildAnimation(scene, anim, key));
  if (options.start) scene.load.start();
}

const decoded = (url) => {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
};

/**
 * True when `url` (the still picture of an art slot) is the first picture of `anim`: the slot
 * does not need its own download, see {@link aliasStillPicture}.
 */
export function stillIsFirstPicture(anim, url) {
  return (
    !!anim && !!anim.frames?.length && decoded(animationUrl(anim.frames[0].path)) === decoded(url)
  );
}

/**
 * Makes texture `key` (the still picture of a slot) share the decoded first picture of `anim`
 * instead of loading it a second time. Call it in `create()` after {@link loadAnimation}.
 * @returns {boolean} true when the texture exists afterwards
 */
export function aliasStillPicture(scene, anim, key) {
  if (scene.textures.exists(key)) return true;
  if (isCell(anim.frames[0])) {
    // The still picture of a sheet slot is its first rectangle, cut out (see buildAnimation).
    const cell = cellKey(anim.frames[0], anim);
    if (!scene.textures.exists(cell)) return false;
    scene.textures.addCanvas(key, scene.textures.get(cell).getSourceImage());
    return true;
  }
  const source = scene.textures.exists(pictureKey(anim.frames[0].path))
    ? scene.textures.get(pictureKey(anim.frames[0].path))
    : null;
  if (!source) return false;
  scene.textures.addImage(key, source.getSourceImage());
  return true;
}

// ---------------------------------------------------------------------------------------------
// Pictures without animation (GB-053)
// ---------------------------------------------------------------------------------------------

/** Largest tilt (degrees) of the rocking of a lone picture. */
export const WOBBLE_DEGREES = 7;

/**
 * Tilt (degrees) that makes a lone picture rock gently, like a toy: apply it with
 * `sprite.setAngle(...)` on a sprite whose origin is at its feet. Pure and cheap, call it every
 * frame. `speed` scales the pace (1 is about 2 rocks per second), `phase` (radians) keeps several
 * sprites from rocking in step. Only the angle changes: a physics body does not rotate, so the
 * collisions are untouched (a scale change would resize the body).
 */
export function wobbleAngle(timeMs, phase = 0, speed = 1) {
  return Math.sin((timeMs / 1000) * Math.PI * 4 * speed + phase) * WOBBLE_DEGREES;
}

/** True when the player asked the system for less motion: the games then keep the picture still. */
export function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// ---------------------------------------------------------------------------------------------
// Size of pickups (coins, gems, keys...) (GB-104)
// ---------------------------------------------------------------------------------------------

/** A pickup never gets a shorter side than this share of its nominal size. */
export const PICKUP_MIN_SHORT = 0.6;
/** A pickup never gets a longer side than this share of its nominal size. */
export const PICKUP_MAX_LONG = 1.6;

/**
 * Scale that gives a pickup its display size. `w` x `h` is the size of what is actually drawn
 * (see {@link contentBounds}), `size` the nominal size of a round coin. The scale follows the
 * longest side, not the width: a round coin ends up `size` wide; an elongated object (a key, a
 * bar, a potion) is made larger than that, so that its short side stays readable: the longest side
 * grows with the square root of its aspect ratio, up to PICKUP_MAX_LONG * `size`, and the short
 * side is at least PICKUP_MIN_SHORT * `size` as far as that cap allows.
 */
export function pickupScale(w, h, size, minShort = PICKUP_MIN_SHORT, maxLong = PICKUP_MAX_LONG) {
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  if (!(long > 0) || !(short > 0)) return long > 0 ? size / long : 1;
  const wanted = size * Math.min(maxLong, Math.sqrt(long / short));
  let scale = wanted / long;
  if (short * scale < minShort * size)
    scale = Math.min((minShort * size) / short, (maxLong * size) / long);
  return scale;
}

const boundsCache = new Map();

/**
 * Bounding box ({ x, y, w, h }, in pixels of the untrimmed frame) of the visible pixels of one
 * frame of a Phaser texture: many tiles draw a small object in the middle of a bigger cell.
 * Null when the frame cannot be read (no canvas, tainted picture) or is empty.
 */
export function contentBounds(scene, key, frameName = '__BASE') {
  const id = `${key}|${frameName}`;
  if (boundsCache.has(id)) return boundsCache.get(id);
  let box = null;
  try {
    const frame = scene.textures.get(key).get(frameName);
    const source = frame.source.image;
    const canvas = document.createElement('canvas');
    canvas.width = frame.realWidth;
    canvas.height = frame.realHeight;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(
      source,
      frame.cutX,
      frame.cutY,
      frame.cutWidth,
      frame.cutHeight,
      frame.x || 0,
      frame.y || 0,
      frame.cutWidth,
      frame.cutHeight,
    );
    const px = g.getImageData(0, 0, canvas.width, canvas.height).data;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        if (px[(y * canvas.width + x) * 4 + 3] <= 8) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 >= 0) box = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  } catch {
    box = null;
  }
  boundsCache.set(id, box);
  return box;
}

/** Union of the content boxes of the frames of the Phaser animation `animKey` (or null). */
function animationBounds(scene, animKey) {
  const anim = animKey && scene.anims.exists(animKey) ? scene.anims.get(animKey) : null;
  let union = null;
  for (const f of anim?.frames ?? []) {
    const box = contentBounds(scene, f.textureKey, f.textureFrame);
    if (!box) continue;
    union = union
      ? {
          x: Math.min(union.x, box.x),
          y: Math.min(union.y, box.y),
          w: Math.max(union.x + union.w, box.x + box.w) - Math.min(union.x, box.x),
          h: Math.max(union.y + union.h, box.y + box.h) - Math.min(union.y, box.y),
        }
      : box;
  }
  return union;
}

/**
 * Sizes a pickup sprite (a coin, a gem, a key) from what its picture really shows, see
 * {@link pickupScale}. `animKey` is the Phaser animation the sprite plays, if any: its frames
 * are measured together so the size does not change while it plays. Returns the scale.
 */
export function fitPickup(scene, sprite, size, animKey) {
  const box =
    animationBounds(scene, animKey) ?? contentBounds(scene, sprite.texture.key, sprite.frame.name);
  const scale = box
    ? pickupScale(box.w, box.h, size)
    : size / Math.max(sprite.width, sprite.height);
  sprite.setScale(scale);
  fitPickupBody(sprite, box, size, scale);
  return scale;
}

/** Smallest side of a pickup body, as a fraction of its nominal size (stays forgiving). */
const PICKUP_BODY_MIN = 0.8;

/**
 * GB-121: the arcade body of a pickup follows what the picture shows (`box`, in frame pixels),
 * not the whole frame, with a minimum side so a tiny drawing stays easy to catch.
 */
export function fitPickupBody(sprite, box, size, scale) {
  const body = sprite.body;
  if (!box || !body || !(scale > 0)) return;
  const min = (PICKUP_BODY_MIN * size) / scale;
  const w = Math.min(sprite.width, Math.max(box.w, min));
  const h = Math.min(sprite.height, Math.max(box.h, min));
  body.setSize(w, h, false);
  body.setOffset(box.x + box.w / 2 - w / 2, box.y + box.h / 2 - h / 2);
}

// ---------------------------------------------------------------------------------------------
// Canvas 2D
// ---------------------------------------------------------------------------------------------

/**
 * Loads the pictures of an animation as HTMLImageElements (each one once).
 * @returns {Promise<{ anim: object, frames: { img: HTMLImageElement, x: number, y: number,
 *   w: number, h: number, ox?: number, oy?: number }[] } | null>} null when a picture is missing
 */
export async function loadAnimationFrames(anim) {
  const images = new Map();
  await Promise.all(
    animationPictures(anim).map(
      (path) =>
        new Promise((resolve) => {
          const img = new Image();
          // Games run in a sandboxed document (opaque origin): without CORS the canvas that cuts
          // and keys the sheet is tainted and getImageData throws. Library files send CORS headers.
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            images.set(path, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = animationUrl(path);
        }),
    ),
  );
  const frames = [];
  for (const f of anim.frames) {
    const img = images.get(f.path);
    if (!img) return null;
    if (isCell(f)) {
      // Cut into a canvas of its own (GB-064): no neighbour, background made transparent.
      const cell = cutSheetCell(img, f, anim.keyColor);
      if (!cell) return null;
      frames.push({
        img: cell,
        x: 0,
        y: 0,
        w: f.w,
        h: f.h,
        ...(f.ox !== undefined ? { ox: f.ox, oy: f.oy } : {}),
      });
      continue;
    }
    frames.push({
      img,
      x: f.x ?? 0,
      y: f.y ?? 0,
      w: f.w ?? img.naturalWidth,
      h: f.h ?? img.naturalHeight,
      ...(f.ox !== undefined ? { ox: f.ox, oy: f.oy } : {}),
    });
  }
  return { anim, frames };
}

/**
 * Draws the frame of `loaded` (see {@link loadAnimationFrames}) shown `timeMs` after the start in
 * the box x, y, w, h (bottom-centred). Set `ctx.imageSmoothingEnabled = false` for pixel art.
 * @returns {number} the index of the frame that was drawn
 */
export function drawAnimationFrame(ctx, loaded, timeMs, x, y, w, h) {
  const index = frameIndexAt(loaded.anim, timeMs);
  const f = loaded.frames[index];
  if (!f) return index;
  const { dx, dy, dw, dh } = frameLayout(loaded.anim, f, { x, y, w, h });
  ctx.drawImage(f.img, f.x, f.y, f.w, f.h, dx, dy, dw, dh);
  return index;
}
