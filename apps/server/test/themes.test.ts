import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import {
  AssetSlotsFileSchema,
  HeroSearchResponseSchema,
  GameConfigSchema,
  THEME_PALETTES,
  ThemeListResponseSchema,
  buildPackIndex,
  type PackEntry,
  type ThemeId,
  type Project,
} from '@game-builder/shared';
import type { AgentCompletionInput, AgentCompletionResult, AgentRunner } from '../src/agent/types';
import { buildApp, type AppContext } from '../src/app';
import { LIST_THEMES_TOOL, SET_THEME_TOOL } from '../src/agent/asset-tools';
import { BASE_ALLOWED_TOOLS, MODIFYING_TOOLS } from '../src/agent/path-guard';
import { resolveThemeContext } from '../src/agent/theme-context';
import {
  listThemes,
  setTheme,
  type ThemeToolDeps,
  type ThemeToolState,
} from '../src/agent/theme-tools';
import { AssetIndex } from '../src/assets/asset-index';
import { HeroIndex } from '../src/assets/hero-index';
import { ThemeCatalog } from '../src/assets/theme-catalog';
import { parseThemeSuggestion } from '../src/idea/idea-service';
import { makeTempRoot } from './helpers';

const completions: AgentCompletionInput[] = [];
let answers: (() => AgentCompletionResult)[] = [];
let available = true;

const runner: AgentRunner = {
  isAvailable: () => available,
  async complete(input) {
    completions.push(input);
    const next = answers.shift();
    if (!next) throw new Error('no completion left');
    return next();
  },
  async run() {
    return { outcome: 'success', sessionId: 's', finalText: 'ok' };
  },
};
const say = (value: unknown) => (): AgentCompletionResult => ({
  outcome: 'success',
  text: JSON.stringify(value),
});

function pack(over: Partial<PackEntry> & { id: string }): PackEntry {
  return {
    name: over.id,
    page: 'https://opengameart.org/content/x',
    kind: 'sprite',
    entries: 10,
    checksum: 'c',
    role: 'theme',
    dimension: '2d',
    styles: ['pixel-art'],
    themes: ['grassland'],
    views: ['side'],
    resolution: 'small',
    contents: ['characters', 'enemies', 'tiles'],
    usable: true,
    classification: { source: 'names', confidence: 0.9, uncertain: false, reasons: [] },
    compatible: [],
    ...over,
  };
}

const model3d = (id: string, themes: ThemeId[]) =>
  pack({
    id,
    kind: 'model',
    dimension: '3d',
    styles: ['cartoon-3d'],
    themes,
    views: ['3d'],
    resolution: null,
    contents: ['props'],
  });

const model = (library: string, path: string) => ({
  id: `${library}/${path.toLowerCase().replace(/\.glb$/, '')}`,
  library,
  path: `${library}/${path}`,
  kind: 'model',
  tags: ['3d'],
  license: 'CC0',
  source: 'https://opengameart.org/content/x',
  author: 'Kenney',
});

const entry = (library: string, path: string, tags: string[], size = 16) => ({
  id: `${library}/${path.toLowerCase().replace(/\.png$/, '')}`,
  library,
  path: `${library}/${path}`,
  kind: 'sprite',
  tags,
  license: 'CC0',
  source: 'https://opengameart.org/content/x',
  author: 'Kenney',
  width: size,
  height: size,
});

let env: ReturnType<typeof makeTempRoot>;
let ctx: AppContext;

function writeFixtures(assetsDir: string): void {
  mkdirSync(assetsDir, { recursive: true });
  const index = buildPackIndex(
    [
      pack({ id: 'px-grass' }),
      pack({ id: 'px-sand', themes: ['desert'] }),
      pack({
        id: 'isle-3d',
        kind: 'model',
        dimension: '3d',
        styles: ['cartoon-3d'],
        themes: ['space', 'grassland'],
        views: ['3d'],
      }),
      // 3D kits with the real names of the hand-picked models (GB-117).
      model3d('kenney-city-kit-commercial', ['city']),
      model3d('kenney-city-kit-roads', ['city']),
      model3d('kenney-nature-kit', ['forest']),
      pack({
        id: 'px-dungeon',
        themes: ['dungeon'],
        views: ['topdown'],
        contents: ['tiles', 'characters'],
      }),
      pack({
        id: 'cartoon-forest',
        styles: ['cartoon'],
        themes: ['forest'],
        resolution: 'medium',
        contents: ['characters'],
      }),
      pack({
        id: 'px-items',
        role: 'support',
        themes: [],
        views: [],
        contents: ['items', 'effects'],
        entries: 3,
      }),
    ],
    '2026-12-07T10:00:00.000Z',
  );
  writeFileSync(join(assetsDir, 'packs.json'), JSON.stringify(index));
  writeFileSync(
    join(assetsDir, 'manifest.json'),
    JSON.stringify({
      version: 1,
      generatedAt: '2026-12-07T10:00:00.000Z',
      entries: [
        entry('px-grass', 'Tiles/grassMid.png', ['tiles', 'platformer']),
        entry('px-grass', 'Tiles/dirt.png', ['tiles', 'platformer']),
        entry('px-grass', 'Enemies/slimeBlue.png', ['enemies']),
        entry('px-grass', 'Enemies/slimeBlue_move.png', ['enemies']),
        entry('px-grass', 'Items/coinGold.png', ['items']),
        entry('px-dungeon', 'Tiles/tile_0000.png', ['tiles', 'topdown']),
        entry('px-items', 'Items/gemBlue.png', ['items']),
        entry('px-sand', 'Tiles/sand.png', ['tiles', 'platformer']),
        entry('px-sand', 'Enemies/crab.png', ['enemies']),
        entry('px-sand', 'Items/coinSilver.png', ['items']),
        model('kenney-city-kit-commercial', 'Models/GLB format/building-skyscraper-a.glb'),
        model('kenney-city-kit-commercial', 'Models/GLB format/building-a.glb'),
        model('kenney-city-kit-roads', 'Models/GLB format/road-straight.glb'),
        model('kenney-city-kit-roads', 'Models/GLB format/traffic-light.glb'),
        model('kenney-city-kit-roads', 'Models/GLB format/construction-barrier.glb'),
        model('kenney-nature-kit', 'Models/GLTF format/tree_default.glb'),
        model('kenney-nature-kit', 'Models/GLTF format/rock_largeA.glb'),
        model('kenney-nature-kit', 'Models/GLTF format/fence_simple.glb'),
      ],
    }),
  );
  writeFileSync(
    join(assetsDir, 'animations.json'),
    JSON.stringify({
      version: 1,
      generatedAt: '2026-12-07T10:00:00.000Z',
      animations: [
        {
          id: 'px-grass/anim/slime-blue-move',
          library: 'px-grass',
          subject: 'slime-blue',
          action: 'move',
          kind: 'sprite',
          origin: 'pair',
          image: 'px-grass/Enemies/slimeBlue.png',
          frames: [
            { path: 'px-grass/Enemies/slimeBlue.png' },
            { path: 'px-grass/Enemies/slimeBlue_move.png' },
          ],
          width: 16,
          height: 16,
          fps: 6,
          loop: true,
          tags: ['enemies'],
          license: 'CC0',
          source: 'https://opengameart.org/content/x',
          author: 'Kenney',
        },
      ],
    }),
  );
  const hero = (id: string, library: string, view: string) => ({
    id,
    library,
    origin: 'library',
    dimension: '2d',
    views: [view],
    name: { fr: id, en: id },
    tags: [],
    image: `${library}/Players/${id}.png`,
    frames: {
      idle: [`${library}/Players/${id}.png`],
      walk: [`${library}/Players/${id}_a.png`, `${library}/Players/${id}_b.png`],
    },
    facing: 'side',
    license: 'CC0',
    source: 'https://opengameart.org/content/x',
  });
  writeFileSync(
    join(assetsDir, 'heroes.json'),
    JSON.stringify({
      version: 1,
      generatedAt: '2026-12-07T10:00:00.000Z',
      heroes: [
        hero('aaa-other', 'cartoon-forest', 'side'),
        hero('bbb-support', 'px-items', 'side'),
        hero('ccc-theme', 'px-grass', 'side'),
      ],
    }),
  );
}

