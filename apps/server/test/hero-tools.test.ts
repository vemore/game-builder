import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AssetSlotsFileSchema,
  buildPackIndex,
  heroSlotValue,
  type HeroEntry,
  type PackEntry,
  type Project,
} from '@game-builder/shared';
import { createAssetMcpServer } from '../src/agent/asset-tools';
import { searchHeroes, setHero, type HeroToolDeps } from '../src/agent/hero-tools';
import {
  ALLOWED_TOOLS,
  BASE_ALLOWED_TOOLS,
  MODIFYING_TOOLS,
  checkToolCall,
} from '../src/agent/path-guard';
import { AssetIndex } from '../src/assets/asset-index';
import { HeroIndex } from '../src/assets/hero-index';
import { renderPrompt } from '../src/agent/prompts';

function pack(id: string, styles: PackEntry['styles']): PackEntry {
  return {
    id,
    name: id,
    page: 'https://kenney.nl/',
    kind: 'sprite',
    entries: 10,
    checksum: 'c',
    role: 'theme',
    dimension: '2d',
    styles,
    themes: ['grassland'],
    views: ['side'],
    resolution: 'medium',
    contents: ['characters'],
    usable: true,
    classification: { source: 'names', confidence: 0.9, uncertain: false, reasons: [] },
    compatible: [],
  } as PackEntry;
}

const PACKS = buildPackIndex(
  [pack('cartoon-pack', ['cartoon']), pack('pixel-pack', ['pixel-art'])],
  '2026-12-08T10:00:00.000Z',
);

const hero = (over: Partial<HeroEntry> & { id: string; library: string }): HeroEntry =>
  ({
    origin: 'library',
    dimension: '2d',
    views: ['side'],
    name: { fr: over.id, en: over.id },
    tags: ['hero'],
    image: `${over.library}/${over.id}.png`,
    facing: 'side',
    license: 'CC0',
    source: 'https://kenney.nl/',
    ...over,
  }) as HeroEntry;

const HEROES: HeroEntry[] = [
  hero({
    id: 'cartoon-pack/knight',
    library: 'cartoon-pack',
    frames: {
      idle: ['cartoon-pack/knight.png'],
      walk: ['cartoon-pack/knight_w1.png', 'cartoon-pack/knight_w2.png'],
    },
  }),
  hero({ id: 'cartoon-pack/statue', library: 'cartoon-pack', tags: ['statue'] }),
  hero({
    id: 'pixel-pack/robot',
    library: 'pixel-pack',
    pixelArt: true,
    tags: ['robot'],
    frames: {
      walk: ['pixel-pack/robot_1.png', 'pixel-pack/robot_2.png', 'pixel-pack/robot_3.png'],
    },
  }),
  hero({
    id: 'cartoon-pack/top-hero',
    library: 'cartoon-pack',
    views: ['topdown'],
    facing: 'rotate',
  }),
  // GB-064 / GB-065: a hero cut from a sheet, a ship drawn nose up (top-down games only).
  hero({
    id: 'sheet-pack/ninja',
    library: 'sheet-pack',
    views: ['topdown'],
    facing: 'front',
    image: 'sheet-pack/all.png',
    imageRect: { x: 16, y: 0, w: 16, h: 16 },
    frames: { walk: ['sheet-pack/all.png', 'sheet-pack/all.png'] },
    frameRects: {
      walk: [
        { x: 16, y: 0, w: 16, h: 16 },
        { x: 32, y: 0, w: 16, h: 16 },
      ],
    },
    keyColor: '#5e81a2',
  }),
  hero({
    id: 'sheet-pack/ship',
    library: 'sheet-pack',
    views: ['topdown'],
    facing: 'rotate-up',
  }),
  // GB-100: a car assembled from several tiles of a sheet, an ordinary still picture.
  hero({
    id: 'pixel-pack/car-green-right',
    library: 'pixel-pack',
    views: ['topdown'],
    facing: 'side',
    pixelArt: true,
    name: { fr: 'Voiture verte', en: 'Green car' },
    tags: ['2d', 'car', 'vehicle', 'green'],
    image: 'pixel-pack/_composed/car-green-right.png',
    frames: { idle: ['pixel-pack/_composed/car-green-right.png'] },
    composite: 'pixel-pack/car-green-right',
  }),
  hero({
    id: 'blocky/cube',
    library: 'blocky',
    dimension: '3d',
    views: ['3d'],
    model: 'blocky/cube.glb',
  }),
];

