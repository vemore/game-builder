import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { join } from 'node:path';
import { GifWriter } from 'omggif';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import { HeroSearchResponseSchema, heroFitsProject, suggestHeroWords } from '@game-builder/shared';
import type { AgentRunner } from '../src/agent/types';
import { buildApp, type AppContext } from '../src/app';
import { HttpError } from '../src/errors';
import {
  bestImageName,
  cleanOnlineTitle,
  hasUsableFile,
  isStrictlyCc0,
  parseAssetPage,
  parseSearchResults,
  pickFiles,
  looksLikeCharacter,
  queryWords,
  toEnglishQuery,
  type OnlineHttp,
} from '../src/assets/online-source';
import { makePng, makeTempRoot, writeHeroes, writeManifest } from './helpers';

const runner: AgentRunner = {
  async run() {
    return { outcome: 'success', sessionId: 's', finalText: 'ok' };
  },
};

const SEARCH_HTML = `<div class="views-row views-row-1 art-previews-inline">
<span class="art-preview-title"><a href="/content/a-cat">A Cat</a></span>
<a href="/content/a-cat"><img src='https://opengameart.org/sites/default/files/styles/thumbnail/public/cat.png'  alt='Preview'></a></div>
<div class="views-row views-row-2"><span class="art-preview-title"><a href="/content/cat-dog">Cat &amp; Dog</a></span></div>`;

const pageHtml = (opts: {
  license?: string;
  type?: string;
  file?: string;
  fileType?: string;
  title?: string;
}) => `
<html><head><title>${opts.title ?? 'A Cat'} | OpenGameArt.org</title></head><body>
<div class="field field-name-field-art-type"><div class="field-items"><div class="field-item even"><a href="/x">${opts.type ?? '2D Art'}</a></div></div></div>
<div class='license-icon'><div class='license-name'>${opts.license ?? 'CC0'}</div></div>
<a href="/users/dan" property="foaf:name" datatype="">dannorder</a>
<div class="field field-name-field-art-files"><div class="field-items"><span class="file"><a href="https://opengameart.org/sites/default/files/${opts.file ?? 'cat_idle.png'}" type="${opts.fileType ?? 'image/png'}; length=70" target="_blank">x</a></span></div></div><ul class="links inline"></ul>
</body></html>`;

/** A minimal stored (uncompressed) zip archive. */
function storedZip(files: { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name);
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x800, 6);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x800, 8);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

/** A small two-colour character, the default download (a 1x1 picture is refused as an icon). */
const HERO_PNG = makePng(24, 32, (x, y) =>
  x >= 4 && x < 20 && y >= 2 && y < 30
    ? y < 10
      ? [220, 60, 60, 255]
      : [40, 90, 220, 255]
    : [0, 0, 0, 0],
);

class FakeHttp implements OnlineHttp {
  urls: string[] = [];
  fail = false;
  /** Downloadable files by URL (default: a small hero PNG). */
  files: Record<string, Buffer> = {};
  /** HTML answered to a search, by its `keys` (default: SEARCH_HTML). */
  searches: Record<string, string> = {};
  constructor(readonly pages: Record<string, string>) {}
  async getText(url: string): Promise<string> {
    this.urls.push(url);
    if (this.fail) throw new HttpError('online_unavailable', 'offline');
    if (url.includes('art-search-advanced')) {
      const keys = new URL(url).searchParams.get('keys') ?? '';
      return this.searches[keys] ?? SEARCH_HTML;
    }
    const page = this.pages[url];
    if (!page) throw new HttpError('online_unavailable', 'no page');
    return page;
  }
  async getBuffer(url: string): Promise<Buffer> {
    this.urls.push(url);
    if (this.fail) throw new HttpError('online_unavailable', 'offline');
    return this.files[url] ?? HERO_PNG;
  }
}

describe('online source parsing', () => {
  it('reads search results and asset pages', () => {
    const results = parseSearchResults(SEARCH_HTML);
    expect(results.map((r) => r.id)).toEqual(['a-cat', 'cat-dog']);
    expect(results[1]!.title).toBe('Cat & Dog');
    expect(results[0]!.thumbnail).toContain('cat.png');
    const page = parseAssetPage(pageHtml({}));
    expect(page).toMatchObject({ title: 'A Cat', artType: '2D Art', licenses: ['CC0'] });
    expect(page.author).toBe('dannorder');
    expect(page.files[0]!.name).toBe('cat_idle.png');
  });

  it('accepts only pages whose every licence is exactly CC0', () => {
    expect(isStrictlyCc0(['CC0'])).toBe(true);
    expect(isStrictlyCc0([])).toBe(false);
    expect(isStrictlyCc0(['CC0', 'CC-BY 3.0'])).toBe(false);
    expect(isStrictlyCc0(['CC-BY-SA 3.0'])).toBe(false);
  });

  it('picks usable files per dimension', () => {
    const f = (name: string) => ({
      url: `https://opengameart.org/x/${name}`,
      name,
      type: '',
      length: 1,
    });
    const files = [f('preview.png'), f('hero.png'), f('pack.zip'), f('m.glb')];
    const two = pickFiles(files, '2d');
    expect(two.direct.map((x) => x.name)).toEqual(['hero.png']);
    expect(two.zips).toHaveLength(1);
    expect(pickFiles(files, '3d').direct.map((x) => x.name)).toEqual(['m.glb']);
    // GIF, WebP and JPEG files are tried too, after the PNG ones.
    const mixed = [f('a.jpg'), f('b.webp'), f('c.gif'), f('d.png'), f('preview.gif')];
    expect(pickFiles(mixed, '2d').direct.map((x) => x.name)).toEqual(['d.png', 'c.gif', 'b.webp']);
    expect(
      bestImageName([
        { name: 'b/walk.png', size: 1 },
        { name: 'a/idle.png', size: 1 },
      ]),
    ).toBe('a/idle.png');
  });
});

