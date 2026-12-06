import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  type HeroEntry,
  type OnlineAssetResult,
  type OnlineDownloadResponse,
  type OnlineSearchResponse,
} from '@game-builder/shared';
import { HttpError } from '../errors';
import { sniffImage } from '../util/image';
import { readJson, writeJson } from '../util/fs';
import type { HeroIndex } from './hero-index';

/**
 * Online CC0 search and download for heroes (GB-002). The only source is OpenGameArt: its
 * advanced search filters on the CC0 licence without any API key. Kenney.nl refuses non-browser
 * clients and Poly Pizza / Freesound need an API key, so they are not used (docs/CONTRACTS.md).
 *
 * Safety rules, in order:
 *  1. only https://opengameart.org is ever contacted (redirects are re-checked hop by hop);
 *  2. the search is filtered on CC0, and the licence is checked AGAIN on the asset page right
 *     before any download: every licence listed must be exactly "CC0";
 *  3. files are validated by their bytes (PNG/JPEG/GIF/WebP images, glTF binary) and size-capped;
 *  4. a daily download limit protects the host, and the offline case is a clean error.
 * The AI agent has no network tool: only this server code downloads.
 */

const HOST = 'opengameart.org';
const USER_AGENT = 'game-builder/0.1 (CC0 asset search for a children game studio)';
const ART_TYPE = { '2d': 9, '3d': 10 } as const; // OpenGameArt taxonomy ids
const CC0_LICENSE_TID = 4;
const TIMEOUT_MS = 12_000;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_SIDE = 2048;
const MAX_REDIRECTS = 4;
const SEARCH_CACHE_MS = 10 * 60 * 1000;

export interface OnlineHttp {
  getText(url: string): Promise<string>;
  getBuffer(url: string, maxBytes: number): Promise<Buffer>;
}

function assertAllowed(url: string): URL {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.hostname !== HOST) {
    throw new HttpError('invalid_request', `host not allowed: ${u.hostname}`);
  }
  return u;
}

const unavailable = (detail: string) =>
  new HttpError('online_unavailable', detail, { messageKey: 'errors:online_unavailable' });

/** Real network access: https + host allowlist, manual redirects, timeout, size cap. */
export class FetchOnlineHttp implements OnlineHttp {
  private async get(url: string, maxBytes: number): Promise<Buffer> {
    let current = assertAllowed(url).href;
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const res = await fetch(current, {
          redirect: 'manual',
          headers: { 'user-agent': USER_AGENT },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        const location = res.headers.get('location');
        if (res.status >= 300 && res.status < 400 && location) {
          await res.body?.cancel();
          current = assertAllowed(new URL(location, current).href).href;
          continue;
        }
        if (!res.ok) throw unavailable(`HTTP ${res.status} for ${current}`);
        const declared = Number(res.headers.get('content-length') ?? 0);
        if (declared > maxBytes) throw new HttpError('invalid_request', 'file too large');
        const chunks: Buffer[] = [];
        let total = 0;
        for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
          total += chunk.length;
          if (total > maxBytes) throw new HttpError('invalid_request', 'file too large');
          chunks.push(Buffer.from(chunk));
        }
        return Buffer.concat(chunks);
      }
      throw unavailable('too many redirects');
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw unavailable(err instanceof Error ? err.message : 'network error');
    }
  }

  async getText(url: string): Promise<string> {
    return (await this.get(url, MAX_PAGE_BYTES)).toString('utf8');
  }

  getBuffer(url: string, maxBytes: number): Promise<Buffer> {
    return this.get(url, maxBytes);
  }
}

// ---------------------------------------------------------------------------------------------
// HTML parsing (OpenGameArt has no API: the pages are scraped, defensively)
// ---------------------------------------------------------------------------------------------

const decodeHtml = (s: string) =>
  s
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

const stripTags = (s: string) => decodeHtml(s.replace(/<[^>]*>/g, '')).trim();

/** Results of an OpenGameArt advanced search page. */
export function parseSearchResults(html: string): OnlineAssetResult[] {
  const out: OnlineAssetResult[] = [];
  const rows = html.split(/<div class="views-row\b/).slice(1);
  for (const row of rows) {
    const link = /art-preview-title"><a href="\/content\/([a-z0-9-]+)">([\s\S]*?)<\/a>/.exec(row);
    if (!link) continue;
    const thumb = /<img src='(https:\/\/opengameart\.org\/sites\/default\/files\/[^']+)'/.exec(row);
    const result: OnlineAssetResult = {
      id: link[1]!,
      title: stripTags(link[2]!),
      page: `https://${HOST}/content/${link[1]}`,
      ...(thumb ? { thumbnail: decodeHtml(thumb[1]!) } : {}),
    };
    if (result.title) out.push(result);
  }
  return out;
}

