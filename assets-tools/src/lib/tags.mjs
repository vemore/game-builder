const STOP = new Set([
  'png',
  'jpg',
  'jpeg',
  'default',
  'sprites',
  'sprite',
  'images',
  'image',
  'textures',
  'texture',
  'kenney',
  'quaternius',
  'pack',
  'kit',
  'the',
  'and',
  'of',
  'a',
  'in',
  'on',
  'by',
  'for',
  'with',
  'asset',
  'assets',
  'model',
  'models',
  'glb',
  'gltf',
  'fbx',
  'obj',
  'ogg',
  'wav',
  'mp3',
  'ver',
  'version',
  'vol',
  'standard',
  'source',
  'export',
  'format',
  'formats',
  'redux',
  'new',
  'sheet',
]);

/** Split "Platformer_Tile-01 hello.png" or camelCase into lowercase words. */
export function tokenize(text) {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

/**
 * Tags for one file: pack tags + words of the library name, folders and file name.
 * Deduplicated, lowercase, capped.
 */
export function deriveTags({ packTags, library, relDirs, baseName, extra = [] }) {
  const out = new Set();
  for (const t of packTags) out.add(t.toLowerCase());
  for (const w of tokenize(library)) out.add(w);
  for (const d of relDirs) for (const w of tokenize(d)) out.add(w);
  for (const w of tokenize(baseName)) out.add(w);
  for (const t of extra) out.add(t);
  return [...out].slice(0, 24);
}

/** Lowercase slug usable in ids. */
export function slugify(s) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9/_.-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
