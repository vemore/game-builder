import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  HeroEntrySchema,
  ThemePreviewSchema,
  type AnimationEntry,
  type AssetManifestEntry,
  type PackEntry,
  type ThemeEntry,
} from '@game-builder/shared';
import { pickGroundSlot } from '../src/assets/ground-tiles';
import { pickThemeSlots } from '../src/assets/theme-slots';
import { buildThemePreview, findPackPictures } from '../src/assets/theme-preview';

const pack = (id: string, over: Partial<PackEntry> = {}): PackEntry => ({
  id,
  name: id,
  page: 'https://kenney.nl/',
  kind: 'sprite',
  entries: 5,
  checksum: 'c',
  role: 'theme',
  dimension: '2d',
  styles: ['cartoon'],
  themes: ['grassland'],
  views: ['side'],
  resolution: 'medium',
  contents: ['characters'],
  usable: true,
  classification: { source: 'names', confidence: 0.9, uncertain: false, reasons: [] },
  compatible: [],
  ...over,
});

const theme = (over: Partial<ThemeEntry> = {}): ThemeEntry => ({
  id: 'grassland',
  dimension: '2d',
  style: 'cartoon',
  views: ['side'],
  mainPack: 'main',
  packs: ['main'],
  compatiblePacks: ['extra'],
  ...over,
});

const sprite = (library: string, file: string, tags: string[], size = 64): AssetManifestEntry => ({
  id: `${library}/${file}`,
  library,
  path: `${library}/${file}.png`,
  kind: 'sprite',
  tags,
  license: 'CC0',
  source: 'https://kenney.nl/',
  width: size,
  height: size,
});

const anim = (
  library: string,
  subject: string,
  action: string,
  frames: number,
): AnimationEntry => ({
  id: `${library}/anim/${subject}-${action}`,
  library,
  subject,
  action: action as AnimationEntry['action'],
  kind: 'sprite',
  origin: 'pair',
  image: `${library}/${subject}_1.png`,
  frames: Array.from({ length: frames }, (_, i) => ({
    path: `${library}/${subject}_${i + 1}.png`,
  })),
  width: 32,
  height: 32,
  fps: 8,
  loop: true,
  tags: [],
  license: 'CC0',
  source: 'https://kenney.nl/',
});

describe('pickThemeSlots', () => {
  const packs = new Map([
    ['main', pack('main')],
    ['extra', pack('extra', { role: 'support', themes: [], views: [] })],
  ]);

  it('takes the main pack first, then compatible packs, and skips slots it does not know', () => {
    const slots = pickThemeSlots(
      {
        style: 'cartoon',
        theme: theme(),
        packs,
        entries: [sprite('extra', 'coinGold', ['items']), sprite('main', 'rock', ['tiles'])],
        animations: [anim('main', 'bee', 'fly', 2), anim('extra', 'slime', 'walk', 2)],
      },
      ['hero', 'enemy', 'coin', 'background'],
    );
    // The bee of the main pack wins over the slime of a compatible pack.
    expect(slots.enemy?.animation?.id).toBe('main/anim/bee-fly');
    expect(slots.enemy?.animation?.frames).toHaveLength(2);
    // Nothing in the main pack for the coin: the compatible pack gives its picture.
    expect(slots.coin?.assetId).toBe('extra/coinGold');
    expect(slots.hero).toBeUndefined();
    expect(slots.background).toBeUndefined();
  });

  it('leaves a slot empty when nothing fits (the game draws it itself)', () => {
    const slots = pickThemeSlots(
      { style: 'cartoon', theme: theme(), packs, entries: [], animations: [] },
      ['enemy', 'coin'],
    );
    expect(slots).toEqual({});
  });

  it('ignores animations made of atlas rectangles and 3D packs', () => {
    const rect = anim('main', 'bee', 'fly', 2);
    rect.frames = rect.frames.map((f, i) => ({ ...f, x: i * 8, y: 0, w: 8, h: 8 }));
    const threeD = new Map([['main', pack('main', { dimension: '3d' })]]);
    expect(
      pickThemeSlots({ style: 'cartoon', theme: theme(), packs, entries: [], animations: [rect] }, [
        'enemy',
      ]),
    ).toEqual({});
    expect(
      pickThemeSlots(
        {
          style: 'cartoon',
          theme: theme({ compatiblePacks: [] }),
          packs: threeD,
          entries: [],
          animations: [anim('main', 'bee', 'fly', 2)],
        },
        ['enemy'],
      ),
    ).toEqual({});
  });
});

