// Composed elements of the packs (GB-100): objects drawn over several tiles of a sheet (a car of
// 3 x 2 tiles). Reads the descriptions (reviewed ones in assets-tools/composites/, the agent's in
// <assets>/_composites/), assembles every element into <pack>/_composed/<id>.png and tells the
// indexer which pictures exist. The pixel work is done by the server's compose-image.ts (pngjs
// only, loaded with plain Node, like sprite-sheet.ts).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CompositeFileSchema } from '../../../packages/shared/src/composites.ts';

/** Elements of an agent description that go to the games without a review. */
export const AGENT_MIN_CONFIDENCE = 0.7;
/** Folder of a pack that holds the assembled pictures. */
export const COMPOSED_DIR = '_composed';

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function readDescription(file, warn) {
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = CompositeFileSchema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (parsed.success) return parsed.data;
    warn(`${file}: invalid composites description, ignored (${parsed.error.issues[0]?.message})`);
  } catch (e) {
    warn(`${file}: unreadable composites description, ignored (${e.message})`);
  }
  return null;
}

/** True when the sheet file the description was drawn on is still the same file. */
function sheetMatches(root, pack, description, file, warn) {
  const sheet = path.join(root, pack, description.sheet.path);
  if (!fs.existsSync(sheet)) {
    warn(`${file}: sheet ${description.sheet.path} is not installed, description ignored`);
    return false;
  }
  if (sha256(fs.readFileSync(sheet)) !== description.sheet.sha256) {
    warn(`${file}: the sheet changed since the description was made, description ignored`);
    return false;
  }
  return true;
}

/**
 * The descriptions to use, by pack id. A reviewed file (`curatedDir/<pack>.json`) wins; the
 * agent's file (`<root>/_composites/<pack>.json`) is used when its `checksum` is the one of the
 * installed pack, and only for its `candidate` elements of confidence >= 0.7 (the blocks traced
 * by the model, `extra`, wait for a review). A file that is invalid, or made for another sheet or
 * another version of the pack, is ignored with a warning.
 * @param {{root: string, curatedDir: string, packs: Map<string, {checksum: string}>, warn?: (msg: string) => void}} o
 * @returns {Map<string, import('../../../packages/shared/src/composites.ts').CompositeFile>}
 */
export function loadCompositeDescriptions({ root, curatedDir, packs, warn = console.warn }) {
  const out = new Map();
  for (const [pack, info] of packs) {
    const curatedFile = path.join(curatedDir, `${pack}.json`);
    const curated = readDescription(curatedFile, warn);
    if (curated && sheetMatches(root, pack, curated, curatedFile, warn)) {
      out.set(pack, curated);
      continue;
    }
    const agentFile = path.join(root, '_composites', `${pack}.json`);
    const agent = readDescription(agentFile, warn);
    if (!agent) continue;
    if (agent.checksum !== info.checksum) {
      warn(`${agentFile}: made for another version of the pack, ignored (the server redoes it)`);
      continue;
    }
    if (!sheetMatches(root, pack, agent, agentFile, warn)) continue;
    out.set(pack, {
      ...agent,
      elements: agent.elements.filter(
        (e) => e.origin === 'candidate' && (e.confidence ?? 0) >= AGENT_MIN_CONFIDENCE,
      ),
    });
  }
  return out;
}

/**
 * Assembles the elements of a pack into `<root>/<pack>/_composed/<id>.png`, writing a file only
 * when its bytes change (thumbnails and mtimes stay stable), then deletes the pictures that are
 * not described any more. Without description the folder is removed. An element that cannot be
 * assembled (a rectangle outside the sheet, nothing visible) is left out with a warning.
 * @param {{root: string, pack: string, description: object | undefined, compose: {readSheet: Function, assembleComposite: Function}, warn?: (msg: string) => void}} o
 * @returns {Array<{element: object, path: string, width: number, height: number}>} path is relative to `root`
 */
export function assemblePack({ root, pack, description, compose, warn = console.warn }) {
  const dir = path.join(root, pack, COMPOSED_DIR);
  if (!description || !description.elements.length) {
    fs.rmSync(dir, { recursive: true, force: true });
    return [];
  }
  const sheet = compose.readSheet(fs.readFileSync(path.join(root, pack, description.sheet.path)));
  fs.mkdirSync(dir, { recursive: true });
  const made = [];
  const keep = new Set();
  for (const element of description.elements) {
    let art;
    try {
      art = compose.assembleComposite(sheet, element.parts, {
        keyColor: description.sheet.keyColor,
        flipX: element.flipX,
      });
    } catch (e) {
      warn(`${pack}/${element.id}: not assembled, left out (${e.message})`);
      continue;
    }
    const name = `${element.id}.png`;
    const file = path.join(dir, name);
    const same = fs.existsSync(file) && fs.readFileSync(file).equals(art.png);
    if (!same) fs.writeFileSync(file, art.png);
    keep.add(name);
    made.push({
      element,
      path: `${pack}/${COMPOSED_DIR}/${name}`,
      width: art.width,
      height: art.height,
    });
  }
  for (const f of fs.readdirSync(dir))
    if (!keep.has(f)) fs.rmSync(path.join(dir, f), { force: true });
  return made;
}
