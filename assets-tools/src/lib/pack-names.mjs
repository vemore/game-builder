// Name-based classification of an asset pack (GB-022, step A): style, themes, view, resolution,
// contents, role and usability, deduced from the curated sources.json entry (id, name, tags) and
// cheap features of the pack on disk (folder names, image sizes, model formats). Pure and
// offline: no network, no token. The vision pass of the server refines it later.

export const STYLE_DIMENSION = {
  'pixel-art': '2d',
  cartoon: '2d',
  'hand-drawn': '2d',
  'low-poly': '3d',
  'cartoon-3d': '3d',
};

/** Normalise text so that composed words become one token. */
function normalize(text) {
  return String(text)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/sci[-_ ]?fi/g, 'scifi')
    .replace(/top[-_ ]?down/g, 'topdown')
    .replace(/low[-_ ]?poly/g, 'lowpoly')
    .replace(/hand[-_ ]?drawn/g, 'handdrawn')
    .replace(/pixel[-_ ]?art/g, 'pixelart')
    .replace(/1[-_ ]?bit/g, 'onebit')
    .replace(/pico[-_ ]?8/g, 'pico')
    .replace(/power[-_ ]?ups?/g, 'powerups');
}

/** Lowercase words (letters only, at least 2 letters). */
export function words(text) {
  return normalize(text)
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 2);
}

// ---------------------------------------------------------------------------------------------
// Keyword tables
// ---------------------------------------------------------------------------------------------

const STYLE_WORDS = {
  'pixel-art': ['pixelart', 'pixel', 'onebit', 'pico', 'tiny', 'monochrome', 'dot'],
  'hand-drawn': ['handdrawn', 'sketch', 'scribble', 'doodle'],
  cartoon: ['cartoon', 'vector'],
};

/** Strong theme words (weight depends on the source) -> theme id. */
const THEME_WORDS = {
  forest: [
    'forest',
    'jungle',
    'woods',
    'woodland',
    'trees',
    'tree',
    'nature',
    'survival',
    'camp',
    'camping',
  ],
  grassland: ['grass', 'grassland', 'meadow', 'jumper'],
  dungeon: ['dungeon', 'dungeons', 'cave', 'caves', 'crypt', 'catacomb'],
  castle: ['castle', 'medieval', 'knight', 'kingdom', 'fortress', 'tower', 'defense'],
  town: ['town', 'village', 'houses', 'house', 'suburban', 'shop', 'interior', 'furniture'],
  city: ['city', 'urban', 'street', 'roads', 'commercial', 'buildings', 'skyscrapers', 'modern'],
  farm: ['farm', 'crops', 'barn'],
  space: ['space', 'shmup', 'spaceship', 'spaceships', 'planet', 'astronaut', 'galaxy'],
  ocean: ['ocean', 'sea', 'fish', 'underwater', 'boats', 'watercraft'],
  pirates: ['pirate', 'pirates'],
  desert: ['desert', 'sand', 'canyon'],
  winter: ['winter', 'snow', 'ice', 'christmas', 'holiday', 'xmas'],
  candy: ['candy', 'sweet', 'sweets', 'cake', 'cupcake'],
  industrial: ['industrial', 'factory', 'industry'],
  scifi: ['scifi', 'robot', 'robots', 'mech', 'cyber', 'futuristic'],
  spooky: ['spooky', 'graveyard', 'halloween', 'ghost', 'haunted'],
  food: ['food', 'kitchen', 'burger', 'fruit'],
  racing: ['racing', 'race', 'cars', 'track', 'skate'],
  animals: ['animals', 'animal', 'pets', 'pet', 'creatures', 'zoo'],
  abstract: ['abstract', 'shapes', 'blocks', 'block', 'prototype', 'voxel', 'bricks', 'brick'],
};

/** Weak theme words: only count with weight 1, whatever their source. */
const WEAK_THEME_WORDS = {
  grassland: ['platformer'],
  forest: [],
  castle: ['fantasy', 'battle'],
  ocean: ['ships'],
  racing: ['vehicles', 'car'],
  animals: ['monsters'],
  abstract: ['puzzle', 'marble', 'arcade', 'monochrome', 'onebit'],
  spooky: ['zombie', 'zombies'],
  scifi: ['laser', 'lasers'],
};

