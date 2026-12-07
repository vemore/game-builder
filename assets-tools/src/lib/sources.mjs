import fs from 'node:fs';
import { SOURCES_FILE } from './paths.mjs';
import { STYLE_DIMENSION } from './pack-names.mjs';

export const PROFILES = ['starter', 'full'];

export const THEME_IDS = [
  'grassland',
  'forest',
  'dungeon',
  'castle',
  'town',
  'city',
  'farm',
  'space',
  'ocean',
  'pirates',
  'desert',
  'winter',
  'candy',
  'industrial',
  'scifi',
  'spooky',
  'food',
  'racing',
  'animals',
  'abstract',
];
/** Same list as ANIMATION_ACTIONS in packages/shared (a test keeps them equal). */
export const ANIMATION_ACTIONS = [
  'idle',
  'walk',
  'run',
  'move',
  'fly',
  'swim',
  'jump',
  'hurt',
  'dead',
  'fall',
  'duck',
  'climb',
  'attack',
  'spin',
  'shoot',
  'explode',
  'open',
  'loop',
];
const VIEWS = ['side', 'topdown', '3d', 'ui'];
const ROLES = ['theme', 'support'];

/** Validate the optional `classify` override of a pack (corrects the name-based pass). */
function checkClassify(p) {
  const c = p.classify;
  if (c === undefined) return;
  const bad = (m) => {
    throw new Error(`Pack ${p.id}: bad classify (${m})`);
  };
  if (typeof c !== 'object' || c === null) bad('not an object');
  for (const k of Object.keys(c))
    if (!['styles', 'themes', 'views', 'usable', 'role', 'groundTiles', 'animations'].includes(k))
      bad(`unknown key ${k}`);
  const list = (v, allowed, name) => {
    if (v === undefined) return;
    if (!Array.isArray(v) || v.some((x) => !allowed.includes(x)))
      bad(`${name}: ${JSON.stringify(v)}`);
  };
  list(c.styles, Object.keys(STYLE_DIMENSION), 'styles');
  list(c.themes, THEME_IDS, 'themes');
  list(c.views, VIEWS, 'views');
  if (c.themes && c.themes.length > 3) bad('at most 3 themes');
  if (
    c.groundTiles !== undefined &&
    (!Array.isArray(c.groundTiles) ||
      c.groundTiles.length > 6 ||
      c.groundTiles.some((x) => typeof x !== 'string' || x.startsWith('/') || x.includes('..')))
  )
    bad('groundTiles');
  if (c.animations !== undefined) {
    const okPath = (x) => typeof x === 'string' && !x.startsWith('/') && !x.includes('..');
    const ok = (a) =>
      a &&
      typeof a === 'object' &&
      /^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.subject) &&
      ANIMATION_ACTIONS.includes(a.action) &&
      Array.isArray(a.frames) &&
      a.frames.length >= 1 &&
      a.frames.length <= 32 &&
      a.frames.every(okPath) &&
      (a.fps === undefined || (Number.isFinite(a.fps) && a.fps > 0 && a.fps <= 60));
    if (!Array.isArray(c.animations) || c.animations.length > 64 || !c.animations.every(ok))
      bad('animations');
  }
  if (c.usable !== undefined && typeof c.usable !== 'boolean') bad('usable');
  if (c.role !== undefined && !ROLES.includes(c.role)) bad('role');
}

/** Load and validate sources.json. Only CC0 packs are accepted. */
export function loadSources(file = SOURCES_FILE) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const seen = new Set();
  for (const p of raw.packs) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(p.id)) throw new Error(`Bad pack id: ${p.id}`);
    if (seen.has(p.id)) throw new Error(`Duplicate pack id: ${p.id}`);
    seen.add(p.id);
    if (p.license !== 'CC0')
      throw new Error(`Pack ${p.id}: only CC0 is allowed (got ${p.license})`);
    if (!p.page && !p.urls?.length) throw new Error(`Pack ${p.id}: needs "page" or "urls"`);
    if (!['sprite', 'tileset', 'model', 'sound', 'music', 'ui', 'font', 'mixed'].includes(p.kind))
      throw new Error(`Pack ${p.id}: bad kind ${p.kind}`);
    if (!PROFILES.includes(p.profile)) throw new Error(`Pack ${p.id}: bad profile ${p.profile}`);
    checkClassify(p);
  }
  return raw.packs;
}

/** "starter" = starter packs only; "full" = everything. */
export function selectPacks(packs, profile) {
  if (profile === 'full') return packs;
  if (profile === 'starter') return packs.filter((p) => p.profile === 'starter');
  throw new Error(`Unknown profile: ${profile}`);
}
