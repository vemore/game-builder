import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSources } from '../src/lib/sources.mjs';
import { SCENARIOS } from '../../tools/previews/scenarios.mjs';

// GB-075: previews:record must work with the starter library, so every pack the preview scenarios
// draw their hero from (and the hand-drawn platformer theme) is in the starter profile.
test('the starter profile holds the packs of the preview scenarios', () => {
  const profileOf = new Map(loadSources().map((p) => [p.id, p.profile]));
  const used = new Set(['kenney-scribble-platformer-expansion']);
  for (const s of SCENARIOS) {
    if (s.hero?.file) used.add(s.hero.file.split('/')[0]);
    if (s.hero?.heroId) used.add(s.hero.heroId.split('/')[0]);
  }
  assert.ok(used.size > 5);
  for (const id of used) assert.equal(profileOf.get(id), 'starter', `${id} is not in starter`);
});