const CONTENT_WORDS = {
  characters: [
    'characters',
    'character',
    'players',
    'player',
    'heroes',
    'hero',
    'people',
    'humans',
    'human',
    'protagonists',
    'survivor',
    'soldier',
    'man',
    'woman',
  ],
  enemies: ['enemies', 'enemy', 'monsters', 'monster', 'zombie', 'zombies', 'robot'],
  tiles: ['tiles', 'tile', 'tilemap', 'tilesheet', 'tilesheets', 'tileset', 'ground', 'terrain'],
  items: ['items', 'item', 'coins', 'coin', 'gems', 'keys', 'pickups', 'powerups', 'bonus', 'food'],
  backgrounds: ['backgrounds', 'background', 'sky', 'skyboxes', 'skybox', 'parallax'],
  effects: ['particles', 'effects', 'explosion', 'splat', 'damage', 'lasers', 'lighting', 'emotes'],
  vehicles: ['cars', 'car', 'ships', 'ship', 'vehicles', 'spaceships', 'trains', 'boats'],
  props: ['environment', 'props', 'decor', 'furniture', 'scenery', 'buildings', 'level'],
  ui: ['hud', 'buttons', 'panels', 'ui', 'interface', 'controls'],
};

const SUPPORT_TAGS = new Set([
  'effects',
  'emotes',
  'icons',
  'lighting',
  'splat',
  'particles',
  'weapons',
]);
const SUPPORT_CONTENTS = new Set(['items', 'effects', 'backgrounds', 'ui', 'characters']);

const MODEL_FORMATS = ['glb', 'gltf', 'fbx', 'obj', 'dae', 'stl'];

// ---------------------------------------------------------------------------------------------

/**
 * Features gathered while indexing a pack.
 * @typedef {object} PackFeatures
 * @property {string[]} folders directories of the pack (relative, forward slashes)
 * @property {{ rel: string, w: number, h: number }[]} images indexed pictures
 * @property {Record<string, number>} models file counts by model extension (without dot)
 * @property {number} audio
 * @property {number} fonts
 * @property {number} previews pictures in a Previews folder or named preview*
 * @property {number} atlases atlas files (xml / txt / json next to the pictures)
 */

const median = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

export function resolutionBucket(size) {
  if (size === null || size === undefined) return null;
  if (size <= 16) return 'tiny';
  if (size <= 32) return 'small';
  if (size <= 96) return 'medium';
  return 'large';
}