const packs = new Map([
  ['main', pack('main')],
  ['extra', pack('extra', { role: 'support', themes: [], views: [] })],
]);

describe('pickThemeSlots with hand-picked roles (GB-048)', () => {
  const tile = (library: string, n: number): AssetManifestEntry => ({
    ...sprite(library, `Tiles/tile_${String(n).padStart(4, '0')}`, ['tiles'], 16),
    kind: 'tileset',
  });
  const farmPacks = new Map([
    [
      'kenney-tiny-farm',
      pack('kenney-tiny-farm', { styles: ['pixel-art'], views: ['topdown'], resolution: 'tiny' }),
    ],
    [
      'kenney-pixel-platformer-farm-expansion',
      pack('kenney-pixel-platformer-farm-expansion', { styles: ['pixel-art'], views: ['side'] }),
    ],
    [
      'other-top',
      pack('other-top', { styles: ['pixel-art'], views: ['topdown'], resolution: 'tiny' }),
    ],
    ['other-side', pack('other-side', { styles: ['pixel-art'], views: ['side'] })],
  ]);
  const farm = theme({
    id: 'farm',
    style: 'pixel-art',
    views: ['side', 'topdown'],
    mainPack: 'kenney-tiny-farm',
    packs: ['kenney-tiny-farm', 'kenney-pixel-platformer-farm-expansion'],
    compatiblePacks: ['other-top', 'other-side'],
  });
  const entries = [
    tile('kenney-tiny-farm', 122),
    tile('kenney-tiny-farm', 44),
    tile('kenney-tiny-farm', 83),
    tile('kenney-tiny-farm', 15),
    tile('kenney-tiny-farm', 27),
    tile('kenney-pixel-platformer-farm-expansion', 4),
    tile('kenney-pixel-platformer-farm-expansion', 20),
    tile('kenney-pixel-platformer-farm-expansion', 58),
    tile('kenney-pixel-platformer-farm-expansion', 57),
    tile('kenney-pixel-platformer-farm-expansion', 59),
  ];
  const pick = (views: string[], keys: string[], more: AssetManifestEntry[] = []) =>
    pickThemeSlots(
      {
        style: 'pixel-art',
        theme: farm,
        packs: farmPacks,
        entries: [...entries, ...more],
        animations: [],
        views,
      },
      keys,
    );

  it('fills the enemy, the collectibles and the scenery from the picked pictures of the theme', () => {
    const slots = pick(['side'], ['enemy', 'coin', 'gem', 'decor', 'decor2', 'decor3']);
    // The pack of the game's view comes first (crops of the platformer pack); the farm animals
    // only exist in the top-down pack of the theme, so the enemy comes from there.
    expect(slots.enemy?.url).toBe('/assets/kenney-tiny-farm/Tiles/tile_0122.png');
    expect(slots.coin?.url).toBe(
      '/assets/kenney-pixel-platformer-farm-expansion/Tiles/tile_0004.png',
    );
    expect(slots.gem?.url).toBe(
      '/assets/kenney-pixel-platformer-farm-expansion/Tiles/tile_0020.png',
    );
    expect(slots.enemy?.pixelArt).toBe(true);
    // Three different pictures of scenery.
    const decor = [slots.decor, slots.decor2, slots.decor3].map((d) => d?.url);
    expect(new Set(decor).size).toBe(3);
    expect(decor.every((u) => u?.includes('farm-expansion'))).toBe(true);
  });

  it('plays an animation of a compatible pack before drawing nothing, and keeps pictures apart', () => {
    const slots = pickThemeSlots(
      {
        style: 'pixel-art',
        theme: farm,
        packs: farmPacks,
        entries: [],
        animations: [anim('other-side', 'bee', 'move', 2)],
        views: ['side'],
      },
      ['enemy', 'coin'],
    );
    expect(slots.enemy?.animation?.id).toBe('other-side/anim/bee-move');
    expect(slots.coin).toBeUndefined();
  });

  it('takes an animation of the theme before a lone picture of the theme', () => {
    const slots = pickThemeSlots(
      {
        style: 'pixel-art',
        theme: farm,
        packs: farmPacks,
        entries: [tile('kenney-tiny-farm', 122)],
        animations: [anim('kenney-pixel-platformer-farm-expansion', 'bee', 'move', 2)],
        views: ['side'],
      },
      ['enemy'],
    );
    expect(slots.enemy?.animation?.id).toContain('bee-move');
  });

  it('skips compatible packs of another view and never takes scenery from them', () => {
    const slots = pickThemeSlots(
      {
        style: 'pixel-art',
        theme: farm,
        packs: farmPacks,
        entries: [],
        animations: [anim('other-top', 'slime', 'walk', 2), anim('other-side', 'bat', 'fly', 2)],
        views: ['side'],
      },
      ['enemy', 'decor'],
    );
    expect(slots.enemy?.animation?.id).toBe('other-side/anim/bat-fly');
    expect(slots.decor).toBeUndefined();
  });

  it('names pictures after what they are: camelCase words, no tiles, no humans', () => {
    const slots = pickThemeSlots(
      {
        style: 'cartoon',
        theme: theme({ compatiblePacks: [] }),
        packs,
        entries: [
          sprite('main', 'flyMan_fly', ['enemies'], 32),
          sprite('main', 'block_coin', ['tiles'], 32),
          sprite('main', 'coinGold', ['items'], 32),
          sprite('main', 'gemBlue', ['items'], 32),
        ],
        animations: [],
      },
      ['enemy', 'coin', 'gem'],
    );
    expect(slots.enemy).toBeUndefined();
    expect(slots.coin?.assetId).toBe('main/coinGold');
    expect(slots.gem?.assetId).toBe('main/gemBlue');
  });
});