const project = (over: Partial<Project> = {}): Project => ({
  id: 'g',
  name: 'Jeu',
  emoji: '🚀',
  dimension: '2d',
  genre: 'platformer',
  style: 'cartoon',
  theme: null,
  templateId: 'platformer-2d',
  wizard: {},
  locale: 'fr',
  createdAt: '2026-12-08T10:00:00.000Z',
  updatedAt: '2026-12-08T10:00:00.000Z',
  ...over,
});

let dir: string;
let gameDir: string;
let heroes: HeroIndex;

const makeDeps = (
  over: Partial<Project> = {},
  extra: Partial<HeroToolDeps> = {},
): HeroToolDeps => ({
  heroes,
  packs: { index: async () => PACKS },
  gameDir,
  project: project(over),
  locale: 'fr',
  ...extra,
});

const readSlots = () =>
  AssetSlotsFileSchema.parse(JSON.parse(readFileSync(join(gameDir, 'assets.json'), 'utf8')));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gb-hero-tools-'));
  const assetsDir = join(dir, 'assets');
  gameDir = join(dir, 'game');
  mkdirSync(assetsDir, { recursive: true });
  mkdirSync(gameDir, { recursive: true });
  writeFileSync(
    join(assetsDir, 'heroes.json'),
    JSON.stringify({ version: 1, generatedAt: '2026-12-08T10:00:00.000Z', heroes: HEROES }),
  );
  writeFileSync(
    join(gameDir, 'assets.json'),
    JSON.stringify({
      schemaVersion: 1,
      slots: { coin: { url: '/assets/x/coin.png' }, hero: { url: 'uploads/me.png' } },
      theme: 'grassland',
    }),
  );
  heroes = new HeroIndex(assetsDir);
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('search_heroes (GB-088)', () => {
  it('lists the heroes of the index that suit the game, same-style first, animated flag', async () => {
    const r = await searchHeroes(makeDeps(), {});
    const ids = r.heroes.map((h) => h.id);
    // 2D side-view platformer: no top-down hero, no 3D model, no pixel-art hero (style scope).
    expect(ids).toEqual(['cartoon-pack/knight', 'cartoon-pack/statue']);
    expect(r.scope).toBe('style');
    expect(r.heroes[0]).toMatchObject({ animated: true, fit: 'compatible', pack: 'cartoon-pack' });
    expect(r.heroes[1]).toMatchObject({ animated: false });
    expect(r.currentHero).toBeUndefined();
  });

  it('finds animated heroes in the library, French or English words', async () => {
    const r = await searchHeroes(makeDeps({ style: 'pixel-art' }), {
      query: 'robot',
      animated: true,
    });
    expect(r.heroes.map((h) => h.id)).toEqual(['pixel-pack/robot']);
    expect(r.heroes[0]).toMatchObject({ pixelArt: true, animations: { walk: 3 } });
  });

  it('scope all adds other styles, flagged other and after the same style', async () => {
    const r = await searchHeroes(makeDeps(), { scope: 'all', animated: true });
    expect(r.heroes.map((h) => [h.id, h.fit])).toEqual([
      ['cartoon-pack/knight', 'compatible'],
      ['pixel-pack/robot', 'other'],
    ]);
  });

  it('tells what to do when no animated hero exists in the game style', async () => {
    const r = await searchHeroes(makeDeps({ genre: 'topdown-adventure' }), { animated: true });
    expect(r.total).toBe(0);
    expect(r.note).toMatch(/animate its walk in code/);
  });

  it('words that match nothing do not claim there is no animated hero', async () => {
    const r = await searchHeroes(makeDeps(), { query: 'zzzunknownword', animated: true });
    expect(r.total).toBe(0);
    expect(r.note).toMatch(/matches these words/);
    expect(r.note).not.toMatch(/animate its walk in code/);
  });

  it('keeps the animate-in-code note for a query when the style has no animated hero', async () => {
    const r = await searchHeroes(makeDeps({ genre: 'topdown-adventure' }), {
      query: 'zzzunknownword',
      animated: true,
    });
    expect(r.note).toMatch(/animate its walk in code/);
  });

  it('a 3D game gets models, flagged animated, and a 2D game never does', async () => {
    const r3 = await searchHeroes(
      makeDeps({ dimension: '3d', genre: 'explore-3d', style: null }),
      {},
    );
    expect(r3.heroes.map((h) => h.id)).toEqual(['blocky/cube']);
    expect(r3.heroes[0]).toMatchObject({ animated: true, model: true });
  });

  it('finds a composed car by its French name and sets it as an ordinary picture (GB-100)', async () => {
    const deps = makeDeps({ genre: 'topdown-adventure', style: 'pixel-art' });
    const found = await searchHeroes(deps, { query: 'voiture' });
    expect(found.heroes.map((h) => h.id)).toEqual(['pixel-pack/car-green-right']);
    expect(found.heroes[0]).toMatchObject({ animated: false, pixelArt: true });
    expect((await searchHeroes(deps, { query: 'car' })).heroes).toHaveLength(1);
    expect((await searchHeroes(deps, { query: 'véhicule' })).heroes).toHaveLength(1);
    await setHero(deps, 'pixel-pack/car-green-right');
    const slot = readSlots().slots.hero;
    expect(slot?.url).toBe('/assets/pixel-pack/_composed/car-green-right.png');
    expect(slot?.rects).toBeUndefined();
    expect(slot?.keyColor).toBeUndefined();
    expect(slot?.facing).toBe('side');
  });

  it('reports the current hero of assets.json', async () => {
    await setHero(makeDeps(), 'cartoon-pack/knight');
    const r = await searchHeroes(makeDeps(), { query: 'knight' });
    expect(r.currentHero).toBe('cartoon-pack/knight');
  });
});