/** Most frequent square picture size (8..256 px) when it covers at least 25% of the pictures. */
function squareTileSize(images) {
  const counts = new Map();
  for (const { w, h } of images) {
    if (w === h && w >= 8 && w <= 256) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  let best = null;
  for (const [size, n] of counts) {
    if (best === null || n > best.n || (n === best.n && size < best.size)) best = { size, n };
  }
  return best && best.n >= Math.max(3, images.length * 0.25) ? best.size : undefined;
}

/**
 * Pictures that tell the size of the sprites: not the sheets, previews or double-size copies,
 * not the huge backgrounds (unless nothing else is left).
 */
export function spriteImages(images, preferredPrefix) {
  const keep = (i) => {
    const segs = i.rel.split('/').slice(0, -1);
    if (preferredPrefix && !i.rel.startsWith(`${preferredPrefix}/`)) return false;
    return !segs.some((s) => /sheet|tilemap|^(retina|double|2x|@2x)|^(preview|sample)/i.test(s));
  };
  const own = images.filter(keep);
  const small = own.filter((i) => Math.max(i.w, i.h) <= 512);
  return small.length ? small : own.length ? own : images;
}

const leaf = (dir) => dir.split('/').pop() ?? '';
const parentOf = (dir) => dir.split('/').slice(0, -1).join('/');

/** Sibling folders Pixel / Vector (style variants) and Default / Retina / Double (sizes). */
export function detectVariants(folders) {
  const byParent = new Map();
  for (const d of folders) {
    const list = byParent.get(parentOf(d)) ?? [];
    list.push(d);
    byParent.set(parentOf(d), list);
  }
  let styleVariants;
  const defaults = [];
  for (const [, dirs] of byParent) {
    const pixel = dirs.find((d) => /^pixel$/i.test(leaf(d)));
    const vector = dirs.find((d) => /^vector$/i.test(leaf(d)));
    if (pixel && vector && !styleVariants) {
      styleVariants = [
        { style: 'pixel-art', pathPrefix: pixel },
        { style: 'cartoon', pathPrefix: vector },
      ];
    }
    const def = dirs.find((d) => /^default\b/i.test(leaf(d)));
    const big = dirs.some((d) => /^(retina|double|2x|@2x)/i.test(leaf(d)));
    if (def && big) defaults.push(def);
  }
  // A single Default folder can be the prefix; several (one per category) cannot.
  const preferredPrefix = defaults.length === 1 ? defaults[0] : undefined;
  return { styleVariants, preferredPrefix };
}

function detectStyles(src, tagWords, idWords, dim, models, reasons) {
  if (dim === '3d') {
    const lowPoly =
      tagWords.has('lowpoly') || idWords.has('lowpoly') || src.id.startsWith('quaternius');
    reasons.push(lowPoly ? 'style-low-poly' : 'style-kenney-3d');
    return { styles: [lowPoly ? 'low-poly' : 'cartoon-3d'], conf: lowPoly ? 0.85 : 0.7 };
  }
  const found = [];
  for (const [style, list] of Object.entries(STYLE_WORDS)) {
    if (list.some((w) => tagWords.has(w) || idWords.has(w))) found.push(style);
  }
  // 'tiny' / 'monochrome' / 'dot' are weak: a clearly stated other style wins.
  if (found.length > 1 && found.includes('pixel-art')) {
    const explicit = ['pixelart', 'pixel', 'onebit', 'pico'].some(
      (w) => tagWords.has(w) || idWords.has(w),
    );
    if (!explicit) found.splice(found.indexOf('pixel-art'), 1);
  }
  return { styles: found, conf: found.length === 1 ? 0.85 : 0 };
}

function themeScores(src, tagWords, idWords, nameWords, folderWords, dim) {
  const scores = new Map();
  const add = (theme, w) => scores.set(theme, (scores.get(theme) ?? 0) + w);
  const seen = new Set();
  // Folder words are a fallback: they only count when nothing in the id, name or tags says more.
  const named = Object.values(THEME_WORDS)
    .flat()
    .concat(Object.values(WEAK_THEME_WORDS).flat())
    .some((w) => idWords.has(w) || nameWords.has(w) || tagWords.has(w));
  const strongWeight = (w) =>
    idWords.has(w) || nameWords.has(w)
      ? 3
      : tagWords.has(w)
        ? 2
        : !named && folderWords.has(w)
          ? 1
          : 0;
  for (const [theme, list] of Object.entries(THEME_WORDS)) {
    for (const w of list) {
      const weight = strongWeight(w);
      if (weight && !seen.has(`${theme}:${w}`)) {
        seen.add(`${theme}:${w}`);
        add(theme, weight);
      }
    }
  }
  for (const [theme, list] of Object.entries(WEAK_THEME_WORDS)) {
    for (const w of list) {
      if (tagWords.has(w) || idWords.has(w) || nameWords.has(w)) {
        // 'platformer' only suggests grassland for 2D games.
        if (theme === 'grassland' && dim !== '2d') continue;
        add(theme, 1);
        break;
      }
    }
  }
  return scores;
}

function pickThemes(scores) {
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!ranked.length) return { themes: [], weak: false };
  const top = ranked[0][1];
  const themes = ranked
    .filter(([, s]) => s >= Math.max(1, top * 0.4))
    .slice(0, 3)
    .map(([t]) => t);
  return { themes, weak: top < 2 };
}

function detectContents(tagWords, folderWords, stemCounts, dim) {
  const out = new Set();
  for (const [content, list] of Object.entries(CONTENT_WORDS)) {
    if (list.some((w) => tagWords.has(w) || folderWords.has(w))) out.add(content);
    else if (list.some((w) => (stemCounts.get(w) ?? 0) >= 3)) out.add(content);
  }
  if (dim === '3d' && out.size === 0) out.add('props');
  return [...out];
}

/**
 * Classify one pack by names.
 * @param {{ id: string, name: string, kind: string, tags?: string[], classify?: object }} src
 * @param {PackFeatures} features
 */