describe('pickThemeSlots with named loops and scribble packs (GB-030, GB-038)', () => {
  it('uses the looping animations of things that move without an action word', () => {
    const named = (subject: string, frames: number): AnimationEntry => ({
      ...anim('main', subject, 'loop', frames),
      origin: 'sequence',
    });
    const slots = pickThemeSlots(
      {
        style: 'cartoon',
        theme: theme({ compatiblePacks: [] }),
        packs,
        entries: [],
        animations: [named('spike-ball', 2), named('flag-blue', 2), named('gold', 4)],
      },
      ['enemy', 'coin', 'decor'],
    );
    expect(slots.enemy?.animation?.id).toBe('main/anim/spike-ball-loop');
    expect(slots.coin?.animation?.id).toBe('main/anim/gold-loop');
    expect(slots.decor?.animation?.id).toBe('main/anim/flag-blue-loop');
  });

  it('fills the hand-drawn platformer expansion from its picked pictures (GB-038)', () => {
    const lib = 'kenney-scribble-platformer-expansion';
    const scribble = new Map([
      [lib, pack(lib, { styles: ['hand-drawn'], views: ['side'], resolution: 'large' })],
    ]);
    const file = (name: string): AssetManifestEntry => ({
      ...sprite(lib, `PNG/Default/${name}`, ['items'], 64),
    });
    const slots = pickThemeSlots(
      {
        style: 'hand-drawn',
        theme: theme({ style: 'hand-drawn', mainPack: lib, packs: [lib], compatiblePacks: [] }),
        packs: scribble,
        entries: ['sawblade', 'bag', 'star', 'pottery', 'cactus'].map(file),
        animations: [],
        views: ['side'],
      },
      ['enemy', 'coin', 'gem', 'decor', 'decor2'],
    );
    expect(slots.enemy?.assetId).toBe(`${lib}/PNG/Default/sawblade`);
    expect(slots.coin?.assetId).toBe(`${lib}/PNG/Default/bag`);
    expect(slots.gem?.assetId).toBe(`${lib}/PNG/Default/star`);
    expect(slots.decor?.assetId).toBe(`${lib}/PNG/Default/pottery`);
    expect(slots.decor2?.assetId).toBe(`${lib}/PNG/Default/cactus`);
  });
});