beforeEach(async () => {
  completions.length = 0;
  answers = [];
  available = true;
  env = makeTempRoot();
  // The test template gets an enemy and a coin slot, like the platformer.
  const file = join(env.root, 'templates', 'platformer-2d', 'template.json');
  const tpl = JSON.parse(readFileSync(file, 'utf8'));
  tpl.assetSlots.push(
    { key: 'enemy', labelKey: 'templates:platformer-2d.slots.enemy', kinds: ['sprite'] },
    { key: 'coin', labelKey: 'templates:platformer-2d.slots.coin', kinds: ['sprite'] },
  );
  // ... and the colours the theme paints (GB-055).
  tpl.themeColors = { sky: 'skyColor', ground: 'groundColor' };
  writeFileSync(file, JSON.stringify(tpl));
  const configFile = join(env.root, 'templates', 'platformer-2d', 'game', 'game.config.json');
  const gameConfig = JSON.parse(readFileSync(configFile, 'utf8'));
  for (const [key, value] of [
    ['skyColor', '#8fd3ff'],
    ['groundColor', '#5cc15a'],
  ] as const) {
    gameConfig.params.push({
      key,
      type: 'color',
      group: 'look',
      labelKey: `params:platformer-2d.${key}.label`,
      explainKey: `params:platformer-2d.${key}.explain`,
      default: value,
      value,
    });
  }
  writeFileSync(configFile, JSON.stringify(gameConfig));
  // The real top-down template (ground slot and colour).
  cpSync(
    fileURLToPath(new URL('../../../templates/topdown-2d', import.meta.url)),
    join(env.root, 'templates', 'topdown-2d'),
    { recursive: true },
  );
  writeFixtures(env.config.assetsDir);
  const guard = new QuotaGuard({
    config: DEFAULT_QUOTA_CONFIG,
    providers: [],
    logger: { warn: () => {} },
  });
  ctx = await buildApp({ config: env.config, guard, runner });
});
afterEach(async () => {
  await ctx.app.close();
  env.cleanup();
});

const post = (url: string, payload?: unknown) =>
  ctx.app.inject({ method: 'POST', url, payload: payload as Record<string, unknown> | undefined });

async function newProject(): Promise<string> {
  const res = await post('/api/projects', { name: 'Thème', emoji: '🌲' });
  return res.json().project.id as string;
}

async function answer(id: string, payload: Record<string, unknown>) {
  const res = await post(`/api/projects/${id}/wizard`, payload);
  return { status: res.statusCode, body: res.json() as { project: Project; error?: unknown } };
}

const readConfig = (id: string) =>
  GameConfigSchema.parse(
    JSON.parse(readFileSync(join(env.config.projectsDir, id, 'game', 'game.config.json'), 'utf8')),
  );

async function platformerProject(style = 'pixel-art'): Promise<string> {
  const id = await newProject();
  await answer(id, { stepId: 'view', value: 'side' });
  await answer(id, { stepId: 'genre', value: 'platformer' });
  await answer(id, { stepId: 'style', value: style });
  return id;
}

describe('GET /api/themes', () => {
  it('lists the themes of the style whose views fit the genre, with their scene data', async () => {
    const res = await ctx.app.inject({
      url: '/api/themes?dimension=2d&style=pixel-art&genre=platformer',
    });
    expect(res.statusCode).toBe(200);
    const { themes } = ThemeListResponseSchema.parse(res.json());
    // Platformer = side view: the top-down dungeon is left out.
    expect(themes.map((t) => t.id).sort()).toEqual(['desert', 'grassland']);
    const grass = themes.find((t) => t.id === 'grassland');
    expect(grass!.mainPack).toBe('px-grass');
    expect(grass!.preview).toMatchObject({ kind: '2d', pixelated: true });
    // Ground tiles of the main pack (ground-like names first).
    expect(grass!.preview.ground[0]).toBe('px-grass/Tiles/grassMid.png');
    // The hero of the theme walks across; the animated slime comes the other way.
    expect(grass!.preview.actor?.frames).toEqual([
      'px-grass/Players/ccc-theme_a.png',
      'px-grass/Players/ccc-theme_b.png',
    ]);
    expect(grass!.preview.enemy?.frames).toEqual([
      'px-grass/Enemies/slimeBlue.png',
      'px-grass/Enemies/slimeBlue_move.png',
    ]);
  });

  it('shows the top-down themes for a top-down genre and every view for a custom idea', async () => {
    const top = await ctx.app.inject({
      url: '/api/themes?dimension=2d&style=pixel-art&genre=topdown-adventure',
    });
    expect(top.json().themes.map((t: { id: string }) => t.id)).toEqual(['dungeon']);
    const custom = await ctx.app.inject({
      url: '/api/themes?dimension=2d&style=pixel-art&genre=custom',
    });
    expect(
      custom
        .json()
        .themes.map((t: { id: string }) => t.id)
        .sort(),
    ).toEqual(['desert', 'dungeon', 'grassland']);
    // Another style: its own themes only.
    const cartoon = await ctx.app.inject({ url: '/api/themes?dimension=2d&style=cartoon' });
    expect(cartoon.json().themes.map((t: { id: string }) => t.id)).toEqual(['forest']);
  });

  it('returns an empty list when the style has no theme', async () => {
    const res = await ctx.app.inject({ url: '/api/themes?dimension=2d&style=hand-drawn' });
    expect(res.json()).toEqual({ themes: [] });
  });
});