/** A page reduced to what the relevance filter reads: its title and its tags. */
const taggedPage = (title: string, tags: string[]) =>
  parseAssetPage(
    `<title>${title} | OpenGameArt.org</title><div class="field field-name-field-art-tags"><div class="field-items">` +
      tags
        .map(
          (t) =>
            `<div class="field-item"><a href="/art-search-advanced?field_art_tags_tid=${t}">${t}</a></div>`,
        )
        .join('') +
      `</div></div><div class="field field-name-field-art-licenses">`,
  );

describe('online hero relevance filter', () => {
  const refused: [string, string, string[], string[]][] = [
    ['font', 'Boxy Bold Font+', ['font', 'boxy', 'bold', 'bitmap', 'pixel'], ['fox']],
    ['effects', 'Lots of game effects', ['aura', 'blast', 'fire'], ['dragon']],
    ['gui', 'New Blue Gui', ['gui', 'tech', 'ui', 'interface'], ['dragon']],
    [
      'gui with the word in the title',
      'Tiny RPG - Dragon Regalia GUI',
      ['interface', 'ui', 'hud', 'Pixel Art', 'jrpg', 'Fantasy', 'Icon'],
      ['dragon'],
    ],
    [
      'tilesets',
      'Zelda-like tilesets and sprites',
      ['pixelart', 'zelda', 'Top-down', 'RPG'],
      ['dragon'],
    ],
    [
      'mixed pack',
      'Dungeon Crawl Selected Upscale',
      ['RPG', 'Sprite', 'ogre', 'dragon', 'monster', 'Enemy', 'Icon', 'Item', 'sword'],
      ['dragon'],
    ],
    [
      'foliage',
      'Foliage Pack (100x)',
      ['Platformer', 'tiles', 'tree', 'foliage', 'nature'],
      ['cat'],
    ],
    ['items', 'Pixel Art Dungeon Items', ['dungeon', 'Item', 'items', 'potion', 'cat'], ['cat']],
  ];
  it.each(refused)('refuses %s', (_why, title, tags, words) => {
    expect(looksLikeCharacter(taggedPage(title, tags), words)).toBe(false);
  });

  const kept: [string, string[], string[]][] = [
    ['Fox', ['animal', 'Pixel Art', 'fox'], ['fox']],
    ['Cat & Dog - Free Sprites', ['Sprite', 'animal', 'cat', 'dog', 'Platformer'], ['cat']],
    ['Icy Tower Fairy Sprites', ['icy tower', 'fairy', 'Fantasy', 'Pixel Art'], ['fairy']],
    ['Gum Bot sprites', ['pixelart', 'Platformer'], ['robot']],
    ['Classic Hero', ['Platformer', 'hero'], ['hero']],
    ['Animated Wild Animals', ['animals', 'animal', 'deer', 'fox', 'forest'], ['fox']],
    ['Xenia the Linux Fox sprites', ['Xenia', 'Portrait', 'linux', 'furry'], ['fox']],
    [
      'Flappy Dragon Sprite Sheets',
      ['flappy', 'dragon', 'monster', 'creature', 'Sprite'],
      ['dragon'],
    ],
    ['Dragons', ['dragon', 'monster', 'pixelart', 'creature', 'Sprite'], ['dragon']],
    ['Dragon icons', ['dragon', 'icon', 'creature'], ['dragon']],
    ['Cat', ['icon', 'cat'], ['cat']],
  ];
  it.each(kept)('keeps %s', (title, tags, words) => {
    expect(looksLikeCharacter(taggedPage(title, tags), words)).toBe(true);
  });

  it('reads the tags of a page', () => {
    expect(taggedPage('Fox', ['animal', 'fox']).tags).toEqual(['animal', 'fox']);
    expect(parseAssetPage(pageHtml({})).tags).toEqual([]);
  });
});

describe('online search words and names', () => {
  it('translates French words to English and keeps the others', () => {
    expect(toEnglishQuery('chat')).toBe('cat');
    expect(toEnglishQuery('Chevalier, dragon')).toBe('knight dragon');
    expect(toEnglishQuery('fée')).toBe('fairy');
    expect(toEnglishQuery('cat')).toBe('cat');
    expect(toEnglishQuery('zorglub')).toBe('zorglub');
    for (const word of [
      'chat',
      'chien',
      'princesse',
      'renard',
      'dinosaure',
      'fantôme',
      'guerrier',
    ]) {
      expect(toEnglishQuery(word)).not.toBe(word);
    }
  });

  it('derives a readable name from a page title', () => {
    expect(cleanOnlineTitle('Cat & Dog - Free Sprites')).toBe('Cat & Dog');
    expect(cleanOnlineTitle('Gum Bot sprites')).toBe('Gum Bot');
    expect(cleanOnlineTitle('Classic Hero')).toBe('Classic Hero');
    expect(cleanOnlineTitle('Knight Sprite Sheet v2.1 (CC0)')).toBe('Knight');
    expect(cleanOnlineTitle('Free CC0 Dragon Pack - Version 3')).toBe('Dragon');
    expect(cleanOnlineTitle('Sprites')).toBe('Sprites');
  });

  it('recognises pages that offer a usable file', () => {
    const page = (file: string, type = '', preview?: string) =>
      parseAssetPage(
        pageHtml({ file, fileType: type }).replace(
          '</body>',
          preview
            ? `<div class="field-name-field-art-preview"><img src="https://opengameart.org/sites/default/files/${preview}"></div></body>`
            : '</body>',
        ),
      );
    expect(hasUsableFile(page('cat.png'), '2d')).toBe(true);
    expect(hasUsableFile(page('cat.gif'), '2d')).toBe(true);
    expect(hasUsableFile(page('cat.webp'), '2d')).toBe(true);
    expect(hasUsableFile(page('cat.jpg'), '2d')).toBe(true);
    expect(hasUsableFile(page('cat.bmp'), '2d')).toBe(false);
    expect(hasUsableFile(page('bot.fbx', 'application/octet-stream'), '3d')).toBe(false);
    expect(hasUsableFile(page('bot.glb', 'model/gltf-binary'), '3d')).toBe(false); // no preview
    expect(hasUsableFile(page('bot.glb', 'model/gltf-binary', 'p.png'), '3d')).toBe(true);
  });
});