describe('pickThemeSlots: roles reserved for their own theme (GB-033)', () => {
  const lib = 'kenney-rpg-urban-pack';
  const urbanPacks = new Map([
    [lib, pack(lib, { styles: ['pixel-art'], views: ['topdown'], themes: ['city'] })],
    ['desert-pack', pack('desert-pack', { styles: ['pixel-art'], views: ['topdown'] })],
  ]);
  const walkers = [375, 402].map((n) => ({
    ...sprite(lib, `Tiles/tile_${String(n).padStart(4, '0')}`, ['characters'], 16),
    kind: 'tileset' as const,
  }));
  const pick = (mainPack: string, packsOfTheme: string[], compatible: string[]) =>
    pickThemeSlots(
      {
        style: 'pixel-art',
        theme: theme({
          style: 'pixel-art',
          views: ['topdown'],
          mainPack,
          packs: packsOfTheme,
          compatiblePacks: compatible,
        }),
        packs: urbanPacks,
        entries: walkers,
        animations: [],
        views: ['topdown'],
      },
      ['enemy'],
    );

  it('plays the pedestrians of the urban pack in a city theme', () => {
    expect(pick(lib, [lib], []).enemy?.animation?.frames).toHaveLength(2);
  });

  it('does not lend them to a desert theme that only lists the pack as compatible', () => {
    expect(pick('desert-pack', ['desert-pack'], [lib]).enemy).toBeUndefined();
  });
});

describe('pickThemeSlots: base pack enemies and Desert Shooter monsters (GB-052, GB-056)', () => {
  const tile = (library: string, dir: string, n: number): AssetManifestEntry => ({
    ...sprite(library, `${dir}/tile_${String(n).padStart(4, '0')}`, ['tiles'], 24),
    kind: 'tileset',
  });

  it('lends the walking enemies of the base Pixel Platformer pack to a theme whose pack has none', () => {
    const packs = new Map([
      [
        'kenney-pixel-platformer',
        pack('kenney-pixel-platformer', {
          styles: ['pixel-art'],
          views: ['side'],
          resolution: 'small',
        }),
      ],
      [
        'kenney-pixel-platformer-food-expansion',
        pack('kenney-pixel-platformer-food-expansion', {
          styles: ['pixel-art'],
          views: ['side'],
          resolution: 'small',
        }),
      ],
    ]);
    const food = theme({
      id: 'food',
      style: 'pixel-art',
      views: ['side'],
      mainPack: 'kenney-pixel-platformer-food-expansion',
      packs: ['kenney-pixel-platformer-food-expansion'],
      compatiblePacks: ['kenney-pixel-platformer'],
    });
    const entries = [15, 16, 21, 22].map((n) =>
      tile('kenney-pixel-platformer', 'Tiles/Characters', n),
    );
    const slots = pickThemeSlots(
      { style: 'pixel-art', theme: food, packs, entries, animations: [], views: ['side'] },
      ['enemy', 'enemy2'],
    );
    expect(slots.enemy?.animation?.frames.map((f) => f.path)).toEqual([
      'kenney-pixel-platformer/Tiles/Characters/tile_0015.png',
      'kenney-pixel-platformer/Tiles/Characters/tile_0016.png',
    ]);
    expect(slots.enemy?.pixelArt).toBe(true);
    expect(slots.enemy2?.animation?.frames[0]?.path).toContain('tile_0021');
  });

  it('draws the monsters and the scenery of the Desert Shooter pack from the pack itself', () => {
    const id = 'kenney-desert-shooter-pack';
    const packs = new Map([
      [id, pack(id, { styles: ['pixel-art'], views: ['topdown'], resolution: 'small' })],
    ]);
    const desert = theme({
      id: 'desert',
      style: 'pixel-art',
      views: ['topdown'],
      mainPack: id,
      packs: [id],
      compatiblePacks: [],
    });
    const entries = [
      ...[12, 13, 14, 8, 9, 10].map((n) => tile(id, 'PNG/Enemies/Tiles', n)),
      ...[63, 58, 81].map((n) => tile(id, 'PNG/Tiles/Tiles', n)),
    ];
    const slots = pickThemeSlots(
      { style: 'pixel-art', theme: desert, packs, entries, animations: [], views: ['topdown'] },
      ['enemy', 'enemy2', 'decor', 'decor2'],
    );
    expect(slots.enemy?.animation?.frames).toHaveLength(3);
    expect(slots.enemy?.animation?.frames[0]?.path).toBe(`${id}/PNG/Enemies/Tiles/tile_0012.png`);
    expect(slots.enemy2?.animation?.frames[0]?.path).toBe(`${id}/PNG/Enemies/Tiles/tile_0008.png`);
    expect(slots.decor?.url).toBe(`/assets/${id}/PNG/Tiles/Tiles/tile_0063.png`);
    expect(slots.decor2?.url).toContain('tile_0058');
  });

  it('gives the Desert Shooter monsters their squashed picture and a key as coin (GB-067, GB-068)', () => {
    const id = 'kenney-desert-shooter-pack';
    const packs = new Map([
      [id, pack(id, { styles: ['pixel-art'], views: ['topdown'], resolution: 'small' })],
    ]);
    const desert = theme({
      id: 'desert',
      style: 'pixel-art',
      views: ['topdown'],
      mainPack: id,
      packs: [id],
      compatiblePacks: [],
    });
    const entries = [
      ...[12, 13, 14, 15].map((n) => tile(id, 'PNG/Enemies/Tiles', n)),
      ...[201, 198].map((n) => tile(id, 'PNG/Tiles/Tiles', n)),
    ];
    const slots = pickThemeSlots(
      { style: 'pixel-art', theme: desert, packs, entries, animations: [], views: ['topdown'] },
      ['enemy', 'coin', 'coin2'],
    );
    expect(slots.enemy?.hurtUrl).toBe(`/assets/${id}/PNG/Enemies/Tiles/tile_0015.png`);
    expect(slots.coin?.url).toBe(`/assets/${id}/PNG/Tiles/Tiles/tile_0201.png`);
    expect(slots.coin2?.url).toContain('tile_0198');
  });

  it('keeps a still enemy without squashed picture as it is (GB-068)', () => {
    const id = 'kenney-pixel-platformer';
    const packs = new Map([
      [id, pack(id, { styles: ['pixel-art'], views: ['side'], resolution: 'small' })],
    ]);
    const th = theme({
      id: 'grassland',
      style: 'pixel-art',
      views: ['side'],
      mainPack: id,
      packs: [id],
      compatiblePacks: [],
    });
    const entries = [15, 16, 17, 21, 22].map((n) => tile(id, 'Tiles/Characters', n));
    const slots = pickThemeSlots(
      { style: 'pixel-art', theme: th, packs, entries, animations: [], views: ['side'] },
      ['enemy', 'enemy2'],
    );
    expect(slots.enemy?.hurtUrl).toContain('tile_0017');
    // The big robot's squashed tile (23) is not in the index: no hurt picture, no error.
    expect(slots.enemy2?.hurtUrl).toBeUndefined();
    expect(slots.enemy2?.animation?.frames).toHaveLength(2);
  });

  it('borrows the purse of the platformer expansion as coin of Scribble Dungeons (GB-066)', () => {
    const dun = 'kenney-scribble-dungeons';
    const lib = 'kenney-scribble-platformer-expansion';
    const packs = new Map([
      [dun, pack(dun, { styles: ['hand-drawn'], views: ['topdown'], resolution: 'large' })],
      [lib, pack(lib, { styles: ['hand-drawn'], views: ['side'], resolution: 'large' })],
    ]);
    const th = theme({
      id: 'dungeon',
      style: 'hand-drawn',
      views: ['topdown'],
      mainPack: dun,
      packs: [dun],
      compatiblePacks: [],
    });
    const entries = [sprite(lib, `PNG/Default/bag`, ['items'], 64)];
    const slots = pickThemeSlots(
      { style: 'hand-drawn', theme: th, packs, entries, animations: [], views: ['topdown'] },
      ['coin'],
    );
    expect(slots.coin?.assetId).toBe(`${lib}/PNG/Default/bag`);
  });
});