export interface OnlineFile {
  url: string;
  name: string;
  type: string;
  length: number;
}

export interface ParsedAssetPage {
  title: string;
  author?: string;
  /** Every licence listed on the page ("CC0", "CC-BY 3.0"...). */
  licenses: string[];
  artType: string | undefined;
  files: OnlineFile[];
  preview?: string;
}

/** Facts of one OpenGameArt content page that matter for a download. */
export function parseAssetPage(html: string): ParsedAssetPage {
  const licenses = [...html.matchAll(/license-name'>([^<]*)</g)].map((m) => stripTags(m[1]!));
  const typeBlock = /field-name-field-art-type[\s\S]*?<a [^>]*>([^<]*)<\/a>/.exec(html);
  const title = /<title>([^|<]*)/.exec(html);
  const author = /property="foaf:name"[^>]*>([^<]*)</.exec(html);
  const filesBlock = /field-name-field-art-files([\s\S]*?)<ul class="links/.exec(html)?.[1] ?? '';
  const files: OnlineFile[] = [];
  for (const m of filesBlock.matchAll(
    /<a href="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"]+)" type="([^";]*)(?:; length=(\d+))?"/g,
  )) {
    const url = decodeHtml(m[1]!);
    files.push({
      url,
      name: decodeURIComponent(basename(new URL(url).pathname)),
      type: m[2]!,
      length: Number(m[3] ?? 0),
    });
  }
  const preview =
    /field-name-field-art-preview[\s\S]*?src="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"?]+)/.exec(
      html,
    )?.[1] ??
    /class="art-preview[\s\S]*?src="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"?]+)/.exec(
      html,
    )?.[1];
  return {
    title: stripTags(title?.[1] ?? ''),
    ...(author ? { author: stripTags(author[1]!) } : {}),
    licenses,
    artType: typeBlock ? stripTags(typeBlock[1]!) : undefined,
    files,
    ...(preview ? { preview: decodeHtml(preview) } : {}),
  };
}

/** True only when the page lists at least one licence and every one is exactly CC0. */
export function isStrictlyCc0(licenses: readonly string[]): boolean {
  return licenses.length > 0 && licenses.every((l) => l.trim() === 'CC0');
}

const IMAGE_EXT = new Set(['.png', '.gif', '.webp', '.jpg', '.jpeg']);

/** Among the files of a page, the ones we know how to use for this dimension. */
export function pickFiles(files: readonly OnlineFile[], dimension: '2d' | '3d') {
  const ext = (f: OnlineFile) => extname(f.name).toLowerCase();
  const usable = files.filter((f) => !/preview|screenshot|sample/i.test(f.name));
  const direct = usable.filter((f) =>
    dimension === '3d' ? ext(f) === '.glb' : IMAGE_EXT.has(ext(f)),
  );
  const zips = files.filter((f) => ext(f) === '.zip');
  return { direct, zips };
}

/** Best image of a list of candidates: a sprite-sized picture, preferring "idle"/"front" names. */
export function bestImageName(names: readonly { name: string; size: number }[]): string | null {
  const score = (n: string) => (/idle|stand|front|hero|player/i.test(n) ? 0 : 1);
  const sorted = [...names].sort(
    (a, b) => score(a.name) - score(b.name) || a.name.localeCompare(b.name),
  );
  return sorted[0]?.name ?? null;
}

// ---------------------------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------------------------

export interface OnlineAssetsOptions {
  assetsDir: string;
  stateDir: string;
  heroes: HeroIndex;
  /** Downloads allowed per day; 0 turns the online source off. */
  dailyLimit: number;
  /** Folder of the repository (to reuse the safe zip extractor of assets-tools). */
  rootDir: string;
  http?: OnlineHttp;
  now?: () => Date;
}

interface QuotaFile {
  day: string;
  count: number;
}

const slugOf = (id: string) => id.replace(/[^a-z0-9-]/g, '');

export class OnlineAssets {
  private readonly http: OnlineHttp;
  private readonly now: () => Date;
  private readonly searches = new Map<string, { at: number; results: OnlineAssetResult[] }>();

  constructor(private readonly options: OnlineAssetsOptions) {
    this.http = options.http ?? new FetchOnlineHttp();
    this.now = options.now ?? (() => new Date());
  }

