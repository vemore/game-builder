// Composed elements of the packs (GB-100): objects drawn over several tiles of a sheet (a car of
// 3 x 2 tiles). Reads the descriptions (reviewed ones in assets-tools/composites/, the agent's in
// <assets>/_composites/), assembles every element into <pack>/_composed/<id>.png and tells the
// indexer which pictures exist. The pixel work is done by the server's compose-image.ts (pngjs
// only, loaded with plain Node, like sprite-sheet.ts).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CompositeFileSchema } from '../../../packages/shared/src/composites.ts';
import {
  RecipeFileSchema,
  expandBuilding,
  expandCharacter,
  expandFacade,
  placeLayers,
} from '../../../packages/shared/src/composite-recipes.ts';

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
 * The recipes to use (GB-136, GB-137), by pack id: `recipesDir/<pack>.json`, committed. A file
 * that is invalid is ignored with a warning; a building or facade recipe whose sheet is not the installed
 * one (missing, or another sha256) is dropped with a warning, the other recipes stay.
 * @param {{root: string, recipesDir: string, packs: Iterable<string>, warn?: (msg: string) => void}} o
 * @returns {Map<string, import('../../../packages/shared/src/composite-recipes.ts').RecipeFile>}
 */
export function loadRecipeFiles({ root, recipesDir, packs, warn = console.warn }) {
  const out = new Map();
  for (const pack of packs) {
    const file = path.join(recipesDir, `${pack}.json`);
    if (!fs.existsSync(file)) continue;
    let parsed;
    try {
      parsed = RecipeFileSchema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch (e) {
      warn(`${file}: unreadable recipes, ignored (${e.message})`);
      continue;
    }
    if (!parsed.success) {
      warn(`${file}: invalid recipes, ignored (${parsed.error.issues[0]?.message})`);
      continue;
    }
    const recipes = parsed.data.recipes.filter((r) => {
      if (r.kind === 'character') return true;
      const sheet = path.join(root, pack, r.sheet.path);
      if (!fs.existsSync(sheet) || sha256(fs.readFileSync(sheet)) !== r.sheet.sha256) {
        warn(`${file}: recipe ${r.id}: sheet ${r.sheet.path} missing or changed, recipe ignored`);
        return false;
      }
      return true;
    });
    if (recipes.length) out.set(pack, { ...parsed.data, recipes });
  }
  return out;
}

/**
 * Assembles the pictures of the recipes of a pack: characters from loose files placed by anchors,
 * buildings and facades from tiles of a sheet. Same return shape as the sheet elements of `assemblePack`
 * (the element has no `parts` for a character). An element that cannot be assembled (a missing
 * file, nothing visible) is left out with a warning.
 */
function assembleRecipes({ root, pack, recipes, compose, warn, write, taken }) {
  const made = [];
  const free = (id) => {
    if (!taken.has(id)) return !!taken.add(id);
    warn(`${pack}/${id}: id already used, left out`);
    return false;
  };
  const images = new Map();
  const image = (file) => {
    let img = images.get(file);
    if (!img) {
      img = compose.readSheet(fs.readFileSync(path.join(root, pack, file)));
      images.set(file, img);
    }
    return img;
  };
  for (const recipe of recipes.recipes) {
    if (recipe.kind === 'character') {
      for (const { element, layers, walk } of expandCharacter(recipe)) {
        if (!free(element.id)) continue;
        try {
          // The standing picture first, then the poses of the walk, all on one canvas (GB-164).
          const poses = [{}, ...walk];
          const arts = compose.assembleLayerFrames(
            poses.map((shifts) =>
              placeLayers(layers, image, shifts).map((l) => ({
                image: image(l.file),
                x: l.x,
                y: l.y,
                flipX: l.flipX,
              })),
            ),
          );
          const frames = arts.slice(1).map((art, i) => write(`${element.id}-walk${i + 1}`, art));
          made.push({
            element,
            ...write(element.id, arts[0]),
            ...(frames.length ? { frames: { walk: frames } } : {}),
          });
        } catch (e) {
          warn(`${pack}/${element.id}: not assembled, left out (${e.message})`);
        }
      }
    } else {
      const sheet = image(recipe.sheet.path);
      for (const { element, parts } of recipe.kind === 'facade'
        ? expandFacade(recipe)
        : expandBuilding(recipe)) {
        if (!free(element.id)) continue;
        try {
          const art = compose.assembleComposite(sheet, parts, { keyColor: recipe.sheet.keyColor });
          made.push({ element, ...write(element.id, art) });
        } catch (e) {
          warn(`${pack}/${element.id}: not assembled, left out (${e.message})`);
        }
      }
    }
  }
  return made;
}

/**
 * Assembles the elements of a pack into `<root>/<pack>/_composed/<id>.png`, writing a file only
 * when its bytes change (thumbnails and mtimes stay stable), then deletes the pictures that are
 * not described any more. Without description and recipes the folder is removed. An element that
 * cannot be assembled (a rectangle outside the sheet, nothing visible) is left out with a warning.
 * Elements of the recipes come first (a house or a character is a better first pick for a theme
 * slot than a tree: the order is the order of preference of `compositeRoleItems`), then those of
 * the sheet description (an id already taken is left out).
 * @param {{root: string, pack: string, description: object | undefined, recipes?: object | undefined, compose: {readSheet: Function, assembleComposite: Function, assembleLayers: Function, assembleLayerFrames: Function}, warn?: (msg: string) => void}} o
 * @returns {Array<{element: object, path: string, width: number, height: number}>} path is relative to `root`
 */
export function assemblePack({ root, pack, description, recipes, compose, warn = console.warn }) {
  const dir = path.join(root, pack, COMPOSED_DIR);
  if (!description?.elements.length && !recipes) {
    fs.rmSync(dir, { recursive: true, force: true });
    return [];
  }
  fs.mkdirSync(dir, { recursive: true });
  const made = [];
  const keep = new Set();
  const write = (id, art) => {
    const name = `${id}.png`;
    const file = path.join(dir, name);
    const same = fs.existsSync(file) && fs.readFileSync(file).equals(art.png);
    if (!same) fs.writeFileSync(file, art.png);
    keep.add(name);
    return { path: `${pack}/${COMPOSED_DIR}/${name}`, width: art.width, height: art.height };
  };
  const taken = new Set();
  if (recipes) {
    made.push(...assembleRecipes({ root, pack, recipes, compose, warn, write, taken }));
  }
  if (description?.elements.length) {
    const sheet = compose.readSheet(fs.readFileSync(path.join(root, pack, description.sheet.path)));
    for (const element of description.elements) {
      if (taken.has(element.id)) {
        warn(`${pack}/${element.id}: id already used by a recipe, left out`);
        continue;
      }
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
      made.push({ element, ...write(element.id, art) });
    }
  }
  for (const f of fs.readdirSync(dir))
    if (!keep.has(f)) fs.rmSync(path.join(dir, f), { force: true });
  return made;
}