describe('set_hero code check (GB-095)', () => {
  it('warns when src/ never reads the hero slot, and not when it does', async () => {
    mkdirSync(join(gameDir, 'src'), { recursive: true });
    writeFileSync(join(gameDir, 'index.html'), '<html></html>');
    writeFileSync(join(gameDir, 'src', 'main.js'), 'ctx.fillRect(0, 0, 10, 10);');
    const warned = await setHero(makeDeps(), 'cartoon-pack/knight');
    expect('note' in warned ? warned.note : '').toMatch(
      /WARNING: nothing in src\/ mentions readHero/,
    );
    writeFileSync(
      join(gameDir, 'src', 'main.js'),
      "import { readHero } from '/vendor/gb-hero.js';",
    );
    const ok = await setHero(makeDeps(), 'cartoon-pack/knight');
    expect('note' in ok ? ok.note : '').not.toMatch(/WARNING/);
  });
});

describe('set_hero (GB-088)', () => {
  it('writes the very slot value of the studio and keeps the other slots', async () => {
    const r = await setHero(makeDeps(), 'cartoon-pack/knight');
    expect(r).toMatchObject({ ok: true });
    const file = readSlots();
    expect(file.slots.hero).toEqual(heroSlotValue(HEROES[0]!));
    expect(file.slots.hero?.frames?.walk).toHaveLength(2);
    expect(file.slots.hero?.facing).toBe('side');
    expect(file.slots.coin).toEqual({ url: '/assets/x/coin.png' });
    expect(file.theme).toBe('grassland');
  });

  it('keeps the rectangles and key colour of a sheet hero and says how to load it (GB-064)', async () => {
    const deps = makeDeps({ genre: 'topdown-adventure' });
    const found = await searchHeroes(deps, { scope: 'all', query: 'ninja' });
    expect(found.heroes[0]).toMatchObject({ animated: true, sheet: true, animations: { walk: 2 } });
    const r = await setHero(deps, 'sheet-pack/ninja');
    expect('note' in r && r.note).toMatch(/loadHeroTextures/);
    const slot = readSlots().slots.hero;
    expect(slot).toEqual(heroSlotValue(HEROES.find((h) => h.id === 'sheet-pack/ninja')!));
    expect(slot?.rects?.walk).toHaveLength(2);
    expect(slot?.keyColor).toBe('#5e81a2');
    // Back to an ordinary hero: no rectangle is left behind.
    await setHero(deps, 'cartoon-pack/top-hero');
    expect(readSlots().slots.hero?.rects).toBeUndefined();
  });

  it('sets a ship drawn nose up and explains its facing (GB-065)', async () => {
    const r = await setHero(makeDeps({ genre: 'topdown-adventure' }), 'sheet-pack/ship');
    expect(readSlots().slots.hero?.facing).toBe('rotate-up');
    expect('note' in r && r.note).toMatch(/quarter turn/);
    expect('note' in r && r.note).not.toMatch(/bounce/);
  });

  it('creates assets.json when the game has none', async () => {
    rmSync(join(gameDir, 'assets.json'));
    await setHero(makeDeps(), 'pixel-pack/robot');
    expect(readSlots().slots.hero?.pixelArt).toBe(true);
  });

  it('says so when the hero has no walk animation', async () => {
    const r = await setHero(makeDeps(), 'cartoon-pack/statue');
    expect(r).toMatchObject({ ok: true });
    expect('note' in r && r.note).toMatch(/no walk animation/);
  });

  it('refuses an unknown hero, a 3D hero in a 2D game, a wrong view and a refused kind', async () => {
    expect(await setHero(makeDeps(), 'nope')).toHaveProperty('error');
    expect(await setHero(makeDeps(), 'blocky/cube')).toHaveProperty('error');
    expect(await setHero(makeDeps(), 'cartoon-pack/top-hero')).toHaveProperty('error');
    expect(
      await setHero(makeDeps({}, { heroSlotKinds: ['model'] }), 'cartoon-pack/knight'),
    ).toHaveProperty('error');
    // Nothing was written by the refused calls.
    expect(readSlots().slots.hero).toEqual({ url: 'uploads/me.png' });
  });
});