describe('theme answers', () => {
  it('stores the theme on the project and refuses a theme that does not exist for the style', async () => {
    const id = await platformerProject();
    const ok = await answer(id, { stepId: 'theme', value: 'grassland' });
    expect(ok.status).toBe(200);
    expect(ok.body.project.theme).toBe('grassland');
    expect(ok.body.project.wizard.theme).toBe('grassland');

    const bad = await answer(id, { stepId: 'theme', value: 'forest' }); // cartoon only
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatchObject({ messageKey: 'errors:theme_unavailable' });
    const unknown = await answer(id, { stepId: 'theme', value: 'not-a-theme' });
    expect(unknown.status).toBe(400);
  });

  it('accepts the invented theme with its description, and drops the description for a pack theme', async () => {
    const id = await platformerProject();
    const invented = await answer(id, {
      stepId: 'theme',
      value: 'invented',
      customText: 'Une crêperie bretonne',
    });
    expect(invented.body.project.theme).toBe('invented');
    expect(invented.body.project.wizard['theme.customText']).toBe('Une crêperie bretonne');
    const back = await answer(id, { stepId: 'theme', value: 'grassland' });
    expect(back.body.project.wizard['theme.customText']).toBeUndefined();
  });

  it('clears the theme when the style changes, and keeps the hero', async () => {
    const id = await platformerProject();
    await answer(id, { stepId: 'theme', value: 'grassland' });
    await answer(id, { stepId: 'hero', value: 'library' });
    const changed = await answer(id, { stepId: 'style', value: 'cartoon' });
    expect(changed.body.project.theme).toBeNull();
    expect(changed.body.project.wizard.theme).toBeUndefined();
    expect(changed.body.project.wizard['theme.customText']).toBeUndefined();
    expect(changed.body.project.wizard.hero).toBe('library');
    // Answering the same style again changes nothing.
    await answer(id, { stepId: 'theme', value: 'forest' });
    const same = await answer(id, { stepId: 'style', value: 'cartoon' });
    expect(same.body.project.wizard.theme).toBe('forest');
  });
});

describe('heroes ordered by theme', () => {
  it('puts the heroes of the theme packs first, then compatible packs, with their fit', async () => {
    const res = await ctx.app.inject({
      url: '/api/heroes?dimension=2d&genre=platformer&theme=grassland&style=pixel-art',
    });
    const { heroes } = HeroSearchResponseSchema.parse(res.json());
    expect(heroes.map((h) => [h.id, h.fit])).toEqual([
      ['ccc-theme', 'theme'],
      ['bbb-support', 'compatible'],
      ['aaa-other', undefined],
    ]);
    // Without a theme the order is the usual one.
    const plain = await ctx.app.inject({ url: '/api/heroes?dimension=2d&genre=platformer' });
    expect(HeroSearchResponseSchema.parse(plain.json()).heroes[0]!.id).toBe('aaa-other');
  });
});

describe('POST /idea/theme', () => {
  async function ideaProject(view = 'side'): Promise<string> {
    const id = await newProject();
    await answer(id, { stepId: 'view', value: view });
    await answer(id, {
      stepId: 'genre',
      value: 'custom',
      customText: 'Un jeu de cuisine dans une cabane en forêt',
    });
    await answer(id, { stepId: 'style', value: 'pixel-art' });
    return id;
  }
  const suggest = (id: string, refresh = false) =>
    post(`/api/projects/${id}/idea/theme`, { locale: 'fr', refresh });

  it('proposes an available theme, keeps it in the project and does not ask twice', async () => {
    const id = await ideaProject('topdown');
    answers.push(say({ theme: 'dungeon', description: '', reason: 'Une cabane sombre.' }));
    const res = await suggest(id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ themeId: 'dungeon', reason: 'Une cabane sombre.' });
    // The prompt lists the themes of the style with their French names.
    expect(completions[0]!.prompt).toContain('- dungeon : Donjon');
    // GB-110: only the themes that exist in the view of the game (grassland is side only).
    expect(completions[0]!.prompt).not.toContain('grassland');
    expect(completions[0]!.prompt).not.toContain('forest'); // cartoon only
    const again = await suggest(id);
    expect(again.json().themeId).toBe('dungeon');
    expect(completions).toHaveLength(1);
    // A new idea drops the proposal.
    const project = (
      await answer(id, { stepId: 'genre', value: 'custom', customText: 'Un jeu de pirates' })
    ).body.project;
    expect(project.wizard['idea.theme']).toBeUndefined();
  });

  it('turns an unknown theme into the invented theme with the description', async () => {
    const id = await ideaProject();
    answers.push(say({ theme: 'crepes', description: 'Une crêperie bretonne', reason: 'Miam.' }));
    const res = await suggest(id);
    expect(res.json()).toMatchObject({
      themeId: 'invented',
      customText: 'Une crêperie bretonne',
      reason: 'Miam.',
    });
  });

  it('asks again after the style changed', async () => {
    const id = await ideaProject();
    answers.push(say({ theme: 'grassland', reason: 'Dehors.' }));
    await suggest(id);
    await answer(id, { stepId: 'style', value: 'cartoon' });
    answers.push(say({ theme: 'forest', reason: 'Des arbres.' }));
    expect((await suggest(id)).json().themeId).toBe('forest');
  });

  it('answers 503 quota_paused while the guard pauses, and refuses without a style', async () => {
    const id = await ideaProject();
    ctx.guard.reportRateLimitError('usage limit reached');
    const paused = await suggest(id);
    expect(paused.statusCode).toBe(503);
    expect(paused.json().error.code).toBe('quota_paused');
    expect(completions).toHaveLength(0);

    const bare = await newProject();
    await answer(bare, { stepId: 'view', value: 'side' });
    await answer(bare, { stepId: 'genre', value: 'custom', customText: 'Un jeu' });
    expect((await suggest(bare)).statusCode).toBe(409);
  });

  it('says so without Claude credentials', async () => {
    const id = await ideaProject();
    available = false;
    const res = await suggest(id);
    expect(res.statusCode).toBe(503);
    expect(res.json().error.messageKey).toBe('errors:agent_unavailable');
  });

  it('parseThemeSuggestion keeps one or two clean hero words', () => {
    const r = parseThemeSuggestion(
      '{"theme":"forest","reason":"x","heroWords":["Cuisinier","cuisinier","a b","chef","cook"]}',
      ['forest'],
      'cartoon',
    );
    expect(r.heroWords).toEqual(['cuisinier', 'chef']);
  });

  it('parseThemeSuggestion checks the id against the available themes', () => {
    expect(parseThemeSuggestion('{"theme":"Forest","reason":"x"}', ['forest'], 'cartoon')).toEqual({
      themeId: 'forest',
      reason: 'x',
      style: 'cartoon',
    });
    expect(
      parseThemeSuggestion('{"theme":"invented","description":"Un phare"}', ['forest'], 'cartoon'),
    ).toMatchObject({ themeId: 'invented', customText: 'Un phare' });
  });
});