  private get quotaFile() {
    return join(this.options.stateDir, 'online-downloads.json');
  }

  private today(): string {
    return this.now().toISOString().slice(0, 10);
  }

  async quota(): Promise<{ limit: number; remaining: number }> {
    const limit = this.options.dailyLimit;
    let used = 0;
    try {
      const file = await readJson<QuotaFile>(this.quotaFile);
      if (file.day === this.today()) used = file.count;
    } catch {
      // no file yet
    }
    return { limit, remaining: Math.max(0, limit - used) };
  }

  private async countDownload(): Promise<void> {
    let count = 0;
    try {
      const file = await readJson<QuotaFile>(this.quotaFile);
      if (file.day === this.today()) count = file.count;
    } catch {
      // first download of the day
    }
    await writeJson(this.quotaFile, { day: this.today(), count: count + 1 });
  }

  private ensureEnabled(): void {
    if (this.options.dailyLimit <= 0) throw unavailable('online source disabled');
  }

  async search(q: string, dimension: '2d' | '3d'): Promise<OnlineSearchResponse> {
    this.ensureEnabled();
    const key = `${dimension}:${q.toLowerCase()}`;
    const cached = this.searches.get(key);
    let results: OnlineAssetResult[];
    if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) {
      results = cached.results;
    } else {
      const url =
        `https://${HOST}/art-search-advanced?keys=${encodeURIComponent(q)}` +
        `&field_art_type_tid%5B%5D=${ART_TYPE[dimension]}` +
        `&field_art_licenses_tid%5B%5D=${CC0_LICENSE_TID}&sort_by=count&sort_order=DESC`;
      results = parseSearchResults(await this.http.getText(url)).slice(0, 12);
      this.searches.set(key, { at: Date.now(), results });
    }
    return { source: 'opengameart', results, quota: await this.quota() };
  }

  async download(id: string, dimension: '2d' | '3d'): Promise<OnlineDownloadResponse> {
    this.ensureEnabled();
    const slug = slugOf(id);
    if (!slug || slug !== id) throw new HttpError('invalid_request', 'bad asset id');
    const quota = await this.quota();
    if (quota.remaining <= 0) {
      throw new HttpError('download_limit', 'daily download limit reached', {
        messageKey: 'errors:download_limit',
      });
    }

    const page = parseAssetPage(await this.http.getText(`https://${HOST}/content/${slug}`));
    if (!isStrictlyCc0(page.licenses)) {
      throw new HttpError('invalid_request', `licence is not CC0: ${page.licenses.join(', ')}`, {
        messageKey: 'errors:online_not_cc0',
      });
    }
    const expectedType = dimension === '3d' ? '3D Art' : '2D Art';
    if (page.artType !== expectedType) {
      throw new HttpError('invalid_request', `art type ${page.artType} is not ${expectedType}`, {
        messageKey: 'errors:online_unsupported',
      });
    }

    const dir = join(this.options.assetsDir, 'online', slug);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    try {
      const hero = await this.fetchHero(slug, dimension, page, dir);
      await this.options.heroes.addOnline(hero);
      await this.countDownload();
      return { hero, quota: await this.quota() };
    } catch (err) {
      await rm(dir, { recursive: true, force: true });
      throw err;
    }
  }

  private async fetchHero(
    slug: string,
    dimension: '2d' | '3d',
    page: ParsedAssetPage,
    dir: string,
  ): Promise<HeroEntry> {
    const unsupported = () =>
      new HttpError('invalid_request', 'no usable file on this page', {
        messageKey: 'errors:online_unsupported',
      });
    const { direct, zips } = pickFiles(page.files, dimension);
    const saved = (name: string) => join('online', slug, name);
    const fileName = (kind: 'main' | 'preview', ext: string) =>
      `${kind === 'main' ? 'hero' : 'preview'}${ext}`;

    let mainExt: string;
    if (direct.length > 0) {
      const file = direct[0]!;
      const data = await this.http.getBuffer(file.url, MAX_FILE_BYTES);
      mainExt = this.validate(file.name, data, dimension);
      await writeFile(join(dir, fileName('main', mainExt)), data);
    } else if (zips.length > 0 && zips[0]!.length <= MAX_FILE_BYTES) {
      mainExt = await this.fromZip(zips[0]!, dimension, dir);
    } else {
      throw unsupported();
    }

    let image = saved(fileName('main', mainExt));
    let size: { width?: number; height?: number } = {};
    if (dimension === '2d') {
      const info = sniffImage(await readFile(join(dir, fileName('main', mainExt))));
      size = { width: info?.width, height: info?.height };
    } else {
      // A 3D hero needs a picture for its card: the page preview.
      if (!page.preview) throw unsupported();
      const data = await this.http.getBuffer(page.preview, 4 * 1024 * 1024);
      const info = sniffImage(data);
      if (!info) throw unsupported();
      const previewName = fileName('preview', `.${info.ext}`);
      await writeFile(join(dir, previewName), data);
      image = saved(previewName);
    }

    const title = page.title || slug;
    const main = saved(fileName('main', mainExt));
    return {
      id: `online/${slug}`,
      library: 'online',
      origin: 'online',
      dimension,
      views: dimension === '3d' ? ['3d'] : ['side', 'topdown'],
      name: { fr: title, en: title },
      tags: [dimension, 'online', ...slug.split('-').filter((w) => w.length >= 3)].slice(0, 12),
      image,
      ...(dimension === '3d' ? { model: main } : { frames: { idle: [main] } }),
      facing: 'front',
      ...(size.width && size.height ? { width: size.width, height: size.height } : {}),
      license: 'CC0',
      source: `https://${HOST}/content/${slug}`,
      ...(page.author ? { author: page.author } : {}),
    };
  }

  /** Check the bytes of a downloaded file; returns its extension. */
  private validate(name: string, data: Buffer, dimension: '2d' | '3d'): string {
    if (dimension === '3d') {
      if (data.length < 12 || data.toString('ascii', 0, 4) !== 'glTF') {
        throw new HttpError('invalid_request', 'not a glTF binary', {
          messageKey: 'errors:online_unsupported',
        });
      }
      return '.glb';
    }
    const info = sniffImage(data);
    if (
      !info ||
      !info.width ||
      !info.height ||
      info.width > MAX_IMAGE_SIDE ||
      info.height > MAX_IMAGE_SIDE
    ) {
      throw new HttpError('invalid_request', `not a usable image: ${name}`, {
        messageKey: 'errors:online_unsupported',
      });
    }
    return `.${info.ext}`;
  }

  /** Download a zip, extract it with the audited extractor of assets-tools and keep one file. */
  private async fromZip(file: OnlineFile, dimension: '2d' | '3d', dir: string): Promise<string> {
    const tmp = join(this.options.stateDir, `online-${randomBytes(6).toString('hex')}`);
    await mkdir(tmp, { recursive: true });
    try {
      const zipPath = join(tmp, 'pack.zip');
      await writeFile(zipPath, await this.http.getBuffer(file.url, MAX_FILE_BYTES));
      const zipModule = join(this.options.rootDir, 'assets-tools', 'src', 'lib', 'zip.mjs');
      if (!existsSync(zipModule)) throw unavailable('zip support is not installed');
      const { extractZip } = (await import(pathToFileURL(zipModule).href)) as {
        extractZip: (zip: string, dest: string) => Promise<unknown>;
      };
      const out = join(tmp, 'x');
      await extractZip(zipPath, out);
      const found = await walk(out);
      const wanted = found.filter((f) =>
        dimension === '3d'
          ? extname(f).toLowerCase() === '.glb'
          : IMAGE_EXT.has(extname(f).toLowerCase()),
      );
      const candidates: { name: string; size: number }[] = [];
      for (const f of wanted) {
        const info = await stat(join(out, f));
        if (info.size > 0 && info.size <= MAX_FILE_BYTES)
          candidates.push({ name: f, size: info.size });
      }
      const usable: { name: string; size: number }[] = [];
      for (const c of candidates) {
        try {
          this.validate(c.name, await readFile(join(out, c.name)), dimension);
          if (dimension === '2d') {
            const info = sniffImage(await readFile(join(out, c.name)));
            if (!info?.width || !info.height || Math.min(info.width, info.height) < 24) continue;
          }
          usable.push(c);
        } catch {
          // not a valid file: skip it
        }
      }
      const best = bestImageName(usable);
      if (!best) {
        throw new HttpError('invalid_request', 'no usable file in the archive', {
          messageKey: 'errors:online_unsupported',
        });
      }
      const data = await readFile(join(out, best));
      const ext = this.validate(best, data, dimension);
      await copyFile(join(out, best), join(dir, `hero${ext}`));
      return ext;
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
}

async function walk(root: string, rel = ''): Promise<string[]> {
  const out: string[] = [];
  for (const d of await readdir(join(root, rel), { withFileTypes: true })) {
    const next = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...(await walk(root, next)));
    else if (d.isFile()) out.push(next);
  }
  return out;
}
