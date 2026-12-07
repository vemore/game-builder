// The slot readers of the catalogue templates (GB-022 step E): a game with a theme takes its art
// from its slots only, and slots filled from a theme may carry an animation.
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const templates = ['platformer-2d', 'topdown-2d'];
const load = (id) =>
  import(fileURLToPath(new URL(`../../templates/${id}/game/src/assets.js`, import.meta.url)));

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

for (const id of templates) {
  describe(`${id} assets.js`, () => {
    it('looks missing slots up in the global manifest without a theme (today)', async () => {
      const { resolveArtUrls } = await load(id);
      let fetched = 0;
      globalThis.fetch = async () => {
        fetched++;
        return {
          ok: true,
          json: async () => ({
            entries: [
              {
                kind: 'sprite',
                library: 'kenney-x',
                path: 'kenney-x/slime.png',
                width: 32,
                tags: ['slime'],
              },
            ],
          }),
        };
      };
      const urls = await resolveArtUrls({ enemy: ['slime'] }, {});
      assert.equal(fetched, 1);
      assert.equal(urls.enemy, '/assets/kenney-x/slime.png');
    });

    it('never fetches the global manifest for a game with a theme', async () => {
      const { resolveArtUrls } = await load(id);
      globalThis.fetch = async () => {
        throw new Error('the manifest must not be fetched');
      };
      const urls = await resolveArtUrls(
        { enemy: ['slime'], coin: ['coin'] },
        { enemy: { url: '/assets/pack/bee.png' } },
        { theme: 'grassland' },
      );
      // The slot the theme filled is used, the other one is left to the game's own drawing.
      assert.deepEqual(urls, { enemy: '/assets/pack/bee.png' });
    });

    it('reads the animations of the slots, only real ones', async () => {
      const { readSlotAnimations } = await load(id);
      const anim = {
        id: 'a',
        fps: 6,
        loop: true,
        width: 8,
        height: 8,
        frames: [{ path: 'p/1.png' }, { path: 'p/2.png' }],
      };
      const slots = {
        enemy: { url: '/assets/p/1.png', animation: anim },
        coin: { url: '/assets/p/c.png', animation: { ...anim, frames: [{ path: 'p/c.png' }] } },
        gem: { url: '/assets/p/g.png' },
      };
      assert.deepEqual(readSlotAnimations(['enemy', 'coin', 'gem', 'none'], slots), {
        enemy: anim,
      });
      assert.deepEqual(readSlotAnimations(['enemy'], undefined), {});
    });
  });
}