describe('generation with a theme', () => {
  it('fills the enemy and coin slots from the theme packs and marks the game with its theme', async () => {
    const id = await platformerProject();
    await answer(id, { stepId: 'theme', value: 'grassland' });
    const res = await post(`/api/projects/${id}/generate`);
    expect(res.statusCode, res.body).toBe(200);
    const file = AssetSlotsFileSchema.parse(
      JSON.parse(readFileSync(join(env.config.projectsDir, id, 'game', 'assets.json'), 'utf8')),
    );
    expect(file.theme).toBe('grassland');
    // The animated slime of the main pack.
    expect(file.slots.enemy?.animation?.id).toBe('px-grass/anim/slime-blue-move');
    expect(file.slots.enemy?.url).toBe('/assets/px-grass/Enemies/slimeBlue.png');
    expect(file.slots.enemy?.pixelArt).toBe(true);
    // No coin animation: a lone picture, with its credit.
    expect(file.slots.coin).toMatchObject({
      assetId: 'px-grass/items/coingold',
      credit: { author: 'Kenney' },
    });
  });

  it('gives the game the colours of the theme (GB-055)', async () => {
    const id = await platformerProject();
    await answer(id, { stepId: 'theme', value: 'grassland' });
    await post(`/api/projects/${id}/generate`);
    const config = readConfig(id);
    const value = (key: string) => config.params.find((p) => p.key === key)?.value;
    expect(value('skyColor')).toBe(THEME_PALETTES.grassland.sky);
    expect(value('groundColor')).toBe(THEME_PALETTES.grassland.ground);
  });

  it('keeps the colours of the template without theme (GB-055)', async () => {
    const id = await platformerProject();
    await post(`/api/projects/${id}/generate`);
    const config = readConfig(id);
    expect(config.params.find((p) => p.key === 'skyColor')?.value).toBe('#8fd3ff');
  });

  it('walks a top-down game on the ground tile and the colour of the theme (GB-057)', async () => {
    const id = await newProject();
    await answer(id, { stepId: 'view', value: 'topdown' });
    await answer(id, { stepId: 'genre', value: 'topdown-adventure' });
    await answer(id, { stepId: 'style', value: 'pixel-art' });
    await answer(id, { stepId: 'theme', value: 'dungeon' });
    const res = await post(`/api/projects/${id}/generate`);
    expect(res.statusCode, res.body).toBe(200);
    const file = AssetSlotsFileSchema.parse(
      JSON.parse(readFileSync(join(env.config.projectsDir, id, 'game', 'assets.json'), 'utf8')),
    );
    expect(file.slots.ground).toMatchObject({
      url: '/assets/px-dungeon/Tiles/tile_0000.png',
      pixelArt: true,
      credit: { author: 'Kenney' },
    });
    const config = readConfig(id);
    expect(config.params.find((p) => p.key === 'grassColor')?.value).toBe(
      THEME_PALETTES.dungeon.ground,
    );
  });

  it('keeps what the child chose and leaves slots nothing fits to the game', async () => {
    const id = await platformerProject();
    await answer(id, { stepId: 'theme', value: 'invented', customText: 'Un phare' });
    const res = await post(`/api/projects/${id}/generate`);
    expect(res.statusCode).toBe(200);
    const file = AssetSlotsFileSchema.parse(
      JSON.parse(readFileSync(join(env.config.projectsDir, id, 'game', 'assets.json'), 'utf8')),
    );
    expect(file.theme).toBe('invented');
    expect(file.slots).toEqual({});
  });

  it("writes no theme for a game without one (today's behaviour)", async () => {
    const id = await platformerProject();
    await post(`/api/projects/${id}/generate`);
    const file = JSON.parse(
      readFileSync(join(env.config.projectsDir, id, 'game', 'assets.json'), 'utf8'),
    );
    expect(file.theme).toBeUndefined();
  });
});

