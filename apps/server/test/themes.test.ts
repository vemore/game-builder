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
  type Project,
} from '@game-builder/shared';
import type { AgentCompletionInput, AgentCompletionResult, AgentRunner } from '../src/agent/types';
import { buildApp, type AppContext } from '../src/app';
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
  await answer(id, { stepId: 'dimension', value: '2d' });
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
  async function ideaProject(): Promise<string> {
    const id = await newProject();
    await answer(id, { stepId: 'dimension', value: '2d' });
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
    const id = await ideaProject();
    answers.push(say({ theme: 'dungeon', description: '', reason: 'Une cabane sombre.' }));
    const res = await suggest(id);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ themeId: 'dungeon', reason: 'Une cabane sombre.' });
    // The prompt lists the themes of the style with their French names.
    expect(completions[0]!.prompt).toContain('- dungeon : Donjon');
    expect(completions[0]!.prompt).toContain('- grassland : Prairie');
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
    await answer(bare, { stepId: 'dimension', value: '2d' });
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
    await answer(id, { stepId: 'dimension', value: '2d' });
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
    await answer(id, { stepId: 'dimension', value: '2d' });
    await answer(id, { stepId: 'genre', value: 'topdown-adventure' });
    await answer(id, { stepId: 'style', value: 'pixel-art' });
    await answer(id, { stepId: 'theme', value: 'dungeon' });
    await post(`/api/projects/${id}/generate`);
    expect(slotsOf(id).slots.ground?.url).toBe('/assets/px-dungeon/Tiles/tile_0000.png');
    expect(param(id, 'grassColor')).toBe(THEME_PALETTES.dungeon.ground);
    await answer(id, { stepId: 'theme', value: 'invented' });
    expect(slotsOf(id).slots.ground).toBeUndefined();
    expect(param(id, 'grassColor')).not.toBe(THEME_PALETTES.dungeon.ground);
    await answer(id, { stepId: 'theme', value: 'dungeon' });
    expect(slotsOf(id).slots.ground?.url).toBe('/assets/px-dungeon/Tiles/tile_0000.png');
    expect(param(id, 'grassColor')).toBe(THEME_PALETTES.dungeon.ground);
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
    await answer(id, { stepId: 'dimension', value: '3d' });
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

  it('never rewrites the files of an "Autre idée" game', async () => {
    cpSync(
      fileURLToPath(new URL('../../../templates/_base', import.meta.url)),
      join(env.root, 'templates', '_base'),
      { recursive: true },
    );
    const id = await newProject();
    await answer(id, { stepId: 'dimension', value: '2d' });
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