export function classifyByNames(src, features) {
  const reasons = [];
  const tags = src.tags ?? [];
  const tagWords = new Set(tags.flatMap(words));
  const idWords = new Set(words(src.id));
  const nameWords = new Set(words(src.name ?? ''));
  const folderWords = new Set(features.folders.flatMap(words));
  const stemCounts = new Map();
  for (const img of features.images) {
    for (const w of new Set(words(leaf(img.rel).replace(/\.[^.]+$/, '')))) {
      stemCounts.set(w, (stemCounts.get(w) ?? 0) + 1);
    }
  }
  const modelCount = Object.values(features.models).reduce((n, c) => n + c, 0);
  const formats = MODEL_FORMATS.filter((f) => features.models[f] > 0);

  const base = {
    styles: [],
    themes: [],
    views: [],
    contents: [],
    resolution: null,
    usable: true,
  };
  const result = (fields, conf, uncertain, source = 'names') => ({
    ...base,
    ...fields,
    classification: { source, confidence: Math.round(conf * 100) / 100, uncertain, reasons },
  });

  // ----- audio / fonts: outside themes -----
  if (
    src.kind === 'sound' ||
    src.kind === 'music' ||
    (features.audio > 0 && !features.images.length && !modelCount)
  ) {
    reasons.push('role-audio');
    return finish(result({ role: 'audio', dimension: null }, 1, false), src);
  }
  if (src.kind === 'font' || (features.fonts > 0 && !features.images.length && !modelCount)) {
    reasons.push('role-font');
    return finish(result({ role: 'font', dimension: null }, 1, false), src);
  }

  // ----- dimension -----
  let dim;
  // Models win over a few textures (a 3D kit declared as sprites in sources.json).
  if (modelCount > 0 && modelCount >= features.images.length) dim = '3d';
  else if (src.kind === 'model') dim = '3d';
  else dim = '2d';
  if (dim === '3d' && !tagWords.has('3d') && tagWords.has('2d'))
    reasons.push('dimension-from-files');

  // ----- variants and styles -----
  const { styleVariants, preferredPrefix } = detectVariants(features.folders);
  let styles;
  let styleConf;
  let variants;
  const sw = detectStyles(src, tagWords, idWords, dim, features.models, reasons);
  if (dim === '2d' && styleVariants && sw.styles.length === 0) {
    styles = styleVariants.map((v) => v.style);
    variants = styleVariants;
    styleConf = 0.8;
    reasons.push('style-variants');
  } else {
    styles = sw.styles;
    styleConf = sw.conf;
  }
  const own = dim === '2d' ? spriteImages(features.images, preferredPrefix) : [];
  const sizes = own.map((i) => Math.max(i.w, i.h));
  const med = median(sizes);
  const resolution = dim === '2d' ? resolutionBucket(med) : null;
  let contradictory = false;
  if (dim === '2d') {
    if (styles.length > 1 && !variants) {
      contradictory = true;
      reasons.push('style-contradiction');
    } else if (styles.length === 0 && med !== null && src.kind !== 'ui') {
      if (med <= 32) {
        styles = ['pixel-art'];
        styleConf = 0.55;
        reasons.push('style-from-size');
      } else if (features.folders.some((f) => /^vector$/i.test(leaf(f)))) {
        styles = ['cartoon'];
        styleConf = 0.6;
        reasons.push('style-from-vector-folder');
      }
    }
  }

  // ----- views -----
  const views = [];
  const hasWord = (w) => tagWords.has(w) || idWords.has(w);
  let viewConf;
  if (dim === '3d') {
    views.push('3d');
    viewConf = 0.9;
  } else if (src.kind === 'ui') {
    views.push('ui');
    viewConf = 0.9;
  } else {
    if (hasWord('platformer') || hasWord('jumper') || hasWord('side')) views.push('side');
    if (hasWord('topdown') || hasWord('rpg')) views.push('topdown');
    if (!views.length && (hasWord('shmup') || hasWord('shooter'))) {
      views.push('topdown');
      reasons.push('view-from-shooter');
    }
    if (!views.length && hasWord('arcade')) {
      views.push('side', 'topdown');
      reasons.push('view-from-arcade');
    }
    viewConf = views.length ? 0.85 : 0;
  }

  // ----- themes -----
  const folderOnly = new Set([...folderWords].slice(0, 40));
  const { themes: pickedThemes, weak } = pickThemes(
    themeScores(src, tagWords, idWords, nameWords, folderOnly, dim),
  );
  const themeConf = pickedThemes.length ? (weak ? 0.5 : 0.85) : 0;
  if (weak && pickedThemes.length) reasons.push('theme-weak');

  // ----- contents -----
  let contents = detectContents(tagWords, folderWords, stemCounts, dim);
  if (src.kind === 'ui') contents = ['ui'];
  else if (src.kind === 'tileset' && !contents.includes('tiles')) contents.push('tiles');

  // ----- role -----
  let role;
  if (src.kind === 'ui') role = 'ui';
  else if (
    [...tagWords].some((t) => SUPPORT_TAGS.has(t)) ||
    (pickedThemes.length === 0 &&
      contents.length > 0 &&
      contents.every((c) => SUPPORT_CONTENTS.has(c) || (dim === '2d' && c === 'props')))
  )
    role = 'support';
  else role = 'theme';
  if (
    role === 'support' &&
    pickedThemes.length &&
    contents.every((c) => c === 'effects' || c === 'ui')
  ) {
    // effects and icons fit any theme: do not tie them to one
    pickedThemes.length = 0;
  }
  if (role === 'support' && contents.length === 0) contents = ['effects'];

  // ----- usability -----
  let usable = true;
  if (dim === '3d') {
    usable = formats.includes('glb') || formats.includes('gltf');
    if (!usable) reasons.push(modelCount ? 'not-gltf' : 'no-model');
  } else if (features.images.length === 0) {
    usable = false;
    reasons.push('no-image');
  }

  // ----- confidence and uncertainty -----
  let uncertain = false;
  if (role === 'ui') {
    // UI packs only need a style for display; never a theme.
    return finish(
      result(
        {
          role,
          dimension: dim,
          styles,
          views,
          contents,
          resolution,
          usable,
          ...(preferredPrefix ? { preferredPrefix } : {}),
          ...(variants ? { variants } : {}),
        },
        styles.length ? 0.8 : 0.6,
        false,
      ),
      src,
      { formats, features, sizes: own },
    );
  }
  if (!styles.length) {
    uncertain = true;
    reasons.push('no-style');
  }
  if (contradictory) uncertain = true;
  if (dim === '2d' && role === 'theme' && !views.length) {
    uncertain = true;
    reasons.push('no-view');
  }
  if (role === 'theme' && !pickedThemes.length) {
    uncertain = true;
    reasons.push('no-theme');
  }
  const conf = Math.max(
    0,
    0.35 +
      0.2 * (styleConf ? 1 : 0) -
      (styleConf && styleConf < 0.7 ? 0.1 : 0) +
      0.2 * (viewConf || role === 'support' ? 1 : 0) +
      0.2 * (themeConf || role === 'support' ? 1 : 0) -
      (weak ? 0.1 : 0),
  );
  if (conf < 0.5) uncertain = true;
  return finish(
    result(
      {
        role,
        dimension: dim,
        styles,
        themes: pickedThemes,
        views,
        contents,
        resolution,
        usable,
        ...(preferredPrefix ? { preferredPrefix } : {}),
        ...(variants ? { variants } : {}),
      },
      uncertain ? Math.min(conf, 0.45) : conf,
      uncertain,
    ),
    src,
    { formats, features, sizes: own },
  );
}

/** Adds formats / tileSize, then applies the `classify` override of sources.json. */
function finish(entry, src, extra) {
  const out = { ...entry };
  if (extra) {
    if (extra.formats.length) out.formats = extra.formats;
    const ts = squareTileSize(extra.sizes);
    if (ts !== undefined && entry.dimension === '2d') out.tileSize = ts;
  }
  const o = src.classify;
  if (o) {
    if (o.styles) out.styles = o.styles;
    if (o.themes) out.themes = o.themes;
    if (o.views) out.views = o.views;
    if (o.usable !== undefined) out.usable = o.usable;
    if (o.role) out.role = o.role;
    if (o.groundTiles?.length) out.groundTiles = o.groundTiles.map((t) => `${src.id}/${t}`);
    out.classification = {
      source: 'override',
      confidence: 1,
      uncertain: false,
      reasons: [...out.classification.reasons, 'override'],
    };
  }
  return out;
}
