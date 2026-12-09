import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildPackIndex,
  type AnimationEntry,
  type PackEntry,
  type PackIndex,
  type Project,
} from '@game-builder/shared';
import {
  getAnimation,
  searchAssets,
  themeInfo,
  type AssetToolDeps,
} from '../src/agent/asset-tools';
import { resolveThemeContext, type ThemeContext } from '../src/agent/theme-context';
import { AnimationIndex } from '../src/assets/animation-index';
import { AssetIndex } from '../src/assets/asset-index';

function pack(over: Partial<PackEntry> & { id: string }): PackEntry {
  return {
    name: over.id,
    page: 'https://kenney.nl/',
    kind: 'sprite',
    entries: 10,
    checksum: 'c',
    role: 'theme',
    dimension: '2d',
    styles: ['cartoon'],
    themes: ['grassland'],
    views: ['side'],
    resolution: 'medium',
    contents: ['characters', 'enemies', 'tiles'],
    usable: true,
    classification: { source: 'names', confidence: 0.9, uncertain: false, reasons: [] },
    compatible: [],
    ...over,
  };
}

const PACKS: PackIndex = buildPackIndex(
  [
    pack({ id: 'cartoon-grass', name: 'Cartoon Grass', animations: 2 }),
    pack({
      id: 'cartoon-items',
      name: 'Cartoon Items',
      role: 'support',
      themes: [],
      views: [],
      contents: ['items'],
    }),
    pack({ id: 'pixel-grass', name: 'Pixel Grass', styles: ['pixel-art'], resolution: 'tiny' }),
    pack({
      id: 'cartoon-desert',
      name: 'Cartoon Desert',
      themes: ['desert'],
      views: ['topdown'],
    }),
    pack({ id: 'sounds', role: 'audio', dimension: null, styles: [], themes: [], views: [] }),
  ],
  '2026-12-07T10:00:00.000Z',
);

const entry = (library: string, name: string, kind = 'sprite', tags: string[] = []) => ({
  id: `${library}/${name}`,
  library,
  path: `${library}/${name}.${kind === 'sound' ? 'ogg' : 'png'}`,
  kind,
  tags: [name.split('_')[0]!, ...tags],
  license: 'CC0',
  source: 'https://kenney.nl/',
  ...(kind === 'sprite' && { width: 64, height: 64 }),
});

const MANIFEST = [
  entry('pixel-grass', 'coin'),
  entry('cartoon-items', 'coin'),
  entry('cartoon-grass', 'coin'),
  entry('cartoon-grass', 'bee'),
  entry('cartoon-grass', 'bee_move'),
  entry('cartoon-desert', 'coin'),
  entry('sounds', 'coin', 'sound'),
  // GB-100: a car assembled from several tiles, found by the tags of its element.
  {
    id: 'pixel-grass/_composed/car-green-right',
    library: 'pixel-grass',
    path: 'pixel-grass/_composed/car-green-right.png',
    kind: 'sprite',
    tags: ['composed', 'car', 'vehicle', 'green'],
    license: 'CC0',
    source: 'https://kenney.nl/',
    width: 36,
    height: 24,
  },
];

const anim = (library: string, subject: string, action: AnimationEntry['action']) =>
  ({
    id: `${library}/anim/${subject}-${action}`,
    library,
    subject,
    action,
    kind: 'sprite',
    origin: 'pair',
    image: `${library}/${subject}.png`,
    frames: [{ path: `${library}/${subject}.png` }, { path: `${library}/${subject}_move.png` }],
    width: 64,
    height: 64,
    fps: 8,
    loop: true,
    tags: ['cartoon', subject, action],
    license: 'CC0',
    source: 'https://kenney.nl/',
  }) as AnimationEntry;

let dir: string;
let deps: AssetToolDeps;