describe('buildThemePreview', () => {
  const base = {
    packs: new Map([['main', pack('main', { resolution: 'tiny', tileSize: 16 })]]),
    entriesByLibrary: new Map<string, AssetManifestEntry[]>(),
    animationsByLibrary: new Map<string, AnimationEntry[]>(),
    heroes: [],
    previewPictures: () => [] as string[],
  };

  it('is valid and still usable with nothing but tiles', () => {
    const preview = buildThemePreview({
      ...base,
      theme: theme(),
      entriesByLibrary: new Map([
        [
          'main',
          [
            sprite('main', 'grassMid', ['tiles'], 16),
            sprite('main', 'tree', ['tiles'], 16),
            sprite('main', 'tilemap_packed', ['tiles'], 16),
          ],
        ],
      ]),
    });
    expect(ThemePreviewSchema.parse(preview)).toEqual(preview);
    expect(preview).toMatchObject({ kind: '2d', pixelated: true, tileSize: 16, items: [] });
    // A picture named after scenery is also shown standing on the ground (GB-048).
    expect(preview.decor).toEqual([{ frames: ['main/tree.png'], fps: 8 }]);
    // Decor and sheets come after the ground, sheets never.
    expect(preview.ground).toEqual(['main/grassMid.png', 'main/tree.png']);
    expect(preview.actor).toBeUndefined();
  });

  it('does not favour tile_0000 over other tiles of a pack (GB-119)', () => {
    const tile = (n: string) => ({
      ...sprite('main', `Tiles/tile_${n}`, ['tiles', 'tile'], 16),
      path: `main/Tiles/tile_${n}.png`,
    });
    const entriesByLibrary = new Map([['main', [tile('0000'), tile('fill')]]]);
    const preview = buildThemePreview({ ...base, theme: theme(), entriesByLibrary });
    // tile_0000 may be a bullet: a tile named like a fill comes first.
    expect(preview.ground[0]).toBe('main/Tiles/tile_fill.png');
  });

  it('never draws characters or interface as ground, and prefers the pack ground tiles (GB-027)', () => {
    const numbered = (folder: string, tag: string) => ({
      ...sprite('main', `${folder}/tile_0000`, ['tiles', 'tile', tag], 16),
      path: `main/PNG/${folder}/Tiles/tile_0000.png`,
    });
    const entriesByLibrary = new Map([
      [
        'main',
        [
          numbered('Enemies', 'enemies'),
          numbered('Interface', 'interface'),
          numbered('Players', 'players'),
          numbered('Tiles', 'terrain'),
        ],
      ],
    ]);
    const heuristic = buildThemePreview({ ...base, theme: theme(), entriesByLibrary });
    expect(heuristic.ground).toEqual(['main/PNG/Tiles/Tiles/tile_0000.png']);
    const curated = buildThemePreview({
      ...base,
      packs: new Map([
        ['main', pack('main', { groundTiles: ['main/PNG/Tiles/Tiles/tile_0065.png'] })],
      ]),
      theme: theme(),
      entriesByLibrary,
    });
    expect(curated.ground).toEqual(['main/PNG/Tiles/Tiles/tile_0065.png']);
    const none = buildThemePreview({
      ...base,
      packs: new Map([['main', pack('main', { groundTiles: [] })]]),
      theme: theme(),
      entriesByLibrary,
    });
    expect(none.ground).toEqual([]);
  });

  it('shows the hero, enemy, items and scenery of the theme, and a hero of the style when needed (GB-048)', () => {
    const preview = buildThemePreview({
      ...base,
      packs: new Map([
        ['main', pack('main', { styles: ['pixel-art'], resolution: 'tiny' })],
        ['extra', pack('extra', { styles: ['pixel-art'], resolution: 'tiny' })],
        ['elsewhere', pack('elsewhere', { styles: ['pixel-art'], views: ['side'] })],
      ]),
      theme: theme({ style: 'pixel-art' }),
      entriesByLibrary: new Map([
        [
          'main',
          [
            sprite('main', 'coinGold', ['items'], 16),
            sprite('main', 'bush', ['tiles'], 16),
            sprite('main', 'gemRed', ['items'], 16),
          ],
        ],
      ]),
      animationsByLibrary: new Map([['extra', [anim('extra', 'slime', 'walk', 2)]]]),
      heroes: [
        {
          id: 'elsewhere/h',
          library: 'elsewhere',
          origin: 'library',
          dimension: '2d',
          views: ['side'],
          name: { fr: 'H', en: 'H' },
          tags: [],
          image: 'elsewhere/h.png',
          facing: 'side',
          license: 'CC0',
          source: 'https://kenney.nl/',
        },
      ],
    });
    expect(ThemePreviewSchema.parse(preview)).toEqual(preview);
    // The enemy comes from the compatible pack, the items and scenery from the theme pack.
    expect(preview.enemy?.frames).toEqual(['extra/slime_1.png', 'extra/slime_2.png']);
    expect(preview.items.map((i) => i.frames[0])).toEqual(['main/coinGold.png', 'main/gemRed.png']);
    expect(preview.decor.map((i) => i.frames[0])).toEqual(['main/bush.png']);
    // No hero in the theme or compatible packs: one of the same style walks across.
    expect(preview.actor?.frames).toEqual(['elsewhere/h.png']);
  });

  it('reads raw library paths back from escaped slot URLs (GB-032)', () => {
    const preview = buildThemePreview({
      ...base,
      theme: theme(),
      entriesByLibrary: new Map([['main', [sprite('main', 'coin (1)', ['items'], 16)]]]),
    });
    expect(preview.items[0]?.frames).toEqual(['main/coin (1).png']);
  });

  it('shows the preview pictures of the packs of a 3D theme', () => {
    const preview = buildThemePreview({
      ...base,
      theme: theme({ dimension: '3d', style: 'cartoon-3d', views: ['3d'], packs: ['main', 'b'] }),
      previewPictures: (id) => [`${id}/Preview.png`, `${id}/Sample.png`],
    });
    expect(preview.kind).toBe('3d');
    expect(preview.pictures).toEqual([
      'main/Preview.png',
      'main/Sample.png',
      'b/Preview.png',
      'b/Sample.png',
    ]);
  });
});