describe('heroes API and online downloads', () => {
  let env: ReturnType<typeof makeTempRoot>;
  let ctx: AppContext;
  let http: FakeHttp;

  beforeEach(async () => {
    env = makeTempRoot();
    writeManifest(env.config.assetsDir);
    writeHeroes(env.config.assetsDir);
    mkdirSync(env.config.webDistDir, { recursive: true });
    writeFileSync(join(env.config.webDistDir, 'index.html'), '<!doctype html>');
    http = new FakeHttp({
      'https://opengameart.org/content/a-cat': pageHtml({}),
      'https://opengameart.org/content/nc-cat': pageHtml({ license: 'CC-BY 3.0' }),
      'https://opengameart.org/content/model-cat': pageHtml({ type: '3D Art' }),
    });
    const guard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      providers: [],
      logger: { warn: () => {} },
    });
    ctx = await buildApp({ config: env.config, guard, runner, onlineHttp: http });
  });
  afterEach(async () => {
    await ctx.app.close();
    env.cleanup();
  });

  const get = async (url: string) => {
    const res = await ctx.app.inject({ method: 'GET', url });
    return { status: res.statusCode, body: res.json() };
  };

  it('filters the heroes for the genre and dimension of the project', async () => {
    const side = HeroSearchResponseSchema.parse(
      (await get('/api/heroes?genre=platformer&dimension=2d')).body,
    );
    expect(side.heroes.map((h) => h.id)).toEqual(['kenney-test/knight']);
    const top = HeroSearchResponseSchema.parse(
      (await get('/api/heroes?genre=topdown-adventure&dimension=2d')).body,
    );
    expect(top.heroes.map((h) => h.id)).toEqual(['kenney-test/robot']);
    const arcade = HeroSearchResponseSchema.parse(
      (await get('/api/heroes?genre=arcade&dimension=2d')).body,
    );
    expect(arcade.total).toBe(2);
    const threeD = HeroSearchResponseSchema.parse(
      (await get('/api/heroes?genre=explore-3d&dimension=3d')).body,
    );
    expect(threeD.heroes.map((h) => h.id)).toEqual(['kenney-test/cat3d']);
  });

  it('searches in French and English and only suggests words that return a hero', async () => {
    const fr = (await get('/api/heroes?dimension=3d&q=chat&lng=fr')).body;
    expect(fr.heroes.map((h: { id: string }) => h.id)).toEqual(['kenney-test/cat3d']);
    expect((await get('/api/heroes?dimension=2d&q=chevalier')).body.total).toBe(1);
    expect((await get('/api/heroes?dimension=2d&q=dragon')).body.total).toBe(0);
    const res = HeroSearchResponseSchema.parse(
      (await get('/api/heroes?dimension=2d&genre=platformer&lng=fr')).body,
    );
    expect(res.suggestions).toEqual(['chevalier']);
    for (const word of res.suggestions) {
      const hit = await get(
        `/api/heroes?dimension=2d&genre=platformer&q=${encodeURIComponent(word)}`,
      );
      expect(hit.body.total).toBeGreaterThan(0);
    }
  });

  it('fills the hero slot from a hero id and exposes the credits', async () => {
    const created = await ctx.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: 'Jeu', emoji: '🎮' },
    });
    const id = created.json().project.id as string;
    for (const [stepId, value] of [
      ['view', 'side'],
      ['genre', 'platformer'],
    ]) {
      await ctx.app.inject({
        method: 'POST',
        url: `/api/projects/${id}/wizard`,
        payload: { stepId, value },
      });
    }
    const put = await ctx.app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/slots/hero`,
      payload: { heroId: 'kenney-test/knight' },
    });
    expect(put.statusCode).toBe(200);
    const project = (await get(`/api/projects/${id}`)).body.project;
    const slot = JSON.parse(project.wizard['slot.hero']);
    expect(slot).toMatchObject({
      heroId: 'kenney-test/knight',
      facing: 'side',
      name: { fr: 'Chevalier', en: 'Knight' },
      preview: '/assets/kenney-test/knight.png',
    });
    expect(slot.frames.walk).toEqual(['/assets/kenney-test/knight.png']);
    expect((await get(`/api/projects/${id}/credits`)).body.credits).toEqual([
      { slot: 'hero', name: 'Chevalier', source: 'https://kenney.nl/' },
    ]);
    expect((await get(`/api/projects/${id}/credits?locale=en`)).body.credits).toEqual([
      { slot: 'hero', name: 'Knight', source: 'https://kenney.nl/' },
    ]);
    // A 3D hero does not fit a 2D sprite slot.
    const bad = await ctx.app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/slots/hero`,
      payload: { heroId: 'kenney-test/cat3d' },
    });
    expect(bad.statusCode).toBe(400);
    // GB-128: a top-down hero does not fit a side-view game.
    const wrongView = await ctx.app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/slots/hero`,
      payload: { heroId: 'kenney-test/robot' },
    });
    expect(wrongView.statusCode).toBe(400);
    expect(wrongView.json().error.messageKey).toBe('errors:hero_wrong_view');
  });

  it('searches online, downloads a CC0 picture, records its source and counts the quota', async () => {
    const search = await get('/api/online-assets/search?q=cat&dimension=2d');
    expect(search.status).toBe(200);
    expect(search.body.results[0].id).toBe('a-cat');
    const url = http.urls.find((u) => u.includes('art-search-advanced'))!;
    expect(url).toContain('field_art_licenses_tid%5B%5D=4');
    expect(search.body.quota).toEqual({ limit: 5, remaining: 5 });

    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/online-assets/download',
      payload: { id: 'a-cat', dimension: '2d' },
    });
    expect(res.statusCode).toBe(200);
    const { hero, quota } = res.json();
    expect(hero).toMatchObject({
      id: 'online/a-cat',
      origin: 'online',
      source: 'https://opengameart.org/content/a-cat',
      author: 'dannorder',
      license: 'CC0',
    });
    expect(existsSync(join(env.config.assetsDir, hero.image))).toBe(true);
    expect(quota.remaining).toBe(4);
    // The new hero is part of the index and can fill the slot.
    const heroes = (await get('/api/heroes?dimension=2d&q=cat')).body;
    expect(heroes.heroes.map((h: { id: string }) => h.id)).toContain('online/a-cat');
    expect(
      JSON.parse(readFileSync(join(env.config.assetsDir, 'online-heroes.json'), 'utf8')).heroes,
    ).toHaveLength(1);
  });

  it('refuses a page that is not strictly CC0, the wrong art type, and unknown hosts', async () => {
    const nc = await ctx.app.inject({
      method: 'POST',
      url: '/api/online-assets/download',
      payload: { id: 'nc-cat' },
    });
    expect(nc.statusCode).toBe(400);
    expect(nc.json().error.messageKey).toBe('errors:online_not_cc0');
    const wrong = await ctx.app.inject({
      method: 'POST',
      url: '/api/online-assets/download',
      payload: { id: 'model-cat', dimension: '2d' },
    });
    expect(wrong.statusCode).toBe(400);
    expect(existsSync(join(env.config.assetsDir, 'online', 'nc-cat'))).toBe(false);
    const evil = await ctx.app.inject({
      method: 'POST',
      url: '/api/online-assets/download',
      payload: { id: '../etc' },
    });
    expect(evil.statusCode).toBe(400);
  });

  it('stops at the daily download limit', async () => {
    for (let i = 0; i < 5; i++) {
      const ok = await ctx.app.inject({
        method: 'POST',
        url: '/api/online-assets/download',
        payload: { id: 'a-cat' },
      });
      expect(ok.statusCode).toBe(200);
    }
    const limit = await ctx.app.inject({
      method: 'POST',
      url: '/api/online-assets/download',
      payload: { id: 'a-cat' },
    });
    expect(limit.statusCode).toBe(429);
    expect(limit.json().error.code).toBe('download_limit');
  });

  it('translates a French search, falls back to the typed word, and hides unusable pages', async () => {
    http.searches['cat'] = SEARCH_HTML;
    http.searches['zorglub'] = '<html></html>';
    const fr = await get('/api/online-assets/search?q=chat&dimension=2d');
    expect(fr.body.results.map((r: { id: string }) => r.id)).toEqual(['a-cat']);
    const keys = http.urls
      .filter((u) => u.includes('art-search-advanced'))
      .map((u) => new URL(u).searchParams.get('keys'));
    expect(keys).toEqual(['cat']);

    // 'rose' is translated to 'pink', which finds nothing here: the typed word is tried next.
    http.searches['rose'] = SEARCH_HTML;
    http.searches['pink'] = '<html></html>';
    const fallback = await get('/api/online-assets/search?q=rose&dimension=2d');
    expect(fallback.body.results).toHaveLength(1);

    // A page whose only file is an FBX model is not offered.
    http.pages['https://opengameart.org/content/fbx-dragon'] = pageHtml({
      file: 'dragon.fbx',
      fileType: 'application/octet-stream',
    });
    http.searches['dragon'] = SEARCH_HTML.replaceAll('a-cat', 'fbx-dragon').replace(
      'cat-dog',
      'missing-page',
    );
    const none = await get('/api/online-assets/search?q=dragon&dimension=2d');
    expect(none.body.results).toEqual([]);
    expect(http.urls.some((u) => u.endsWith('/content/fbx-dragon'))).toBe(true);
  });

  describe('multi-word searches (GB-046)', () => {
    const row = (slug: string, title: string) =>
      `<div class="views-row"><span class="art-preview-title"><a href="/content/${slug}">${title}</a></span></div>`;
    const offer = (slug: string, title: string) => {
      http.pages[`https://opengameart.org/content/${slug}`] = pageHtml({ title });
      return row(slug, title);
    };
    const keysSearched = () =>
      http.urls
        .filter((u) => u.includes('art-search-advanced'))
        .map((u) => new URL(u).searchParams.get('keys'));
    const ids = (res: { body: { results: { id: string }[] } }) => res.body.results.map((r) => r.id);

    it('searches each word when no page holds them all, and puts the best match first', async () => {
      http.searches['ninja girl'] =
        offer('ninja-adventure', 'Ninja Adventure') + offer('alien-ninja', 'Alien ninja');
      http.searches['ninja'] =
        offer('ninja-adventure', 'Ninja Adventure') +
        offer('ninja-girl', 'Ninja Girl - Free Sprite');
      http.searches['girl'] =
        offer('adventurer-girl', 'Adventurer Girl') +
        offer('unrelated', 'Something else entirely') +
        offer('alien-ninja', 'Alien ninja');
      http.searches['unrelated'] = '';
      const res = await get('/api/online-assets/search?q=ninja%20girl&dimension=2d');
      expect(ids(res)).toEqual(['ninja-girl', 'ninja-adventure', 'alien-ninja', 'adventurer-girl']);
      expect(keysSearched()).toEqual(['ninja girl', 'ninja', 'girl']);
    });

    it('does not repeat the search word by word when a page holds every word', async () => {
      http.searches['ninja girl'] =
        offer('ninja-adventure', 'Ninja Adventure') +
        offer('ninja-girl', 'Ninja Girl - Free Sprite');
      const res = await get('/api/online-assets/search?q=ninja%20girl&dimension=2d');
      expect(ids(res)).toEqual(['ninja-girl', 'ninja-adventure']);
      expect(keysSearched()).toEqual(['ninja girl']);
    });

    it('searches the words of a French query too, and ignores filler words', async () => {
      http.searches['ninja girl'] = offer('ninja-adventure', 'Ninja Adventure');
      http.searches['ninja'] = offer('ninja-girl', 'Ninja Girl');
      http.searches['girl'] = '';
      const res = await get('/api/online-assets/search?q=ninja%20fille&dimension=2d');
      expect(ids(res)).toEqual(['ninja-girl', 'ninja-adventure']);
      expect(queryWords('The ninja, free sprite of a girl')).toEqual(['ninja', 'girl']);
    });

    it('does not remember a page that failed to load: it is offered at the next search', async () => {
      const flaky = row('flaky-hero', 'Flaky Hero');
      http.searches['flaky'] = flaky;
      expect(ids(await get('/api/online-assets/search?q=flaky&dimension=2d'))).toEqual([]);
      http.pages['https://opengameart.org/content/flaky-hero'] = pageHtml({ title: 'Flaky Hero' });
      expect(ids(await get('/api/online-assets/search?q=flaky&dimension=2d'))).toEqual([
        'flaky-hero',
      ]);
    });

    it('makes one search when the same one is asked twice at once, then answers from memory', async () => {
      http.searches['solo'] = offer('solo-hero', 'Solo Hero');
      const [a, b] = await Promise.all([
        get('/api/online-assets/search?q=solo&dimension=2d'),
        get('/api/online-assets/search?q=solo&dimension=2d'),
      ]);
      expect(ids(a)).toEqual(['solo-hero']);
      expect(ids(b)).toEqual(['solo-hero']);
      await get('/api/online-assets/search?q=solo&dimension=2d');
      expect(keysSearched()).toEqual(['solo']);
    });
  });

  it('does not offer or download a font page', async () => {
    http.pages['https://opengameart.org/content/a-cat'] = pageHtml({ title: 'Boxy Font' }).replace(
      "<div class='license-icon'>",
      '<div class="field-name-field-art-tags"><a href="/x">font</a></div><div class="field-name-field-art-licenses"></div><div class=\'license-icon\'>',
    );
    const found = await ctx.app.inject({
      method: 'GET',
      url: '/api/online-assets/search?q=cat&dimension=2d',
    });
    expect(found.json().results.map((r: { id: string }) => r.id)).not.toContain('a-cat');
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/online-assets/download',
      payload: { id: 'a-cat', dimension: '2d' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('cuts a downloaded sprite sheet into walking frames and names the hero cleanly', async () => {
    const PINK: [number, number, number, number] = [255, 120, 200, 255];
    const sheet = makePng(96, 48, (x, y) => {
      const lx = (x % 24) - 6;
      const ly = (y % 24) - 4;
      return lx >= 0 && lx < 12 && ly >= 0 && ly < 14
        ? ly < 4
          ? [20, 20, 30, 255]
          : [40, 90, 220, 255]
        : PINK;
    });
    http.pages['https://opengameart.org/content/gum-bot-sprites'] = pageHtml({
      title: 'Gum Bot sprites',
      file: 'Gum Bot sprites.png',
    });
    http.files['https://opengameart.org/sites/default/files/Gum Bot sprites.png'] = sheet;
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/online-assets/download',
      payload: { id: 'gum-bot-sprites', dimension: '2d' },
    });
    expect(res.statusCode).toBe(200);
    const { hero } = res.json();
    expect(hero.name).toEqual({ fr: 'Gum Bot', en: 'Gum Bot' });
    expect(hero.tags).not.toContain('sprites');
    expect(hero.frames.walk).toHaveLength(4);
    expect(hero.frames.idle).toEqual([hero.frames.walk[0]]);
    expect(hero.image).toBe(hero.frames.walk[0]);
    expect(hero).toMatchObject({ width: 12, height: 14, pixelArt: true });
    for (const frame of hero.frames.walk) {
      expect(existsSync(join(env.config.assetsDir, frame))).toBe(true);
    }
    expect(existsSync(join(env.config.assetsDir, 'online', 'gum-bot-sprites', 'hero.png'))).toBe(
      false,
    );
  });

  it('lists only what can be downloaded: same file selection and cutting as the download', async () => {
    // A zip is opened by the audited extractor of assets-tools.
    mkdirSync(join(env.root, 'assets-tools', 'src', 'lib'), { recursive: true });
    copyFileSync(
      join(__dirname, '..', '..', '..', 'assets-tools', 'src', 'lib', 'zip.mjs'),
      join(env.root, 'assets-tools', 'src', 'lib', 'zip.mjs'),
    );
    const BLUE: [number, number, number, number] = [40, 90, 220, 255];
    const GRASS: [number, number, number, number] = [110, 190, 90, 255];
    const hero = makePng(60, 60, (x, y) =>
      x > 15 && x < 45 && y > 8 && y < 55 ? (y < 20 ? [20, 20, 30, 255] : BLUE) : [0, 0, 0, 0],
    );
    // A scene: fenced grass with several animals, not one subject.
    const scene = makePng(200, 120, (x, y) => {
      if (x < 4 || x >= 196 || y < 4 || y >= 116) return GRASS;
      if (x < 8 || x >= 192 || y < 8 || y >= 112) return [120, 70, 40, 255];
      for (const ox of [30, 70, 110, 150]) {
        if (x >= ox && x < ox + 14 && y >= 60 && y < 76) return BLUE;
      }
      return GRASS;
    });
    const pages: Record<string, { file: string; type?: string; data: Buffer }> = {
      'good-hero': { file: 'hero.png', data: hero },
      'only-gif': { file: 'cat.gif', type: 'image/gif', data: Buffer.from('GIF89a') },
      'gif-zip': {
        file: 'cat sprite.zip',
        type: 'application/zip',
        data: storedZip([{ name: 'cat sprite/walk.gif', data: Buffer.from('GIF89a') }]),
      },
      'png-zip': {
        file: 'pack.zip',
        type: 'application/zip',
        data: storedZip([
          { name: 'Examples/scene.png', data: scene },
          { name: 'sprites/hero.png', data: hero },
        ]),
      },
      'scene-only': { file: 'scene.png', data: scene },
    };
    const rows: string[] = [];
    for (const [slug, page] of Object.entries(pages)) {
      http.pages[`https://opengameart.org/content/${slug}`] = pageHtml({
        file: page.file,
        fileType: page.type,
        title: slug,
      });
      http.files[`https://opengameart.org/sites/default/files/${page.file}`] = page.data;
      rows.push(
        `<div class="views-row"><span class="art-preview-title"><a href="/content/${slug}">${slug}</a></span></div>`,
      );
    }
    http.searches['mixed'] = rows.join('\n');

    const search = await get('/api/online-assets/search?q=mixed&dimension=2d');
    const listed: string[] = search.body.results.map((r: { id: string }) => r.id);
    expect(listed).toEqual(['good-hero', 'png-zip']);

    // Everything listed downloads (reusing what the search already cut); the rest is refused.
    for (const slug of Object.keys(pages)) {
      const res = await ctx.app.inject({
        method: 'POST',
        url: '/api/online-assets/download',
        payload: { id: slug, dimension: '2d' },
      });
      if (listed.includes(slug)) expect(res.statusCode, slug).toBe(200);
      else {
        expect(res.statusCode, slug).toBe(400);
        expect(res.json().error.messageKey).toBe('errors:online_unsupported');
      }
    }
    // The banner in the archive was skipped (examples are never heroes).
    const downloaded = join(env.config.assetsDir, 'online', 'png-zip', 'hero.png');
    expect(existsSync(downloaded)).toBe(true);
    // The pictures were fetched once: the download reuses the search.
    expect(http.urls.filter((u) => u.endsWith('/hero.png')).length).toBe(1);
  });

  it('refuses a picture that cannot be cut, and leaves nothing behind', async () => {
    http.pages['https://opengameart.org/content/empty'] = pageHtml({ file: 'empty.png' });
    http.files['https://opengameart.org/sites/default/files/empty.png'] = makePng(32, 32, () => [
      0, 0, 0, 0,
    ]);
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/online-assets/download',
      payload: { id: 'empty', dimension: '2d' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.messageKey).toBe('errors:online_unsupported');
    expect(existsSync(join(env.config.assetsDir, 'online', 'empty'))).toBe(false);
    const quota = await get('/api/online-assets/search?q=cat');
    expect(quota.body.quota.remaining).toBe(5);
  });

  it('answers a clean 503 when the network is down, and the library keeps working', async () => {
    http.fail = true;
    const search = await get('/api/online-assets/search?q=cat');
    expect(search.status).toBe(503);
    expect(search.body.error).toMatchObject({
      code: 'online_unavailable',
      messageKey: 'errors:online_unavailable',
    });
    expect((await get('/api/heroes?dimension=2d')).status).toBe(200);
  });
});

