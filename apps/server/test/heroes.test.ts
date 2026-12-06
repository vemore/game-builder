import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import { HeroSearchResponseSchema, heroFitsProject, suggestHeroWords } from '@game-builder/shared';
import type { AgentRunner } from '../src/agent/types';
import { buildApp, type AppContext } from '../src/app';
import { HttpError } from '../src/errors';
import {
  bestImageName,
  isStrictlyCc0,
  parseAssetPage,
  parseSearchResults,
  pickFiles,
  type OnlineHttp,
} from '../src/assets/online-source';
import { PNG_1X1, makeTempRoot, writeHeroes, writeManifest } from './helpers';

const runner: AgentRunner = {
  async run() {
    return { outcome: 'success', sessionId: 's', finalText: 'ok' };
  },
};

const SEARCH_HTML = `<div class="views-row views-row-1 art-previews-inline">
<span class="art-preview-title"><a href="/content/a-cat">A Cat</a></span>
<a href="/content/a-cat"><img src='https://opengameart.org/sites/default/files/styles/thumbnail/public/cat.png'  alt='Preview'></a></div>
<div class="views-row views-row-2"><span class="art-preview-title"><a href="/content/cat-dog">Cat &amp; Dog</a></span></div>`;

const pageHtml = (opts: { license?: string; type?: string; file?: string; zip?: boolean }) => `
<html><head><title>A Cat | OpenGameArt.org</title></head><body>
<div class="field field-name-field-art-type"><div class="field-items"><div class="field-item even"><a href="/x">${opts.type ?? '2D Art'}</a></div></div></div>
<div class='license-icon'><div class='license-name'>${opts.license ?? 'CC0'}</div></div>
<a href="/users/dan" property="foaf:name" datatype="">dannorder</a>
<div class="field field-name-field-art-files"><div class="field-items"><span class="file"><a href="https://opengameart.org/sites/default/files/${opts.file ?? 'cat_idle.png'}" type="image/png; length=70" target="_blank">x</a></span></div></div><ul class="links inline"></ul>
</body></html>`;

class FakeHttp implements OnlineHttp {
  urls: string[] = [];
  fail = false;
  constructor(readonly pages: Record<string, string>) {}
  async getText(url: string): Promise<string> {
    this.urls.push(url);
    if (this.fail) throw new HttpError('online_unavailable', 'offline');
    if (url.includes('art-search-advanced')) return SEARCH_HTML;
    const page = this.pages[url];
    if (!page) throw new HttpError('online_unavailable', 'no page');
    return page;
  }
  async getBuffer(url: string): Promise<Buffer> {
    this.urls.push(url);
    if (this.fail) throw new HttpError('online_unavailable', 'offline');
    return PNG_1X1;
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
    expect(
      bestImageName([
        { name: 'b/walk.png', size: 1 },
        { name: 'a/idle.png', size: 1 },
      ]),
    ).toBe('a/idle.png');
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
      ['dimension', '2d'],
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
    // A 3D hero does not fit a 2D sprite slot.
    const bad = await ctx.app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/slots/hero`,
      payload: { heroId: 'kenney-test/cat3d' },
    });
    expect(bad.statusCode).toBe(400);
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