describe('changing the theme after generation (GB-070)', () => {
  const gameFile = (id: string, name: string) => join(env.config.projectsDir, id, 'game', name);
  const slotsOf = (id: string) =>
    AssetSlotsFileSchema.parse(JSON.parse(readFileSync(gameFile(id, 'assets.json'), 'utf8')));
  const param = (id: string, key: string) =>
    readConfig(id).params.find((p) => p.key === key)?.value;
  const put = (id: string, slot: string, payload: Record<string, unknown>) =>
    ctx.app.inject({ method: 'PUT', url: `/api/projects/${id}/slots/${slot}`, payload });
  const patch = (id: string, values: Record<string, unknown>) =>
    ctx.app.inject({ method: 'PATCH', url: `/api/projects/${id}/config`, payload: { values } });

  async function themedGame(theme = 'grassland', rules?: string): Promise<string> {
    const id = await platformerProject();
    await answer(id, { stepId: 'theme', value: theme });
    if (rules !== undefined) await answer(id, { stepId: 'rules', value: rules });
    const res = await post(`/api/projects/${id}/generate`);
    expect(res.statusCode, res.body).toBe(200);
    return id;
  }

  it('repaints the colours and swaps the enemy and the items for the new theme', async () => {
    const id = await themedGame('grassland');
    expect(slotsOf(id).slots.enemy?.animation?.id).toBe('px-grass/anim/slime-blue-move');
    const res = await answer(id, { stepId: 'theme', value: 'desert' });
    expect(res.status).toBe(200);
    expect(param(id, 'skyColor')).toBe(THEME_PALETTES.desert.sky);
    expect(param(id, 'groundColor')).toBe(THEME_PALETTES.desert.ground);
    const file = slotsOf(id);
    expect(file.theme).toBe('desert');
    expect(file.slots.enemy?.url).toBe('/assets/px-sand/Enemies/crab.png');
    expect(file.slots.enemy?.animation).toBeUndefined();
    expect(file.slots.coin?.url).toBe('/assets/px-sand/Items/coinSilver.png');
  });

  it('GB-156: a hero picked after generation leaves the scenery, the child choices stay', async () => {
    const id = await themedGame('grassland');
    expect(slotsOf(id).slots.coin?.url).toBe('/assets/px-grass/Items/coinGold.png');
    const res = await put(id, 'hero', { assetId: 'px-grass/items/coingold' });
    expect(res.statusCode, res.body).toBe(200);
    const file = slotsOf(id);
    expect(file.slots.hero?.url).toBe('/assets/px-grass/Items/coinGold.png');
    // The coin is drawn again, with another picture, never the hero.
    expect(file.slots.coin?.url).not.toBe('/assets/px-grass/Items/coinGold.png');
    expect(file.slots.coin?.url).toBe('/assets/px-sand/Items/coinSilver.png');
    expect(file.slots.coin?.from).toBe('theme');
    // The enemy was not in conflict.
    expect(file.slots.enemy?.url).toBe('/assets/px-grass/Enemies/slimeBlue.png');
  });

  it('GB-156: a slot the child chose is kept even when it shows the new hero', async () => {
    const id = await themedGame('grassland');
    // The child picks the gold coin for the coin slot, then for the hero.
    expect((await put(id, 'coin', { assetId: 'px-grass/items/coingold' })).statusCode).toBe(200);
    expect(slotsOf(id).slots.coin?.from).toBeUndefined();
    expect((await put(id, 'hero', { assetId: 'px-grass/items/coingold' })).statusCode).toBe(200);
    const file = slotsOf(id);
    expect(file.slots.coin?.url).toBe('/assets/px-grass/Items/coinGold.png');
    expect(file.slots.hero?.url).toBe('/assets/px-grass/Items/coinGold.png');
  });

  it('GB-108: a slot marked from the theme is repainted even if the index changed since', async () => {
    const id = await themedGame('grassland');
    expect(slotsOf(id).slots.enemy?.from).toBe('theme');
    // Simulate an older index: the stored picture is not what the theme would pick today.
    const file = slotsOf(id);
    file.slots.coin = { url: '/assets/old-index/coin.png', from: 'theme' };
    writeFileSync(gameFile(id, 'assets.json'), JSON.stringify(file));
    await answer(id, { stepId: 'theme', value: 'desert' });
    expect(slotsOf(id).slots.coin?.url).toBe('/assets/px-sand/Items/coinSilver.png');
  });

  it('keeps the colours and the slots the child changed', async () => {
    const id = await themedGame('grassland');
    await patch(id, { skyColor: '#112233' });
    const gem = await put(id, 'coin', { assetId: 'px-items/items/gemblue' });
    expect(gem.statusCode, gem.body).toBe(200);
    await answer(id, { stepId: 'theme', value: 'desert' });
    expect(param(id, 'skyColor')).toBe('#112233');
    expect(param(id, 'groundColor')).toBe(THEME_PALETTES.desert.ground);
    const file = slotsOf(id);
    expect(file.slots.coin?.assetId).toBe('px-items/items/gemblue');
    expect(file.slots.enemy?.url).toBe('/assets/px-sand/Enemies/crab.png');
    expect(file.theme).toBe('desert');
  });

  it('does not reset the sliders the rules set when only the theme changes', async () => {
    const id = await themedGame('grassland', '');
    expect(param(id, 'enemies')).toBe(false);
    await patch(id, { enemies: true });
    await answer(id, { stepId: 'theme', value: 'desert' });
    expect(param(id, 'enemies')).toBe(true);
  });

  it('goes from a theme to the invented one: template colours back, theme art removed', async () => {
    const id = await themedGame('grassland');
    expect(param(id, 'skyColor')).toBe(THEME_PALETTES.grassland.sky);
    await patch(id, { groundColor: '#010203' });
    await answer(id, { stepId: 'theme', value: 'invented', customText: 'Un phare' });
    expect(param(id, 'skyColor')).toBe('#8fd3ff');
    expect(param(id, 'groundColor')).toBe('#010203');
    const file = slotsOf(id);
    expect(file.theme).toBe('invented');
    expect(file.slots).toEqual({});
  });

  it('goes from the invented theme to a pack theme and keeps what was set meanwhile', async () => {
    const id = await themedGame('invented');
    expect(slotsOf(id).slots).toEqual({});
    await put(id, 'enemy', { assetId: 'px-grass/enemies/slimeblue' });
    await answer(id, { stepId: 'theme', value: 'desert' });
    expect(param(id, 'skyColor')).toBe(THEME_PALETTES.desert.sky);
    const file = slotsOf(id);
    expect(file.theme).toBe('desert');
    expect(file.slots.enemy?.assetId).toBe('px-grass/enemies/slimeblue'); // the child's own
    expect(file.slots.coin?.url).toBe('/assets/px-sand/Items/coinSilver.png');
  });

  it('gives a game made without theme the art and colours of the theme chosen later', async () => {
    const id = await platformerProject();
    await post(`/api/projects/${id}/generate`);
    expect(param(id, 'skyColor')).toBe('#8fd3ff');
    await answer(id, { stepId: 'theme', value: 'grassland' });
    expect(param(id, 'skyColor')).toBe(THEME_PALETTES.grassland.sky);
    const file = slotsOf(id);
    expect(file.theme).toBe('grassland');
    expect(file.slots.enemy?.animation?.id).toBe('px-grass/anim/slime-blue-move');
  });

  it('drops the theme art and colours when a style change drops the theme', async () => {
    const id = await themedGame('grassland');
    const res = await answer(id, { stepId: 'style', value: 'cartoon' });
    expect(res.body.project.theme).toBeNull();
    expect(param(id, 'skyColor')).toBe('#8fd3ff');
    expect(param(id, 'groundColor')).toBe('#5cc15a');
    const file = slotsOf(id);
    expect(file.theme).toBeUndefined();
    expect(file.slots).toEqual({});
  });

  it('changes nothing when the same theme is chosen again', async () => {
    const id = await themedGame('grassland');
    await patch(id, { skyColor: '#112233' });
    const before = readFileSync(gameFile(id, 'assets.json'), 'utf8');
    await answer(id, { stepId: 'theme', value: 'grassland' });
    expect(readFileSync(gameFile(id, 'assets.json'), 'utf8')).toBe(before);
    expect(param(id, 'skyColor')).toBe('#112233');
  });

  it('is part of the history: undoing the theme change brings the old art and colours back', async () => {
    const id = await themedGame('grassland');
    const before = await ctx.store.history(id);
    const last = before[0]!; // newest first: the generation
    await answer(id, { stepId: 'theme', value: 'desert' });
    expect(param(id, 'skyColor')).toBe(THEME_PALETTES.desert.sky);
    const res = await post(`/api/projects/${id}/history/${last.id}/restore`, {});
    expect(res.statusCode, res.body).toBe(200);
    expect(param(id, 'skyColor')).toBe(THEME_PALETTES.grassland.sky);
    const file = slotsOf(id);
    expect(file.theme).toBe('grassland');
    expect(file.slots.enemy?.animation?.id).toBe('px-grass/anim/slime-blue-move');
  });

  it('swaps the ground tile of a top-down game with its theme', async () => {
    const id = await newProject();
    await answer(id, { stepId: 'view', value: 'topdown' });
    await answer(id, { stepId: 'genre', value: 'topdown-adventure' });
    await answer(id, { stepId: 'style', value: 'pixel-art' });
    await answer(id, { stepId: 'theme', value: 'dungeon' });
    await post(`/api/projects/${id}/generate`);
    expect(slotsOf(id).slots.ground?.url).toBe('/assets/px-dungeon/Tiles/tile_0000.png');
    expect(param(id, 'grassColor')).toBe(THEME_PALETTES.dungeon.ground);
    // GB-145: the map shape follows the theme too (rooms for a dungeon, the meadow without theme).
    expect(param(id, 'mapLayout')).toBe('rooms');
    await answer(id, { stepId: 'theme', value: 'invented' });
    expect(slotsOf(id).slots.ground).toBeUndefined();
    expect(param(id, 'grassColor')).not.toBe(THEME_PALETTES.dungeon.ground);
    expect(param(id, 'mapLayout')).toBe('meadow');
    await answer(id, { stepId: 'theme', value: 'dungeon' });
    expect(slotsOf(id).slots.ground?.url).toBe('/assets/px-dungeon/Tiles/tile_0000.png');
    expect(param(id, 'grassColor')).toBe(THEME_PALETTES.dungeon.ground);
    expect(param(id, 'mapLayout')).toBe('rooms');
    // A shape the child chose is kept through a theme change.
    await patch(id, { mapLayout: 'islands' });
    await answer(id, { stepId: 'theme', value: 'invented' });
    expect(param(id, 'mapLayout')).toBe('islands');
  });

  it('swaps the sky of a 3D game with its theme, keeps the sky setting (GB-062)', async () => {
    const sky = (pack: string, file: string) => {
      mkdirSync(join(env.config.assetsDir, pack, 'Skyboxes'), { recursive: true });
      writeFileSync(join(env.config.assetsDir, pack, 'Skyboxes', file), 'png');
      return `/assets/${pack}/Skyboxes/${file}`;
    };
    const space = sky('kenney-skyboxes-1', 'skybox-space.png');
    const day = sky('kenney-skyboxes-1', 'skybox-day.png');
    cpSync(
      fileURLToPath(new URL('../../../templates/explore-3d', import.meta.url)),
      join(env.root, 'templates', 'explore-3d'),
      { recursive: true },
    );
    const id = await newProject();
    await answer(id, { stepId: 'view', value: '3d' });
    await answer(id, { stepId: 'genre', value: 'explore-3d' });
    await answer(id, { stepId: 'style', value: 'cartoon-3d' });
    await answer(id, { stepId: 'theme', value: 'space' });
    const gen = await post(`/api/projects/${id}/generate`);
    expect(gen.statusCode, gen.body).toBe(200);
    expect(slotsOf(id).slots.sky?.url).toBe(space);
    await patch(id, { useSkyImage: false });
    // A better space sky was installed since: the old one is still the wizard's, not the child's.
    const galaxy = sky('kenney-skyboxes-space', 'skybox-space-galaxy.png');
    await answer(id, { stepId: 'theme', value: 'grassland' });
    expect(slotsOf(id).slots.sky?.url).toBe(day);
    expect(param(id, 'useSkyImage')).toBe(false);
    await answer(id, { stepId: 'theme', value: 'invented' });
    expect(slotsOf(id).slots.sky).toBeUndefined();
    await answer(id, { stepId: 'theme', value: 'space' });
    expect(slotsOf(id).slots.sky?.url).toBe(galaxy);
  });

  describe('3D scenery and world shape (GB-117)', () => {
    const exploreGame = async (theme: string, genre = 'explore-3d'): Promise<string> => {
      for (const t of ['explore-3d', 'race-3d'])
        cpSync(
          fileURLToPath(new URL(`../../../templates/${t}`, import.meta.url)),
          join(env.root, 'templates', t),
          { recursive: true },
        );
      const id = await newProject();
      await answer(id, { stepId: 'view', value: '3d' });
      await answer(id, { stepId: 'genre', value: genre });
      await answer(id, { stepId: 'style', value: 'cartoon-3d' });
      await answer(id, { stepId: 'theme', value: theme });
      const gen = await post(`/api/projects/${id}/generate`);
      expect(gen.statusCode, gen.body).toBe(200);
      return id;
    };

    it('writes the models of the theme, its palette and its world shape at generation', async () => {
      const id = await exploreGame('city');
      const { slots } = slotsOf(id);
      // The hand-picked models first, with their height; a model serves one slot only.
      expect(slots.landmark?.url).toContain('/assets/kenney-city-kit-commercial/');
      expect(slots.landmark?.modelHeight).toBe(13);
      expect(slots.landmark?.from).toBe('theme');
      expect(slots.landmark2?.url).not.toBe(slots.landmark?.url);
      expect(slots.prop?.url).toContain('traffic-light');
      expect(slots.border?.url).toContain('construction-barrier');
      // The road is no scenery.
      const urls = Object.values(slots).map((s) => s.url);
      expect(urls.some((u) => u.includes('road-straight'))).toBe(false);
      expect(param(id, 'worldLayout')).toBe('streets');
      expect(param(id, 'groundColor')).toBe(THEME_PALETTES.city.ground);
      expect(param(id, 'skyColor')).toBe(THEME_PALETTES.city.sky);
    });

    it('follows a theme change: new models, new world shape', async () => {
      const id = await exploreGame('city');
      await answer(id, { stepId: 'theme', value: 'forest' });
      const { slots } = slotsOf(id);
      expect(slots.landmark?.url).toContain('tree_default');
      expect(slots.landmark?.from).toBe('theme');
      expect(slots.border?.url).toContain('fence_simple');
      expect(param(id, 'worldLayout')).toBe('island');
      expect(param(id, 'groundColor')).toBe(THEME_PALETTES.forest.ground);
    });

    it('keeps the world shape and the models the child chose', async () => {
      const id = await exploreGame('city');
      await patch(id, { worldLayout: 'plain' });
      const mine = await put(id, 'landmark', {
        assetId: 'kenney-city-kit-commercial/models/glb format/building-a',
      });
      expect(mine.statusCode, mine.body).toBe(200);
      await answer(id, { stepId: 'theme', value: 'forest' });
      expect(param(id, 'worldLayout')).toBe('plain');
      expect(slotsOf(id).slots.landmark?.url).toContain('building-a');
      expect(slotsOf(id).slots.landmark?.from).toBeUndefined();
      expect(slotsOf(id).slots.prop?.url).toContain('rock_largeA');
    });

    it('gives a theme without 3D models no scenery slot, and the invented theme neither', async () => {
      const id = await exploreGame('space');
      expect(slotsOf(id).slots.landmark).toBeUndefined();
      expect(slotsOf(id).slots.prop).toBeUndefined();
      expect(param(id, 'worldLayout')).toBe('plain');
      await answer(id, { stepId: 'theme', value: 'invented' });
      expect(param(id, 'worldLayout')).toBe('island');
    });

    it('makes a race with its own template, and keeps the template of an older game', async () => {
      const id = await exploreGame('forest', 'race-3d');
      const project = JSON.parse(
        readFileSync(join(env.config.projectsDir, id, 'project.json'), 'utf8'),
      ) as Project;
      expect(project.templateId).toBe('race-3d');
      expect(param(id, 'trackShape')).toBe('twisty');
      expect(slotsOf(id).slots.landmark?.url).toContain('tree_default');
      await answer(id, { stepId: 'theme', value: 'city' });
      expect(slotsOf(id).slots.landmark?.url).toContain('kenney-city-kit-commercial');
      const after = JSON.parse(
        readFileSync(join(env.config.projectsDir, id, 'project.json'), 'utf8'),
      ) as Project;
      expect(after.templateId).toBe('race-3d');
      // The course keeps its circuit: no world shape for a race.
      expect(readConfig(id).params.some((p) => p.key === 'worldLayout')).toBe(false);
    });

    it('keeps the island and the template of a "race" made before GB-118', async () => {
      const id = await exploreGame('forest');
      const file = join(env.config.projectsDir, id, 'project.json');
      const old = JSON.parse(readFileSync(file, 'utf8'));
      writeFileSync(file, JSON.stringify({ ...old, genre: 'race-3d' }));
      await answer(id, { stepId: 'theme', value: 'city' });
      const after = JSON.parse(readFileSync(file, 'utf8')) as Project;
      expect(after.templateId).toBe('explore-3d');
      expect(param(id, 'worldLayout')).toBe('streets');
    });
  });

  it('never rewrites the files of an "Autre idée" game', async () => {
    cpSync(
      fileURLToPath(new URL('../../../templates/_base', import.meta.url)),
      join(env.root, 'templates', '_base'),
      { recursive: true },
    );
    const id = await newProject();
    await answer(id, { stepId: 'view', value: 'side' });
    await answer(id, { stepId: 'genre', value: 'custom', customText: 'Un chat qui vole' });
    await answer(id, { stepId: 'style', value: 'pixel-art' });
    await answer(id, { stepId: 'theme', value: 'grassland' });
    const gen = await post(`/api/projects/${id}/generate`);
    expect(gen.statusCode, gen.body).toBe(200);
    // What the AI wrote: its own colours and its own slots file.
    writeFileSync(gameFile(id, 'assets.json'), JSON.stringify({ schemaVersion: 1, slots: {} }));
    writeFileSync(gameFile(id, 'src-ai.js'), 'export const sky = "#123456";\n');
    const config = readFileSync(gameFile(id, 'game.config.json'), 'utf8');
    const res = await answer(id, { stepId: 'theme', value: 'desert' });
    expect(res.status).toBe(200);
    expect(res.body.project.theme).toBe('desert');
    expect(readFileSync(gameFile(id, 'assets.json'), 'utf8')).toBe(
      JSON.stringify({ schemaVersion: 1, slots: {} }),
    );
    expect(readFileSync(gameFile(id, 'src-ai.js'), 'utf8')).toBe('export const sky = "#123456";\n');
    expect(readFileSync(gameFile(id, 'game.config.json'), 'utf8')).toBe(config);
  });
});

