import fs from 'node:fs';
import path from 'node:path';

const ATLAS_EXT = new Set(['.xml', '.txt', '.json']);
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
/** Atlas files are small text files: anything bigger is something else (a level, a model). */
const MAX_ATLAS_BYTES = 4 * 1024 * 1024;

/** True for files that may describe an atlas (xml, txt, json), whatever their content. */
export const isAtlasFile = (name) => ATLAS_EXT.has(path.extname(name).toLowerCase());

/** Text of a file in UTF-8 or UTF-16 (Adobe exports of the Kenney packs are UTF-16 with a BOM). */
export function decodeText(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le', 2);
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.toString('utf8', 3);
  }
  return buf.toString('utf8');
}

/** Existing file next to `dirAbs` named `name` (case-insensitive), or null. */
function findFile(dirAbs, name) {
  const wanted = name.toLowerCase();
  try {
    for (const d of fs.readdirSync(dirAbs, { withFileTypes: true })) {
      if (d.isFile() && d.name.toLowerCase() === wanted) return d.name;
    }
  } catch {
    // unreadable folder
  }
  return null;
}

/** Picture that goes with an atlas: the one it names, else a picture with the same base name. */
function findImage(atlasAbs, imagePath) {
  const dir = path.dirname(atlasAbs);
  if (imagePath) {
    const parts = imagePath.replace(/\\/g, '/').split('/');
    const file = parts.pop();
    const sub = path.join(dir, ...parts);
    if (sub.startsWith(dir)) {
      const found = file && findFile(sub, file);
      if (found) return path.join(sub, found);
    }
  }
  const base = path.basename(atlasAbs, path.extname(atlasAbs));
  for (const ext of IMAGE_EXT) {
    const found = findFile(dir, base + ext);
    if (found) return path.join(dir, found);
  }
  return null;
}

/**
 * Reads the atlas files of a pack. `relFiles` are the candidate files (paths relative to the pack
 * folder). Returns the atlases (paths in manifest form, `<lib>/<rel>`), the pictures that an atlas
 * describes, and the base names of the atlas files that matched (to spot sheets that have one).
 * Files that are not atlases (licences, tile grid descriptions, other JSON) are ignored.
 */
export function readAtlases(root, lib, relFiles, parsers) {
  const atlases = [];
  const images = new Set();
  for (const rel of relFiles) {
    const abs = path.join(root, lib, rel);
    let parsed;
    try {
      if (fs.statSync(abs).size > MAX_ATLAS_BYTES) continue;
      const text = decodeText(fs.readFileSync(abs));
      const ext = path.extname(rel).toLowerCase();
      parsed =
        ext === '.xml'
          ? parsers.parseKenneyXml(text)
          : ext === '.txt'
            ? parsers.parseKenneyTxt(text)
            : parsers.parseTexturePackerJson(text);
    } catch {
      continue;
    }
    if (!parsed.frames.length) continue;
    const imageAbs = findImage(abs, parsed.imagePath);
    if (!imageAbs) continue;
    const image = `${lib}/${path.relative(path.join(root, lib), imageAbs).split(path.sep).join('/')}`;
    atlases.push({ path: `${lib}/${rel}`, image, frames: parsed.frames });
    images.add(image);
  }
  return { atlases, images };
}
