// The slot readers of the catalogue templates (GB-022 step E): a game takes its art from
// assets.json only (GB-025: no manifest download), and slots filled from a theme may carry an animation.
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const templates = ['platformer-2d', 'topdown-2d', 'race-2d', 'maze-2d', 'shooter-2d'];
const load = (id) =>
  import(fileURLToPath(new URL(`../../templates/${id}/game/src/assets.js`, import.meta.url)));

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

for (const id of templates) {
  describe(`${id} assets.js`, () => {
    it('never fetches the global manifest, whatever the theme (GB-025)', async () => {
      const { resolveArtUrls } = await load(id);
      globalThis.fetch = async () => {
        throw new Error('the manifest must not be fetched');
      };
      const urls = await resolveArtUrls(['enemy', 'coin'], {
        enemy: { url: '/assets/pack/bee.png' },
      });
      // The slot the studio filled is used, the other one is left to the game's own drawing.
      assert.deepEqual(urls, { enemy: '/assets/pack/bee.png' });
    });

    it('keeps escaped URLs of the studio as they are and skips non-image slots', async () => {
      const { resolveArtUrls } = await load(id);
      const urls = await resolveArtUrls(['enemy', 'coin', 'gem'], {
        enemy: { url: '/assets/pack/Walk%20(1).png' },
        coin: { url: '/assets/pack/coin.glb' },
      });
      assert.deepEqual(urls, { enemy: '/assets/pack/Walk%20(1).png' });
    });

    it('reads the squashed pictures of the slots (GB-068)', async () => {
      const { resolveHurtUrls } = await load(id);
      const urls = resolveHurtUrls(['enemy', 'coin'], {
        enemy: { url: '/assets/p/1.png', hurtUrl: '/assets/p/3.png' },
        coin: { url: '/assets/p/c.png' },
      });
      assert.deepEqual(urls, { enemy: '/assets/p/3.png' });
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

    it('reads a still picture cut from a sheet as a one-frame animation (GB-064)', async () => {
      const { readSlotAnimations } = await load(id);
      const cut = {
        id: 'p/roles/coin-0',
        fps: 6,
        loop: true,
        width: 11,
        height: 11,
        keyColor: '#5e81a2',
        frames: [{ path: 'p/sheet.png', x: 421, y: 53, w: 11, h: 11 }],
      };
      const slots = { coin: { url: '/assets/p/sheet.png', animation: cut } };
      assert.deepEqual(readSlotAnimations(['coin'], slots), { coin: cut });
    });
  });
}