describe('shared hero helpers', () => {
  it('matches heroes to genres', () => {
    const side = { views: ['side' as const], dimension: '2d' as const };
    expect(heroFitsProject(side, 'platformer', '2d')).toBe(true);
    expect(heroFitsProject(side, 'topdown-adventure', '2d')).toBe(false);
    expect(heroFitsProject(side, 'custom', '2d')).toBe(true);
    expect(heroFitsProject(side, 'explore-3d', '3d')).toBe(false);
    expect(
      suggestHeroWords([{ name: { fr: 'Robot', en: 'Robot' }, tags: ['robot'] }], 'fr'),
    ).toEqual(['robot']);
  });
});

describe('online heroes from other formats and separate frames (GB-013)', () => {
  let env: ReturnType<typeof makeTempRoot>;
  let ctx: AppContext;
  let http: FakeHttp;
  /** Asked for each sheet with more rows than its walk; answers with these rows. */
  let answer = '{"jump": 1, "hurt": null}';
  const asked: unknown[] = [];

  const aiRunner: AgentRunner = {
    ...runner,
    async complete(input) {
      asked.push(input.images?.length);
      return { outcome: 'success', text: answer };
    },
  };

  beforeEach(async () => {
    asked.length = 0;
    answer = '{"jump": 1, "hurt": null}';
    env = makeTempRoot();
    writeManifest(env.config.assetsDir);
    writeHeroes(env.config.assetsDir);
    mkdirSync(env.config.webDistDir, { recursive: true });
    writeFileSync(join(env.config.webDistDir, 'index.html'), '<!doctype html>');
    mkdirSync(join(env.root, 'assets-tools', 'src', 'lib'), { recursive: true });
    copyFileSync(
      join(__dirname, '..', '..', '..', 'assets-tools', 'src', 'lib', 'zip.mjs'),
      join(env.root, 'assets-tools', 'src', 'lib', 'zip.mjs'),
    );
    http = new FakeHttp({});
    const guard = new QuotaGuard({
      config: DEFAULT_QUOTA_CONFIG,
      providers: [],
      logger: { warn: () => {} },
    });
    ctx = await buildApp({ config: env.config, guard, runner: aiRunner, onlineHttp: http });
  });
  afterEach(async () => {
    await ctx.app.close();
    env.cleanup();
  });

  const BLUE: [number, number, number, number] = [40, 90, 220, 255];
  const DARK: [number, number, number, number] = [20, 20, 30, 255];
  const RED: [number, number, number, number] = [220, 40, 40, 255];
  const CLEAR: [number, number, number, number] = [0, 0, 0, 0];

  /** One character picture (transparent): `lift` raises the feet (a jump), `h` its height. */
  const frame = (h = 36, shade: 'blue' | 'red' = 'blue') =>
    makePng(48, 64, (x, y) => {
      const top = 64 - 4 - h;
      if (x < 12 || x >= 36 || y < top || y >= 60) return CLEAR;
      return y < top + 8 ? DARK : shade === 'blue' ? BLUE : RED;
    });
  const names = (prefix: string, count: number, from = 1) =>
    Array.from({ length: count }, (_, i) => `png/${prefix} (${from + i}).png`);

  const offer = (slug: string, file: string, data: Buffer, type = 'application/octet-stream') => {
    http.pages[`https://opengameart.org/content/${slug}`] = pageHtml({
      title: slug,
      file,
      fileType: type,
    });
    http.files[`https://opengameart.org/sites/default/files/${file}`] = data;
  };
  const download = (id: string) =>
    ctx.app.inject({
      method: 'POST',
      url: '/api/online-assets/download',
      payload: { id, dimension: '2d' },
    });

  it('recognises the animations of a zip of separate frames (Idle (1).png, Run (1).png...)', async () => {
    const entries = [
      ...names('Idle', 4).map((name, i) => ({ name, data: frame(36 - i) })),
      ...names('Run', 6).map((name, i) => ({ name, data: frame(34 + (i % 2)) })),
      ...names('Jump', 5).map((name, i) => ({ name, data: frame(30 + i * 3) })),
      ...names('Dead', 4).map((name, i) => ({ name, data: frame(30 - i * 6) })),
      ...names('Attack', 4).map((name, i) => ({ name, data: frame(36 + i) })),
      { name: 'png/Preview.png', data: frame(10) },
    ];
    offer('frames-hero', 'frames-hero.zip', storedZip(entries), 'application/zip');
    const res = await download('frames-hero');
    expect(res.statusCode).toBe(200);
    const { hero } = res.json();
    expect(hero.frames.walk).toHaveLength(6);
    expect(hero.frames.idle).toHaveLength(4);
    expect(hero.frames.jump).toHaveLength(5);
    expect(hero.frames.hurt).toHaveLength(4);
    for (const file of [
      ...hero.frames.walk,
      ...hero.frames.idle,
      ...hero.frames.jump,
      ...hero.frames.hurt,
    ]) {
      const png = PNG.sync.read(readFileSync(join(env.config.assetsDir, file)));
      // One canvas for every animation.
      expect([png.width, png.height]).toEqual([hero.width, hero.height]);
    }
    // The hero is usable by a game: slot values carry the four animations.
    const heroes = await ctx.app.inject({ method: 'GET', url: '/api/heroes?dimension=2d' });
    const listed = heroes.json().heroes.find((h: { id: string }) => h.id === 'online/frames-hero');
    expect(Object.keys(listed.frames).sort()).toEqual(['hurt', 'idle', 'jump', 'walk']);
    // Frames separate in a zip never needed the AI.
    expect(asked).toHaveLength(0);
  });

  it('keeps the single-picture path for a zip with no animation names', async () => {
    const entries = [
      { name: 'sprites/knight.png', data: frame(40) },
      { name: 'sprites/tile1.png', data: frame(20) },
    ];
    offer('plain-zip', 'plain-zip.zip', storedZip(entries), 'application/zip');
    const res = await download('plain-zip');
    expect(res.statusCode).toBe(200);
    expect(res.json().hero.frames.walk).toBeUndefined();
  });

  it('uses the frames of an animated GIF, and a WebP picture', async () => {
    const out = Buffer.alloc(16384);
    // 0 = background (opaque pink, no transparency), 1 = body, 2 = dark.
    const writer = new GifWriter(out, 48, 64, {
      palette: [0xff78c8, 0x285adc, 0x14141e, 0x000000],
    });
    for (let step = 0; step < 4; step++) {
      const px: number[] = [];
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 48; x++) {
          const inside = x >= 12 + step && x < 36 && y >= 24 && y < 60;
          px.push(inside ? (y < 32 ? 2 : 1) : 0);
        }
      }
      writer.addFrame(0, 0, 48, 64, px, { delay: 8 });
    }
    offer('gif-hero', 'gif-hero.gif', out.subarray(0, writer.end()), 'image/gif');
    const gif = await download('gif-hero');
    expect(gif.statusCode).toBe(200);
    expect(gif.json().hero.frames.walk).toHaveLength(4);

    const webp = Buffer.from(
      'UklGRkIAAABXRUJQVlA4TDYAAAAvF8AHEBcgEEhxJJMsFkwGmP8VjEAgCWzYUec/4FuDoraNpCEZkgE65+4/ov8TEHmAXap/SgM=',
      'base64',
    );
    offer('webp-hero', 'webp-hero.webp', webp, 'image/webp');
    const res = await download('webp-hero');
    expect(res.statusCode).toBe(200);
    expect(res.json().hero.frames.idle).toHaveLength(1);
  });

  it('proposes a JPEG sheet again, with its plain background removed', async () => {
    const sheet = makePng(4 * 40, 56, (x, y) => {
      const lx = (x % 40) - 10;
      const ly = y - 10;
      return lx >= 0 && lx < 20 && ly >= 0 && ly < 36
        ? ly < 8
          ? DARK
          : BLUE
        : [255, 120, 200, 255];
    });
    const raw = PNG.sync.read(sheet);
    const file = jpeg.encode({ data: raw.data, width: raw.width, height: raw.height }, 90).data;
    offer('jpeg-sheet', 'jpeg-sheet.jpg', file, 'image/jpeg');
    http.searches['jpeg'] =
      '<div class="views-row"><span class="art-preview-title"><a href="/content/jpeg-sheet">jpeg-sheet</a></span></div>';
    const search = await ctx.app.inject({
      method: 'GET',
      url: '/api/online-assets/search?q=jpeg&dimension=2d',
    });
    expect(search.json().results.map((r: { id: string }) => r.id)).toEqual(['jpeg-sheet']);
    const res = await download('jpeg-sheet');
    expect(res.statusCode).toBe(200);
    const walk = res.json().hero.frames.walk as string[];
    expect(walk).toHaveLength(4);
    const first = PNG.sync.read(readFileSync(join(env.config.assetsDir, walk[0]!)));
    // Cropped to the character (20 x 36 px), no pink around it.
    expect(first.width).toBeLessThanOrEqual(22);
    expect(first.height).toBeLessThanOrEqual(38);
    expect(first.data[(first.height - 1) * first.width * 4 + 3]).toBe(255);
  });

  /** A walk row (4 poses), a row of taller poses of the same character and a red enemy. */
  const sheetWithRows = () =>
    makePng(4 * 40, 3 * 64, (x, y) => {
      const row = Math.floor(y / 64);
      const col = Math.floor(x / 40);
      const lx = (x % 40) - 8;
      const ly = (y % 64) - 6;
      if (lx < 0 || lx >= 20) return CLEAR;
      if (row === 0) return ly >= 0 && ly < 30 ? (ly < 6 ? DARK : BLUE) : CLEAR;
      if (row === 1) {
        return col < 3 && ly >= 0 && ly < 34 + col * 3 ? (ly < 6 ? DARK : BLUE) : CLEAR;
      }
      return col < 2 && ly >= 0 && ly < 30 ? RED : CLEAR;
    });

  it('names the jump and hurt rows of a sheet through the AI, once, at download time', async () => {
    offer('sheet-hero', 'sheet-hero.png', sheetWithRows(), 'image/png');
    answer = '{"jump": 1, "hurt": 1}';
    const res = await download('sheet-hero');
    expect(res.statusCode).toBe(200);
    const { hero } = res.json();
    expect(hero.frames.walk).toHaveLength(4);
    // The same row cannot be both: only the jump is kept.
    expect(hero.frames.jump).toHaveLength(1);
    expect(hero.frames.hurt).toBeUndefined();
    expect(asked).toEqual([2]); // the contact sheet and the original sheet
    for (const file of [...hero.frames.walk, ...hero.frames.jump]) {
      expect(existsSync(join(env.config.assetsDir, file))).toBe(true);
    }
  });

  it('keeps a walk-only hero when the AI knows nothing, and does not ask while searching', async () => {
    offer('sheet-hero', 'sheet-hero.png', sheetWithRows(), 'image/png');
    http.searches['sheet'] =
      '<div class="views-row"><span class="art-preview-title"><a href="/content/sheet-hero">sheet-hero</a></span></div>';
    await ctx.app.inject({ method: 'GET', url: '/api/online-assets/search?q=sheet&dimension=2d' });
    expect(asked).toHaveLength(0);
    answer = '{"jump": null, "hurt": null}';
    const res = await download('sheet-hero');
    expect(res.statusCode).toBe(200);
    expect(res.json().hero.frames.walk).toHaveLength(4);
    expect(res.json().hero.frames.jump).toBeUndefined();
    expect(asked).toHaveLength(1);
  });
});

describe('HeroIndex concurrent writes', () => {
  it('keeps every entry when many addOnline calls run at once', async () => {
    const { HeroIndex } = await import('../src/assets/hero-index');
    const { mkdtempSync, readdirSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(join(tmpdir(), 'gb-heroidx-'));
    const index = new HeroIndex(dir);
    const make = (i: number) => ({
      id: `online/hero-${i}`,
      library: 'online',
      origin: 'online' as const,
      dimension: '2d' as const,
      views: ['side' as const],
      name: { fr: `Heros ${i}`, en: `Hero ${i}` },
      tags: ['hero'],
      image: `online/hero-${i}/a.png`,
      facing: 'side' as const,
      license: 'CC0' as const,
      source: 'https://opengameart.org/content/x',
    });
    await Promise.all(Array.from({ length: 20 }, (_, i) => index.addOnline(make(i))));
    const written = JSON.parse(readFileSync(join(dir, 'online-heroes.json'), 'utf8')) as {
      heroes: { id: string }[];
    };
    expect(new Set(written.heroes.map((h) => h.id)).size).toBe(20);
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
});