describe('views of the game (GB-110)', () => {
  const ids = (res: { json(): { themes: { id: string }[] } }) =>
    res
      .json()
      .themes.map((t) => t.id)
      .sort();
  const projectFile = (id: string) => join(env.config.projectsDir, id, 'project.json');

  async function customProject(view: string): Promise<string> {
    const id = await newProject();
    await answer(id, { stepId: 'view', value: view });
    await answer(id, { stepId: 'genre', value: 'custom', customText: 'Un jeu' });
    await answer(id, { stepId: 'style', value: 'pixel-art' });
    return id;
  }

  it('lists the themes that exist in the view asked for', async () => {
    const side = await ctx.app.inject({
      url: '/api/themes?dimension=2d&style=pixel-art&genre=custom&view=side',
    });
    expect(ids(side)).toEqual(['desert', 'grassland']);
    const top = await ctx.app.inject({
      url: '/api/themes?dimension=2d&style=pixel-art&genre=custom&view=topdown',
    });
    expect(ids(top)).toEqual(['dungeon']);
    // "Autre idée" in the top-down view is drawn on the top-down scene (GB-110).
    expect(top.json().themes[0].preview.layout).toBe('topdown');
  });

  it('writes the dimension with the view, and keeps it consistent', async () => {
    const id = await newProject();
    const res = await answer(id, { stepId: 'view', value: 'topdown' });
    expect(res.body.project.dimension).toBe('2d');
    expect(res.body.project.wizard).toMatchObject({ view: 'topdown', dimension: '2d' });
    const three = await answer(id, { stepId: 'view', value: '3d' });
    expect(three.body.project.dimension).toBe('3d');
  });

  it('refuses a theme that has no picture for the view, with its own message', async () => {
    const id = await platformerProject();
    const res = await post(`/api/projects/${id}/wizard`, { stepId: 'theme', value: 'dungeon' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.messageKey).toBe('errors:theme_view_mismatch');
    // A theme the style does not have keeps the older message.
    const unknown = await post(`/api/projects/${id}/wizard`, { stepId: 'theme', value: 'forest' });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json().error.messageKey).toBe('errors:theme_unavailable');
  });

  it('drops the theme when the view changes, and refuses a genre of another view', async () => {
    const id = await customProject('side');
    await answer(id, { stepId: 'theme', value: 'desert' });
    const top = await answer(id, { stepId: 'view', value: 'topdown' });
    expect(top.body.project.theme).toBeNull();
    expect(top.body.project.wizard.theme).toBeUndefined();
    expect(top.body.project.genre).toBe('custom');
    const plat = await platformerProject();
    const res = await answer(plat, { stepId: 'view', value: 'topdown' });
    // The platformer disappears with the side view; the style stays.
    expect(res.body.project.genre).toBeNull();
    expect(res.body.project.style).toBe('pixel-art');
    const refused = await answer(plat, { stepId: 'genre', value: 'platformer' });
    expect(refused.status).toBe(400);
  });

  it('keeps the arcade genre in both 2D views', async () => {
    const id = await newProject();
    await answer(id, { stepId: 'view', value: 'topdown' });
    expect((await answer(id, { stepId: 'genre', value: 'arcade' })).status).toBe(200);
  });

  it('drops a hero picked for another view', async () => {
    const id = await customProject('side');
    const put = await ctx.app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/slots/hero`,
      payload: { heroId: 'ccc-theme' },
    });
    expect(put.statusCode, put.body).toBe(200);
    expect((await ctx.store.get(id)).wizard['slot.hero']).toBeDefined();
    const res = await answer(id, { stepId: 'view', value: 'topdown' });
    expect(res.body.project.wizard['slot.hero']).toBeUndefined();
  });

  it('refuses another view once the game is generated, but keeps the same one', async () => {
    const id = await platformerProject();
    await post(`/api/projects/${id}/generate`);
    const res = await post(`/api/projects/${id}/wizard`, { stepId: 'view', value: 'topdown' });
    expect(res.statusCode).toBe(409);
    expect((await answer(id, { stepId: 'view', value: 'side' })).status).toBe(200);
  });

  it('follows the rule by deduction for a project made before the view existed', async () => {
    const id = await platformerProject();
    const old = JSON.parse(readFileSync(projectFile(id), 'utf8'));
    delete old.wizard.view;
    old.wizard.theme = 'dungeon'; // a top-down theme on a platformer: the old bug
    old.theme = 'dungeon';
    writeFileSync(projectFile(id), JSON.stringify(old));
    // Answers that are not about the theme still work and write the deduced view.
    const rules = await answer(id, { stepId: 'rules', value: 'score' });
    expect(rules.status).toBe(200);
    expect(rules.body.project.wizard.view).toBe('side');
    const res = await post(`/api/projects/${id}/wizard`, { stepId: 'theme', value: 'dungeon' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.messageKey).toBe('errors:theme_view_mismatch');
    expect((await answer(id, { stepId: 'theme', value: 'desert' })).status).toBe(200);
  });

  it('drops a theme of another view when an older project is generated', async () => {
    const id = await platformerProject();
    const old = JSON.parse(readFileSync(projectFile(id), 'utf8'));
    old.wizard.theme = 'dungeon'; // a top-down theme on a side-view platformer
    old.theme = 'dungeon';
    writeFileSync(projectFile(id), JSON.stringify(old));
    const res = await post(`/api/projects/${id}/generate`);
    expect(res.statusCode, res.body).toBe(200);
    const project = await ctx.store.get(id);
    expect(project.theme).toBeNull();
    expect(project.wizard.theme).toBeUndefined();
  });

  it('an older arcade project without a view keeps both 2D views', async () => {
    const id = await newProject();
    await answer(id, { stepId: 'view', value: 'side' });
    await answer(id, { stepId: 'genre', value: 'arcade' });
    await answer(id, { stepId: 'style', value: 'pixel-art' });
    const old = JSON.parse(readFileSync(projectFile(id), 'utf8'));
    delete old.wizard.view;
    writeFileSync(projectFile(id), JSON.stringify(old));
    const res = await ctx.app.inject({
      url: '/api/themes?dimension=2d&style=pixel-art&genre=arcade',
    });
    expect(ids(res)).toEqual(['desert', 'dungeon', 'grassland']);
    expect((await answer(id, { stepId: 'theme', value: 'dungeon' })).status).toBe(200);
  });

  it('applyThemeInTurn repaints the game without committing a step', async () => {
    const id = await platformerProject();
    await answer(id, { stepId: 'theme', value: 'grassland' });
    await post(`/api/projects/${id}/generate`);
    const before = (await ctx.store.history(id)).length;
    const project = await ctx.store.applyThemeInTurn(id, { themeId: 'desert' });
    expect(project.theme).toBe('desert');
    expect(await ctx.store.hasChanges(id)).toBe(true);
    expect(await ctx.store.history(id)).toHaveLength(before);
    expect(
      AssetSlotsFileSchema.parse(
        JSON.parse(readFileSync(join(env.config.projectsDir, id, 'game', 'assets.json'), 'utf8')),
      ).theme,
    ).toBe('desert');
    // A cancelled turn restores project.json as well as the game.
    await ctx.store.discardChanges(id);
    expect(JSON.parse(readFileSync(projectFile(id), 'utf8')).theme).toBe('grassland');
    expect((await ctx.store.get(id)).wizard.theme).toBe('grassland');
    // The wrong view is refused the same way as the route does.
    await expect(ctx.store.applyThemeInTurn(id, { themeId: 'dungeon' })).rejects.toMatchObject({
      code: 'invalid_request',
    });
  });
});

describe('theme tools of the companion (GB-098)', () => {
  const catalog = () =>
    new ThemeCatalog({
      packs: ctx.packs,
      assets: new AssetIndex(env.config.assetsDir),
      animations: ctx.animations,
      heroes: new HeroIndex(env.config.assetsDir),
    });

  /** Deps like the runner builds them: the same store and catalogue as the routes. */
  function toolsFor(project: Project) {
    const themes = catalog();
    const deps: ThemeToolDeps = {
      project,
      locale: 'fr',
      list: (q) => themes.list(q),
      availability: (style, id, views) => themes.availability(style, id, views),
      apply: (themeId, text) =>
        ctx.store.applyThemeInTurn(project.id, { themeId, ...(text && { customText: text }) }),
      context: (p) => resolveThemeContext(p, ctx.packs, 'fr'),
    };
    const state: ThemeToolState = { project, themeContext: null };
    return { deps, state };
  }

  async function generatedPlatformer(theme: string): Promise<Project> {
    const id = await platformerProject();
    await answer(id, { stepId: 'theme', value: theme });
    await post(`/api/projects/${id}/generate`);
    return ctx.store.get(id);
  }
  const slotsOf = (id: string) =>
    AssetSlotsFileSchema.parse(
      JSON.parse(readFileSync(join(env.config.projectsDir, id, 'game', 'assets.json'), 'utf8')),
    );

  it('are part of the tools the hook can refuse in advanced mode', () => {
    expect(MODIFYING_TOOLS.has(SET_THEME_TOOL)).toBe(true);
    expect(MODIFYING_TOOLS.has(LIST_THEMES_TOOL)).toBe(false);
    expect(BASE_ALLOWED_TOOLS).toContain(SET_THEME_TOOL);
    expect(BASE_ALLOWED_TOOLS).toContain(LIST_THEMES_TOOL);
  });

  it('list_themes lists the themes of the style in the view of the game, with names', async () => {
    const project = await generatedPlatformer('grassland');
    const { deps, state } = toolsFor(project);
    const res = await listThemes(deps, state);
    expect(res.current).toEqual({ id: 'grassland', name: 'Prairie' });
    // Side view: the top-down dungeon is not offered.
    expect(res.themes.map((t) => t.id).sort()).toEqual(['desert', 'grassland']);
    expect(res.themes.every((t) => t.name && t.mainPack)).toBe(true);
    expect(res.themes[0]).not.toHaveProperty('preview');
    expect(res.invented.id).toBe('invented');
  });

  it('set_theme repaints a catalogue game like the panel, and the tools follow', async () => {
    const project = await generatedPlatformer('grassland');
    const { deps, state } = toolsFor(project);
    const res = await setTheme(deps, state, { themeId: 'desert' });
    expect(res).toMatchObject({
      ok: true,
      kind: 'catalogue',
      previousTheme: 'grassland',
      theme: { id: 'desert' },
    });
    expect('note' in res && res.note).toContain('undo');
    expect(slotsOf(project.id).theme).toBe('desert');
    expect(slotsOf(project.id).slots.enemy?.url).toBe('/assets/px-sand/Enemies/crab.png');
    // The search tools and the hero tools now read the new theme.
    expect(state.project.theme).toBe('desert');
    expect(state.themeContext?.themeId).toBe('desert');
    expect(state.themeContext?.themePacks).toContain('px-sand');
    // Nothing was committed: the end of the turn does it.
    expect(await ctx.store.hasChanges(project.id)).toBe(true);
  });

  it('set_theme accepts the invented theme with its description', async () => {
    const project = await generatedPlatformer('grassland');
    const { deps, state } = toolsFor(project);
    const res = await setTheme(deps, state, { themeId: 'invented', description: ' Un ciel rose ' });
    expect(res).toMatchObject({ ok: true, description: 'Un ciel rose' });
    expect('note' in res && res.note).toContain('Draw');
    expect((await ctx.store.get(project.id)).wizard['theme.customText']).toBe('Un ciel rose');
    expect(state.themeContext?.description).toBe('Un ciel rose');
  });

  it('set_theme on an "Autre idée" game only changes the theme of the project and says so', async () => {
    cpSync(
      fileURLToPath(new URL('../../../templates/_base', import.meta.url)),
      join(env.root, 'templates', '_base'),
      { recursive: true },
    );
    const id = await newProject();
    await answer(id, { stepId: 'view', value: 'side' });
    await answer(id, { stepId: 'genre', value: 'custom', customText: 'Un chat qui vole' });
    await answer(id, { stepId: 'style', value: 'pixel-art' });
    await answer(id, { stepId: 'theme', value: 'grassland' });
    await post(`/api/projects/${id}/generate`);
    writeFileSync(
      join(env.config.projectsDir, id, 'game', 'assets.json'),
      JSON.stringify({ schemaVersion: 1, slots: {} }),
    );
    const { deps, state } = toolsFor(await ctx.store.get(id));
    const res = await setTheme(deps, state, { themeId: 'desert' });
    expect(res).toMatchObject({ ok: true, kind: 'custom' });
    expect('note' in res && res.note).toContain('search_assets');
    expect(slotsOf(id)).toEqual({ schemaVersion: 1, slots: {} });
    expect((await ctx.store.get(id)).theme).toBe('desert');
  });

  it('set_theme refuses a theme of another view or style, and an unknown one', async () => {
    const project = await generatedPlatformer('grassland');
    const { deps, state } = toolsFor(project);
    const wrongView = await setTheme(deps, state, { themeId: 'dungeon' });
    expect('error' in wrongView && wrongView.error).toContain('view');
    const wrongStyle = await setTheme(deps, state, { themeId: 'forest' });
    expect('error' in wrongStyle && wrongStyle.error).toContain('style');
    const unknown = await setTheme(deps, state, { themeId: 'lava-castle' });
    expect('error' in unknown && unknown.error).toContain('list_themes');
    expect(state.project.theme).toBe('grassland');
    expect(await ctx.store.hasChanges(project.id)).toBe(false);
  });
});