const project = (over: Partial<Project> = {}): Project => ({
  id: 'my-game',
  name: 'Mon jeu',
  emoji: '🚀',
  dimension: '2d',
  genre: 'platformer',
  style: 'cartoon',
  theme: 'grassland',
  templateId: 'platformer-2d',
  wizard: {},
  locale: 'fr',
  createdAt: '2026-12-07T10:00:00.000Z',
  updatedAt: '2026-12-07T10:00:00.000Z',
  ...over,
});

async function withTheme(over: Partial<Project> = {}): Promise<AssetToolDeps> {
  const themeContext = await resolveThemeContext(project(over), { index: async () => PACKS }, 'fr');
  return { ...deps, themeContext };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gb-asset-tools-'));
  mkdirSync(join(dir, 'assets'), { recursive: true });
  const assetsDir = join(dir, 'assets');
  writeFileSync(
    join(assetsDir, 'manifest.json'),
    JSON.stringify({ version: 1, generatedAt: '2026-12-07T10:00:00.000Z', entries: MANIFEST }),
  );
  writeFileSync(
    join(assetsDir, 'animations.json'),
    JSON.stringify({
      version: 1,
      generatedAt: '2026-12-07T10:00:00.000Z',
      animations: [
        anim('cartoon-grass', 'bee', 'move'),
        anim('pixel-grass', 'coin', 'spin'),
        anim('cartoon-desert', 'scorpion', 'walk'),
      ],
    }),
  );
  deps = {
    assets: new AssetIndex(assetsDir),
    animations: new AnimationIndex(assetsDir),
    packs: { index: async () => PACKS },
    gameDir: join(dir, 'game'),
  };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

type LooseResult = {
  scope: string;
  note?: string;
  total?: number;
  entries?: { id: string; pack: string; fit?: string }[];
  animations?: { id: string; subject: string; fit?: string }[];
};
const search = async (...args: Parameters<typeof searchAssets>) =>
  (await searchAssets(...args)) as unknown as LooseResult;

const packsOf = (r: { entries?: { pack: string }[] }) => (r.entries ?? []).map((e) => e.pack);

describe('search_assets without a theme (previous behaviour)', () => {
  it('searches every pack, no fit, scope all', async () => {
    const result = await search(deps, { query: 'coin' });
    expect(result.scope).toBe('all');
    expect(new Set(packsOf(result))).toEqual(
      new Set(['pixel-grass', 'cartoon-items', 'cartoon-grass', 'cartoon-desert', 'sounds']),
    );
    expect(result.entries!.every((e) => !('fit' in e))).toBe(true);
  });

  it('adds the pack and the animations of the pictures found', async () => {
    const result = await search(deps, { query: 'bee' });
    expect(result.entries!.map((e) => e.id).sort()).toEqual([
      'cartoon-grass/bee',
      'cartoon-grass/bee_move',
    ]);
    expect(result.animations).toHaveLength(1);
    expect(result.animations![0]).toMatchObject({
      id: 'cartoon-grass/anim/bee-move',
      pack: 'cartoon-grass',
      subject: 'bee',
      action: 'move',
      frameCount: 2,
      fps: 8,
      loop: true,
      image: '/assets/cartoon-grass/bee.png',
    });
  });

  it('filters by style, view and theme through the pack index', async () => {
    const pixel = await search(deps, { query: 'coin', kind: 'sprite', style: 'pixel-art' });
    expect(packsOf(pixel)).toEqual(['pixel-grass']);
    const topdown = await search(deps, { query: 'coin', kind: 'sprite', view: 'topdown' });
    expect(packsOf(topdown)).toEqual(['cartoon-desert']);
    const desert = await search(deps, { query: 'coin', kind: 'sprite', theme: 'desert' });
    expect(packsOf(desert)).toEqual(['cartoon-desert']);
  });

  it('finds an assembled composed element by its tags, in English or French (GB-100)', async () => {
    for (const query of ['car', 'vehicle', 'voiture']) {
      const result = await search(deps, { query, kind: 'sprite' });
      // Best match first (a short word may also match longer ones, `car` and `cartoon`).
      expect(result.entries![0]!.id, query).toBe('pixel-grass/_composed/car-green-right');
    }
    const composed = await search(deps, { query: 'composed' });
    expect(composed.total).toBe(1);
  });

  it('keeps only animated pictures with animated: true', async () => {
    const result = await search(deps, { animated: true });
    expect(result.entries!.map((e) => e.id).sort()).toEqual([
      'cartoon-grass/bee',
      'cartoon-grass/bee_move',
      'pixel-grass/coin',
    ]);
  });
});

describe('search_assets with a theme', () => {
  it('defaults to theme packs first, then compatible packs, never incompatible ones', async () => {
    const result = await search(await withTheme(), { query: 'coin', kind: 'sprite' });
    expect(result.scope).toBe('compatible');
    expect(result.entries!.map((e) => [e.pack, e.fit])).toEqual([
      ['cartoon-grass', 'theme'],
      ['cartoon-items', 'compatible'],
    ]);
  });

  it('scope theme keeps the theme packs only', async () => {
    const result = await search(await withTheme(), {
      query: 'coin',
      kind: 'sprite',
      scope: 'theme',
    });
    expect(packsOf(result)).toEqual(['cartoon-grass']);
  });

  it('scope all returns the other packs last, marked other', async () => {
    const result = await search(await withTheme(), {
      query: 'coin',
      kind: 'sprite',
      scope: 'all',
    });
    const fits = result.entries!.map((e) => e.fit);
    expect(fits.slice(0, 2)).toEqual(['theme', 'compatible']);
    expect(fits.slice(2).every((f) => f === 'other')).toBe(true);
    expect(packsOf(result)).toContain('pixel-grass');
  });

  it('never hides sounds (out of themes) and honours an explicit pack', async () => {
    const themed = await withTheme();
    const sounds = await search(themed, { query: 'coin', kind: 'sound' });
    expect(packsOf(sounds)).toEqual(['sounds']);
    const explicit = await search(themed, { query: 'coin', pack: 'pixel-grass' });
    expect(packsOf(explicit)).toEqual(['pixel-grass']);
    expect(explicit.entries![0]!.fit).toBe('other');
  });

  it('lists animations of the theme packs and finds them with kind animation', async () => {
    const themed = await withTheme();
    const animated = await search(themed, { animated: true });
    expect(animated.entries!.every((e) => e.pack === 'cartoon-grass')).toBe(true);
    expect(animated.animations!.map((a) => a.id)).toEqual(['cartoon-grass/anim/bee-move']);

    const only = await search(themed, { kind: 'animation', query: 'bee' });
    expect(only.entries).toBeUndefined();
    expect(only.animations!.map((a) => [a.id, a.fit])).toEqual([
      ['cartoon-grass/anim/bee-move', 'theme'],
    ]);
    // A pixel-art animation is out of scope until scope all is asked for.
    const none = await search(themed, { kind: 'animation', query: 'coin' });
    expect(none.animations).toEqual([]);
    const all = await search(themed, { kind: 'animation', query: 'coin', scope: 'all' });
    expect(all.animations!.map((a) => [a.id, a.fit])).toEqual([
      ['pixel-grass/anim/coin-spin', 'other'],
    ]);
  });

  it('understands French words for animations (abeille)', async () => {
    const result = await search(await withTheme(), { kind: 'animation', query: 'abeille' });
    expect(result.animations!.map((a) => a.subject)).toEqual(['bee']);
  });

  it('an invented theme has no pack: nothing visual by default, a note says to draw', async () => {
    const result = await search(await withTheme({ theme: 'invented' }), {
      query: 'coin',
      kind: 'sprite',
    });
    expect(result.entries).toEqual([]);
    expect(result.note).toMatch(/draw/);
  });

  it('a theme missing from the index does not block the search', async () => {
    const themed = await withTheme({ theme: 'castle' });
    const result = await search(themed, { query: 'coin', kind: 'sprite' });
    expect(result.scope).toBe('all');
    expect(result.entries!.length).toBe(4);
  });
});

describe('get_animation', () => {
  it('returns frames, urls and snippets for /vendor/gb-anim.js', async () => {
    const result = await getAnimation(deps, 'cartoon-grass/anim/bee-move');
    expect(result).toMatchObject({
      id: 'cartoon-grass/anim/bee-move',
      subject: 'bee',
      frameCount: 2,
      frameUrls: ['/assets/cartoon-grass/bee.png', '/assets/cartoon-grass/bee_move.png'],
      data: { fps: 8, loop: true, width: 64, height: 64 },
    });
    const { snippets } = result as { snippets: { phaser: string; canvas: string } };
    expect(snippets.phaser).toContain("from '/vendor/gb-anim.js'");
    expect(snippets.phaser).toContain('ANIM_BEE_MOVE');
    expect(snippets.phaser).toContain("loadAnimation(this, ANIM_BEE_MOVE, 'bee-move')");
    expect(snippets.canvas).toContain('drawAnimationFrame');
  });

  it('reports rectangles of atlas frames and unknown ids', async () => {
    const rectAnim = anim('cartoon-grass', 'bat', 'fly');
    rectAnim.frames = [
      { path: 'cartoon-grass/sheet.png', x: 0, y: 0, w: 32, h: 32 },
      { path: 'cartoon-grass/sheet.png', x: 32, y: 0, w: 32, h: 32 },
    ];
    const custom = { ...deps, animations: { ...deps.animations!, get: async () => rectAnim } };
    const result = await getAnimation(custom, rectAnim.id);
    expect((result as { frameRects: unknown }).frameRects).toEqual([
      [0, 0, 32, 32],
      [32, 0, 32, 32],
    ]);
    expect(await getAnimation(deps, 'nope')).toHaveProperty('error');
  });
});

describe('theme_info', () => {
  it('describes the theme packs and compatible packs', async () => {
    const result = await themeInfo(await withTheme());
    expect(result).toMatchObject({
      theme: { id: 'grassland', name: 'Prairie', style: 'cartoon', views: ['side'] },
      mainPack: 'cartoon-grass',
    });
    const r = result as {
      themePacks: { id: string; contents: string[]; animations?: number }[];
      compatiblePacks: { id: string }[];
    };
    expect(r.themePacks[0]).toMatchObject({
      id: 'cartoon-grass',
      contents: ['characters', 'enemies', 'tiles'],
      animations: 2,
    });
    expect(r.compatiblePacks.map((p) => p.id)).toEqual(['cartoon-items']);
  });

  it('gives the description of an invented theme and nothing without a theme', async () => {
    const invented = await themeInfo(
      await withTheme({ theme: 'invented', wizard: { 'theme.customText': 'une crêperie' } }),
    );
    expect(invented).toMatchObject({
      theme: { id: 'invented', description: 'une crêperie' },
      themePacks: [],
      compatiblePacks: [],
    });
    expect(await themeInfo(deps)).toMatchObject({ theme: null });
  });
});

describe('resolveThemeContext', () => {
  const ctx = (c: ThemeContext | null) => c?.themePacks;

  it('is null without a theme and tolerates a missing pack index', async () => {
    expect(
      await resolveThemeContext(project({ theme: null }), { index: async () => PACKS }, 'fr'),
    ).toBe(null);
    expect(ctx(await resolveThemeContext(project(), undefined, 'fr'))).toEqual([]);
  });

  it('matches the style of the project, not another style of the same theme', async () => {
    const pixel = await resolveThemeContext(
      project({ style: 'pixel-art' }),
      { index: async () => PACKS },
      'en',
    );
    expect(pixel).toMatchObject({ themePacks: ['pixel-grass'], label: 'Grassland' });
  });
});