describe('findPackPictures', () => {
  it('finds Previews/*.png, then a root Preview file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gb-previews-'));
    try {
      mkdirSync(join(dir, 'kit', 'Previews'), { recursive: true });
      writeFileSync(join(dir, 'kit', 'Previews', 'a.png'), 'x');
      writeFileSync(join(dir, 'kit', 'Previews', 'b.png'), 'x');
      expect(findPackPictures(dir, 'kit')).toEqual(['kit/Previews/a.png', 'kit/Previews/b.png']);
      mkdirSync(join(dir, 'nature'), { recursive: true });
      writeFileSync(join(dir, 'nature', 'Preview_1.jpg'), 'x');
      expect(findPackPictures(dir, 'nature')).toEqual(['nature/Preview_1.jpg']);
      expect(findPackPictures(dir, 'missing')).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('pickGroundSlot (GB-057)', () => {
  const top = (id: string, over: Partial<PackEntry> = {}) =>
    pack(id, { styles: ['pixel-art'], views: ['topdown'], resolution: 'tiny', ...over });
  const tile = (library: string, file: string): AssetManifestEntry => ({
    ...sprite(library, file, ['tiles'], 16),
    kind: 'tileset',
  });
  const desert = theme({
    id: 'desert',
    style: 'pixel-art',
    views: ['topdown'],
    mainPack: 'sand-top',
    packs: ['sand-top', 'sand-side'],
    compatiblePacks: [],
  });
  const source = (over: Partial<Parameters<typeof pickGroundSlot>[0]> = {}) => ({
    style: 'pixel-art',
    theme: desert,
    packs: new Map([
      ['sand-top', top('sand-top')],
      ['sand-side', pack('sand-side', { styles: ['pixel-art'], views: ['side'] })],
    ]),
    entries: [tile('sand-top', 'Tiles/water'), tile('sand-top', 'Tiles/sandMid')],
    animations: [],
    views: ['topdown'],
    ...over,
  });

  it('takes a walkable ground tile of the pack that shows the view, never water', () => {
    const slot = pickGroundSlot(source());
    expect(slot?.url).toBe('/assets/sand-top/Tiles/sandMid.png');
    expect(slot).toMatchObject({ pixelArt: true, credit: { source: 'https://kenney.nl/' } });
  });

  it('prefers the tiles picked by eye in sources.json (numbered tiles)', () => {
    const packs = new Map([
      ['sand-top', top('sand-top', { groundTiles: ['sand-top/Tiles/tile_0064.png'] })],
    ]);
    const slot = pickGroundSlot(
      source({
        packs,
        entries: [tile('sand-top', 'Tiles/tile_0064'), tile('sand-top', 'Tiles/tile_0001')],
      }),
    );
    expect(slot?.url).toBe('/assets/sand-top/Tiles/tile_0064.png');
  });

  it('has no ground when the theme has no tile for the view (the game keeps its colour)', () => {
    expect(
      pickGroundSlot(source({ views: ['side'], entries: [tile('sand-top', 'Tiles/sandMid')] })),
    ).toBeUndefined();
    expect(pickGroundSlot(source({ entries: [] }))).toBeUndefined();
  });
});

describe('theme slots and scenes made of rectangles of a sheet (GB-064)', () => {
  const redux = 'kenney-platformer-art-pixel-redux';
  const oneBit = 'kenney-1-bit-pack';
  const sheet = (library: string, path: string): AssetManifestEntry => ({
    ...sprite(library, path.replace(/\.png$/, ''), ['spritesheet'], 692),
    path: `${library}/${path}`,
    id: `${library}/${path}`,
  });
  const sheetPacks = new Map([
    // `large` like the real index says: a sheet is big, its pictures are pixel art all the same.
    [redux, pack(redux, { styles: ['pixel-art'], views: ['side'], resolution: 'large' })],
    [oneBit, pack(oneBit, { styles: ['pixel-art'], views: ['topdown'], resolution: 'large' })],
  ]);
  const grass = theme({
    style: 'pixel-art',
    mainPack: redux,
    packs: [redux],
    compatiblePacks: [],
  });
  const entries = [
    sheet(redux, 'spritesheet.png'),
    sheet(oneBit, 'Tilesheet/colored_transparent_packed.png'),
  ];
  const pick = (keys: string[]) =>
    pickThemeSlots(
      {
        style: 'pixel-art',
        theme: grass,
        packs: sheetPacks,
        entries,
        animations: [],
        views: ['side'],
      },
      keys,
    );

  it('plays an enemy of a sheet as an animation of rectangles, background keyed out', () => {
    const { enemy } = pick(['enemy']);
    expect(enemy?.url).toBe(`/assets/${redux}/spritesheet.png`);
    expect(enemy?.pixelArt).toBe(true);
    expect(enemy?.animation?.keyColor).toBe('#5e81a2');
    expect(enemy?.animation?.frames).toHaveLength(2);
    for (const f of enemy?.animation?.frames ?? []) {
      expect(f.path).toBe(`${redux}/spritesheet.png`);
      expect(f.w).toBeGreaterThan(0);
    }
    expect(enemy?.animation?.width).toBeGreaterThanOrEqual(13);
  });

  it('gives a still picture of a sheet as a one-frame animation, a different one per slot', () => {
    const slots = pick(['coin', 'gem', 'decor', 'decor2', 'decor3']);
    expect(slots.coin?.animation?.frames).toHaveLength(1);
    expect(slots.coin?.animation?.frames[0]).toMatchObject({ x: 421, y: 53, w: 11, h: 11 });
    const rects = [slots.decor, slots.decor2, slots.decor3].map((s) => {
      const f = s?.animation?.frames[0];
      return `${f?.x},${f?.y}`;
    });
    expect(new Set(rects).size).toBe(3);
    // The sheet itself is never taken for a lone picture.
    expect(Object.values(slots).every((s) => !!s?.animation)).toBe(true);
  });

  it('leaves a pack without its sheet in the manifest alone', () => {
    const slots = pickThemeSlots(
      {
        style: 'pixel-art',
        theme: grass,
        packs: sheetPacks,
        entries: [],
        animations: [],
        views: ['side'],
      },
      ['enemy', 'coin'],
    );
    expect(slots).toEqual({});
  });

  it('shows the rectangles in the scene of a theme card, and the hero of the sheet', () => {
    const hero = HeroEntrySchema.parse({
      id: `${redux}/green`,
      library: redux,
      dimension: '2d',
      views: ['side'],
      name: { fr: 'Petit martien vert', en: 'Little green martian' },
      tags: ['2d'],
      image: `${redux}/spritesheet.png`,
      imageRect: { x: 441, y: 2, w: 17, h: 21 },
      frames: {
        idle: [`${redux}/spritesheet.png`],
        walk: [`${redux}/spritesheet.png`, `${redux}/spritesheet.png`],
      },
      frameRects: {
        idle: [{ x: 441, y: 2, w: 17, h: 21 }],
        walk: [
          { x: 441, y: 2, w: 17, h: 21 },
          { x: 464, y: 2, w: 16, h: 21 },
        ],
      },
      keyColor: '#5e81a2',
      facing: 'front',
      pixelArt: true,
      license: 'CC0',
      source: 'https://kenney.nl/',
    });
    const preview = buildThemePreview({
      theme: grass,
      packs: sheetPacks,
      entriesByLibrary: new Map([[redux, [entries[0]!]]]),
      animationsByLibrary: new Map(),
      heroes: [hero],
      previewPictures: () => [],
    });
    expect(ThemePreviewSchema.safeParse(preview).success).toBe(true);
    expect(preview.actor?.rects).toHaveLength(2);
    expect(preview.actor?.keyColor).toBe('#5e81a2');
    expect(preview.enemy?.rects?.length).toBeGreaterThan(0);
    expect(preview.enemy?.frames.every((f) => f === `${redux}/spritesheet.png`)).toBe(true);
    expect(preview.items[0]?.rects).toHaveLength(1);
    expect(preview.decor.length).toBeGreaterThan(0);
  });
});
