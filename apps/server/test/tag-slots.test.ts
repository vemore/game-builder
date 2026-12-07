import { describe, expect, it } from 'vitest';
import type { AssetManifestEntry } from '@game-builder/shared';
import { pickTagSlots } from '../src/assets/tag-slots';

const entry = (over: Partial<AssetManifestEntry>): AssetManifestEntry => ({
  id: 'kenney-a/x',
  library: 'kenney-a',
  path: 'kenney-a/x.png',
  kind: 'sprite',
  tags: [],
  license: 'CC0',
  source: 'https://kenney.nl/',
  width: 64,
  height: 64,
  ...over,
});

describe('pickTagSlots (GB-025)', () => {
  const entries = [
    entry({
      id: 'other/slime',
      library: 'other-pack',
      path: 'other-pack/slime.png',
      tags: ['slime'],
    }),
    entry({ id: 'kenney-a/big', path: 'kenney-a/big.png', tags: ['enemy'], width: 512 }),
    entry({ id: 'kenney-a/sound', path: 'kenney-a/s.wav', kind: 'sound', tags: ['coin'] }),
    entry({ id: 'kenney-a/Slime (1)', path: 'kenney-a/Slime (1).png', tags: ['slime', 'enemy'] }),
    entry({ id: 'kenney-a/coin', path: 'kenney-a/coin.png', tags: ['coin'], author: 'Kenney' }),
  ];

  it('takes the first small Kenney sprite carrying a tag of the slot, with an escaped URL', () => {
    const slots = pickTagSlots(entries, ['enemy', 'coin']);
    expect(slots.enemy).toEqual({
      url: '/assets/kenney-a/Slime%20(1).png',
      assetId: 'kenney-a/Slime (1)',
      credit: { source: 'https://kenney.nl/' },
    });
    expect(slots.coin?.url).toBe('/assets/kenney-a/coin.png');
    expect(slots.coin?.credit).toEqual({ source: 'https://kenney.nl/', author: 'Kenney' });
  });

  it('leaves untagged slots and slots without match empty', () => {
    expect(pickTagSlots(entries, ['hero', 'decor', 'gem'])).toEqual({});
  });
});