describe('wiring', () => {
  it('both tools are allowed, set_hero is read only in advanced mode and checked by the path guard', () => {
    const tools = ['mcp__assets__search_heroes', 'mcp__assets__set_hero'];
    for (const tool of tools) {
      expect(BASE_ALLOWED_TOOLS).toContain(tool);
      expect(ALLOWED_TOOLS).toContain(tool);
      expect(checkToolCall(tool, { heroId: 'x' }, gameDir)).toBeNull();
    }
    expect(MODIFYING_TOOLS.has('mcp__assets__set_hero')).toBe(true);
    expect(MODIFYING_TOOLS.has('mcp__assets__search_heroes')).toBe(false);
  });

  it('the MCP server exposes the hero tools only when the hero index is given', () => {
    const names = (server: ReturnType<typeof createAssetMcpServer>) =>
      Object.keys(
        (server.instance as unknown as { _registeredTools: Record<string, unknown> })
          ._registeredTools,
      );
    const base = { assets: new AssetIndex(join(dir, 'assets')), gameDir };
    expect(names(createAssetMcpServer(base))).not.toContain('set_hero');
    const full = names(createAssetMcpServer({ ...base, hero: makeDeps() }));
    expect(full).toEqual(expect.arrayContaining(['search_heroes', 'set_hero', 'search_assets']));
  });

  it('both prompts (FR and EN) explain the hero tools', () => {
    for (const lng of ['fr', 'en'] as const) {
      const text = renderPrompt('system', lng, {});
      expect(text).toContain('search_heroes');
      expect(text).toContain('set_hero');
    }
  });
});
