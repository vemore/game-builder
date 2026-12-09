import fs from 'node:fs';
import path from 'node:path';

const MODEL_EXT = new Set(['glb', 'gltf', 'fbx', 'obj', 'dae', 'stl']);
const AUDIO_EXT = new Set(['ogg', 'wav', 'mp3', 'opus']);
const FONT_EXT = new Set(['ttf', 'otf', 'woff', 'woff2']);
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);
const ATLAS_EXT = new Set(['xml', 'txt', 'json']);

/**
 * Cheap structural scan of an installed pack (every folder, nothing skipped): folders, model /
 * audio / font counts, preview pictures and atlas files. Used by the name-based classification.
 */
export function scanPack(dir) {
  const folders = [];
  const models = {};
  let audio = 0;
  let fonts = 0;
  let previews = 0;
  let atlases = 0;
  const stack = [{ abs: dir, rel: '' }];
  while (stack.length) {
    const cur = stack.pop();
    for (const d of fs.readdirSync(cur.abs, { withFileTypes: true })) {
      if (d.isSymbolicLink()) continue;
      const rel = cur.rel ? `${cur.rel}/${d.name}` : d.name;
      if (d.isDirectory()) {
        // `_composed` holds the assembled composed elements (GB-100), not files of the pack.
        if (d.name.startsWith('.') || (!cur.rel && d.name === '_composed')) continue;
        folders.push(rel);
        stack.push({ abs: path.join(cur.abs, d.name), rel });
      } else if (d.isFile()) {
        const ext = path.extname(d.name).slice(1).toLowerCase();
        if (MODEL_EXT.has(ext)) models[ext] = (models[ext] ?? 0) + 1;
        else if (AUDIO_EXT.has(ext)) audio++;
        else if (FONT_EXT.has(ext)) fonts++;
        else if (
          IMAGE_EXT.has(ext) &&
          (/^previews?$/i.test(cur.rel.split('/')[0] ?? '') || /^preview/i.test(d.name))
        )
          previews++;
        else if (ATLAS_EXT.has(ext) && d.name !== '_pack.json') atlases++;
      }
    }
  }
  folders.sort();
  return { folders, models, audio, fonts, previews, atlases };
}
