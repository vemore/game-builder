import fs from 'node:fs';
import { SOURCES_FILE } from './paths.mjs';

export const PROFILES = ['starter', 'full'];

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
  }
  return raw.packs;
}

/** "starter" = starter packs only; "full" = everything. */
export function selectPacks(packs, profile) {
  if (profile === 'full') return packs;
  if (profile === 'starter') return packs.filter((p) => p.profile === 'starter');
  throw new Error(`Unknown profile: ${profile}`);
}
