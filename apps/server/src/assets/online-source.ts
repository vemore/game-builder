import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  expandSearchTerm,
  type HeroEntry,
  type OnlineAssetResult,
  type OnlineDownloadResponse,
  type OnlineSearchResponse,
} from '@game-builder/shared';
import { HttpError } from '../errors';
import { decodeImage, ImageDecodeError, type RgbaImage } from './image-decode';
import { findHeroFrames, type HeroFrameFiles } from './hero-frames';
import type { PoseLabeller } from './sheet-poses';
import { cutSprites } from './sprite-cut';
import {
  applyPoses,
  cutHeroPictures,
  SpriteUnsupportedError,
  type SpriteResult,
} from './sprite-sheet';
import { sniffImage } from '../util/image';
import { readJson, writeJson } from '../util/fs';
import { KeyedMutex } from '../util/keyed-mutex';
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
 *     the four picture formats are decoded (see image-decode.ts);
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
/** Search results whose pages are inspected (the ones without a usable file are dropped). */
const SEARCH_CANDIDATES = 16;
const SEARCH_RESULTS = 12;
const INSPECT_CONCURRENCY = 6;
/** Candidates inspected for each single word of such a search. */
const WORD_CANDIDATES = 8;
/** Files tried (best first) on a page or in an archive before giving up. */
const MAX_FILE_TRIES = 3;
/** Archives bigger than this are not opened while searching (so they are not offered). */
const MAX_SEARCH_ARCHIVE_BYTES = 12 * 1024 * 1024;
/** Pictures that only promote or illustrate a pack: never the hero. */
const PROMO_NAME = /preview|screenshot|sample|example|promo|banner|thumbnail/i;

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
  /** Tags of the page, lowercase ("sprite", "fox", "gui"...). */
  tags: string[];
  files: OnlineFile[];
  preview?: string;
}

/** Facts of one OpenGameArt content page that matter for a download. */
export function parseAssetPage(html: string): ParsedAssetPage {
  const licenses = [...html.matchAll(/license-name'>([^<]*)</g)].map((m) => stripTags(m[1]!));
  const typeBlock = /field-name-field-art-type[\s\S]*?<a [^>]*>([^<]*)<\/a>/.exec(html);
  const title = /<title>([^|<]*)/.exec(html);
  const tagsBlock =
    /field-name-field-art-tags([\s\S]*?)field-name-field-art-licenses/.exec(html)?.[1] ?? '';
  const tags = [...tagsBlock.matchAll(/<a [^>]*>([^<]*)<\/a>/g)]
    .map((m) => stripTags(m[1]!).toLowerCase())
    .filter(Boolean);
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
    tags,
    files,
    ...(preview ? { preview: decodeHtml(preview) } : {}),
  };
}

/** True only when the page lists at least one licence and every one is exactly CC0. */
export function isStrictlyCc0(licenses: readonly string[]): boolean {
  return licenses.length > 0 && licenses.every((l) => l.trim() === 'CC0');
}

/**
 * Extensions of the files a hero can be made of, best first: a 3D hero is a glTF binary, a 2D one
 * a picture. PNG sheets come before animated GIFs, WebP and JPEG (which have no transparency).
 */
const IMAGE_EXTENSIONS_2D = ['.png', '.gif', '.webp', '.jpg', '.jpeg'] as const;
const wantedExts = (dimension: '2d' | '3d'): readonly string[] =>
  dimension === '3d' ? ['.glb'] : IMAGE_EXTENSIONS_2D;

/**
 * Among the files of a page, the ones we know how to use for this dimension. The single source
 * of truth of the file selection: the search (which pages to offer) and the download (what to
 * fetch) both use it, so that anything listed can be downloaded.
 */
export function pickFiles(files: readonly OnlineFile[], dimension: '2d' | '3d') {
  const ext = (f: OnlineFile) => extname(f.name).toLowerCase();
  const exts = wantedExts(dimension);
  const usable = files.filter((f) => !PROMO_NAME.test(f.name));
  const direct = usable
    .filter((f) => exts.includes(ext(f)))
    // Best format first, the order of the page otherwise.
    .sort((a, b) => exts.indexOf(ext(a)) - exts.indexOf(ext(b)));
  // 3D archives only when their name says glTF: most hold FBX or Blender files, which the 3D
  // template cannot load.
  const zips = files.filter(
    (f) =>
      ext(f) === '.zip' &&
      f.length <= MAX_FILE_BYTES &&
      (dimension === '2d' || /gltf|glb/i.test(f.name)),
  );
  return { direct: direct.slice(0, MAX_FILE_TRIES), zips: zips.slice(0, 1) };
}

/**
 * True when a page offers something the server can try to turn into a hero: a PNG, GIF, WebP or
 * JPEG picture (2D) or glTF binary with a preview picture (3D), or an archive.
 */
export function hasUsableFile(page: ParsedAssetPage, dimension: '2d' | '3d'): boolean {
  const { direct, zips } = pickFiles(page.files, dimension);
  if (dimension === '3d' && !page.preview) return false;
  return direct.length > 0 || zips.length > 0;
}

/** A page worth considering: strictly CC0, the right art type and a file we can try. */
export function isUsablePage(page: ParsedAssetPage, dimension: '2d' | '3d'): boolean {
  return (
    isStrictlyCc0(page.licenses) &&
    page.artType === (dimension === '3d' ? '3D Art' : '2D Art') &&
    hasUsableFile(page, dimension)
  );
}

/**
 * Kinds of art that are not characters, with the words that reveal them in a title or a tag.
 * A page is "mixed" when it matches two kinds or more (a pack of icons, items and tiles).
 */
const NOT_CHARACTER_KINDS: Record<string, RegExp> = {
  font: /\b(?:fonts?|typeface|alphabet|letters?)\b/,
  ui: /\b(?:gui|ui|hud|interface|menus?|buttons?|panels?)\b/,
  icon: /\bicons?\b/,
  item: /\bitems?\b/,
  effect: /\b(?:effects?|particles?|vfx|explosions?)\b/,
  tile: /\b(?:tiles?|tilesets?|tilemaps?)\b/,
  background: /\bbackgrounds?\b/,
  texture: /\btextures?\b/,
  terrain: /\b(?:terrains?|landscapes?)\b/,
  plant: /\b(?:foliage|plants?|trees?|flowers?|bush(?:es)?)\b/,
};

/** Tags that say the page holds characters. */
const CHARACTER_TAG =
  /\b(?:characters?|creatures?|animals?|heroe?s?|enem(?:y|ies)|players?|monsters?|npcs?|mobs?|bosses|boss)\b/;

/**
 * Whether an OpenGameArt page is plausibly a character (a hero), judged on its title and tags:
 *  - it names no non-character kind (font, ui, icon, item, effect, tile, background, texture,
 *    terrain, plant): kept;
 *  - it names two kinds or more (a mixed pack of icons, items, tiles...): refused;
 *  - it names exactly one: kept only when a tag says character/creature/animal/hero/enemy/...,
 *    or when the title holds a searched word and the kind appears only in the tags. A title
 *    such as "Dragon Regalia GUI" is therefore not saved by the word "dragon".
 * `words` are the (English and typed) search words; the download passes none.
 */
export function looksLikeCharacter(
  page: Pick<ParsedAssetPage, 'title' | 'tags'>,
  words: readonly string[] = [],
): boolean {
  const title = page.title.toLowerCase();
  const tags = page.tags.join(' ');
  const kinds = Object.entries(NOT_CHARACTER_KINDS).filter(
    ([, re]) => re.test(title) || re.test(tags),
  );
  if (kinds.length === 0) return true;
  if (kinds.length >= 2) return false;
  if (CHARACTER_TAG.test(tags)) return true;
  const inTitle = NOT_CHARACTER_KINDS[kinds[0]![0]]!.test(title);
  return !inTitle && words.some((w) => w.length >= 3 && title.includes(w.toLowerCase()));
}

/** English words for a search typed in French (words without a translation are kept). */
export function toEnglishQuery(q: string): string {
  return q
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((word) => {
      const alternatives = expandSearchTerm(word);
      return alternatives[1] ?? word.toLowerCase();
    })
    .join(' ');
}

const NOISE_SOURCE = String.raw`\b(?:free|sprites?|spritesheets?|sprite\s+sheets?|sheets?|packs?|cc0|public\s+domain|assets?|version\s*\d+(?:\.\d+)*|v\d+(?:\.\d+)*)\b`;
const TITLE_NOISE = new RegExp(NOISE_SOURCE, 'gi');
const HAS_NOISE = new RegExp(NOISE_SOURCE, 'i');

/**
 * Readable hero name from the title of an OpenGameArt page: "Cat & Dog - Free Sprites" becomes
 * "Cat & Dog", "Gum Bot sprites" becomes "Gum Bot". The page title stays the credit's source.
 */
export function cleanOnlineTitle(title: string): string {
  const segments = title
    .replace(/[([{][^)\]}]*[)\]}]/g, (m) => (HAS_NOISE.test(m) ? ' ' : m))
    .split(/\s+[-\u2013\u2014|:]\s+/);
  const cleaned = segments
    .map((seg) => seg.replace(TITLE_NOISE, ' ').replace(/\s+/g, ' ').trim())
    .filter((seg) => /[\p{L}\p{N}]/u.test(seg));
  const name = (cleaned[0] ?? '').replace(/^[\s\-_.,:;|]+|[\s\-_.,:;|]+$/g, '').trim();
  return name || title.trim();
}

/** Candidate pictures, best first: "idle"/"front" names before the others, then by name. */
export function rankImageNames(names: readonly { name: string; size: number }[]): string[] {
  const score = (n: string) => (/idle|stand|front|hero|player/i.test(n) ? 0 : 1);
  return [...names]
    .sort((a, b) => score(a.name) - score(b.name) || a.name.localeCompare(b.name))
    .map((n) => n.name);
}

/** Best image of a list of candidates. */
export function bestImageName(names: readonly { name: string; size: number }[]): string | null {
  return rankImageNames(names)[0] ?? null;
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
  /** Names the jump and hurt rows of a downloaded sheet (the AI); absent = walk only. */
  poseLabeller?: PoseLabeller;
}

interface QuotaFile {
  day: string;
  count: number;
}

/** Whether the search could not look at everything (a page or a file failed to load). */
interface SearchOutcome {
  incomplete: boolean;
}

interface KeptResult {
  result: OnlineAssetResult;
  page: ParsedAssetPage;
}

const isNetworkError = (err: unknown) =>
  err instanceof HttpError && err.code === 'online_unavailable';

const SEARCH_STOP_WORDS = /^(?:the|and|for|with|free|sprites?|sheets?|packs?|cc0|art|assets?)$/i;

/** The words of a typed query worth searching alone: at least three letters, no filler. */
export function queryWords(q: string): string[] {
  return [
    ...new Set(
      q
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 3 && !SEARCH_STOP_WORDS.test(w)),
    ),
  ];
}

/** How many of the words a page holds in its title, tags or address (any translation). */
function wordsHeld(k: KeptResult, words: readonly string[]): number {
  const text = `${k.page.title} ${k.page.tags.join(' ')} ${k.result.id}`
    .toLowerCase()
    .replace(/-/g, ' ');
  return words.filter((w) => expandSearchTerm(w).some((a) => text.includes(a.toLowerCase())))
    .length;
}

/** Pages that hold more of the words first; as many words keeps the order of the search. */
function rankByWords(kept: KeptResult[], words: readonly string[]): KeptResult[] {
  return kept
    .map((k, index) => ({ k, index, held: wordsHeld(k, words) }))
    .sort((a, b) => b.held - a.held || a.index - b.index)
    .map((x) => x.k);
}

const slugOf = (id: string) => id.replace(/[^a-z0-9-]/g, '');

export class OnlineAssets {
  private readonly http: OnlineHttp;
  private readonly now: () => Date;
  private readonly searches = new Map<string, { at: number; results: OnlineAssetResult[] }>();
  private readonly pages = new Map<string, { at: number; page: ParsedAssetPage | null }>();
  /** Outcome of the 2D file selection + cutting per page (null: nothing usable), 10 minutes. */
  private readonly pieces = new Map<string, { at: number; piece: Promise<HeroPiece | null> }>();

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
    await this.quotaMutex.run('quota', () => this.countDownloadLocked());
  }

  private readonly quotaMutex = new KeyedMutex();

  private async countDownloadLocked(): Promise<void> {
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
    // OpenGameArt is English: a French word is translated first, the typed word is the fallback.
    const translated = toEnglishQuery(q);
    const queries = translated && translated !== q.trim().toLowerCase() ? [translated, q] : [q];
    let results: OnlineAssetResult[] = [];
    for (const query of queries) {
      results = await this.searchUsable(query, dimension);
      if (results.length > 0) break;
    }
    return { source: 'opengameart', results, quota: await this.quota() };
  }

  /** Searches being run, so that the same search typed twice at once is made once. */
  private readonly running = new Map<string, Promise<OnlineAssetResult[]>>();

  /**
   * Search results of one query, keeping only the pages that offer a usable file, the pages that
   * hold the most words of the query first. OpenGameArt answers a multi-word query with the pages
   * that mention the words anywhere, and its own order does not favour a page whose title has
   * them all ("ninja girl"): when the whole query gives few usable pages, each word is searched
   * too and the pages are merged (GB-046).
   */
  private searchUsable(q: string, dimension: '2d' | '3d'): Promise<OnlineAssetResult[]> {
    const key = `${dimension}:${q.toLowerCase()}`;
    const cached = this.searches.get(key);
    if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) return Promise.resolve(cached.results);
    let running = this.running.get(key);
    if (!running) {
      running = this.runSearch(q, dimension, key).finally(() => this.running.delete(key));
      this.running.set(key, running);
    }
    return running;
  }

  private async runSearch(q: string, dimension: '2d' | '3d', key: string) {
    const words = [...q.toLowerCase().split(/[\s,]+/), ...toEnglishQuery(q).split(' ')];
    const outcome: SearchOutcome = { incomplete: false };
    const seen = new Set<string>();
    const fresh = (list: OnlineAssetResult[]) =>
      list.filter((c) => !seen.has(c.id) && seen.add(c.id));
    let kept = await this.keepUsable(
      fresh((await this.candidates(q, dimension)).slice(0, SEARCH_CANDIDATES)),
      dimension,
      words,
      outcome,
    );
    const single = queryWords(q);
    // No page holds every word of the query: search each word alone and merge. The pages found
    // that way must hold at least one of the words in their title, tags or address.
    if (single.length >= 2 && !kept.some((k) => wordsHeld(k, single) === single.length)) {
      for (const word of single) {
        const more = fresh((await this.candidates(word, dimension)).slice(0, WORD_CANDIDATES));
        kept = kept.concat(
          (await this.keepUsable(more, dimension, words, outcome)).filter(
            (k) => wordsHeld(k, single) > 0,
          ),
        );
      }
    }
    // One word: the order of OpenGameArt (which also reads the descriptions) is kept.
    const results = (single.length >= 2 ? rankByWords(kept, single) : kept)
      .map((k) => k.result)
      .slice(0, SEARCH_RESULTS);
    // A page that could not be read because of the network must not vanish for ten minutes.
    if (!outcome.incomplete) this.searches.set(key, { at: Date.now(), results });
    return results;
  }

  /** The pages OpenGameArt lists for one query (CC0, right art type), in its order. */
  private async candidates(q: string, dimension: '2d' | '3d'): Promise<OnlineAssetResult[]> {
    const url =
      `https://${HOST}/art-search-advanced?keys=${encodeURIComponent(q)}` +
      `&field_art_type_tid%5B%5D=${ART_TYPE[dimension]}` +
      `&field_art_licenses_tid%5B%5D=${CC0_LICENSE_TID}&sort_by=count&sort_order=DESC`;
    return parseSearchResults(await this.http.getText(url));
  }

  /** The candidates whose page offers a usable file, with their page, in the same order. */
  private async keepUsable(
    candidates: OnlineAssetResult[],
    dimension: '2d' | '3d',
    words: string[],
    outcome: SearchOutcome,
  ): Promise<KeptResult[]> {
    const usable: (KeptResult | null)[] = new Array(candidates.length).fill(null);
    let next = 0;
    const worker = async () => {
      while (next < candidates.length) {
        const index = next++;
        const candidate = candidates[index]!;
        const page = await this.inspectPage(candidate.id, outcome);
        if (
          page &&
          isUsablePage(page, dimension) &&
          (dimension === '3d' || looksLikeCharacter(page, words)) &&
          (await this.isBuildable(candidate.id, page, dimension, outcome))
        ) {
          usable[index] = { result: candidate, page };
        }
      }
    };
    await Promise.all(Array.from({ length: INSPECT_CONCURRENCY }, worker));
    return usable.filter((r): r is KeptResult => r !== null);
  }

  /** The parsed asset page (cached): null when it cannot be read. */
  private async inspectPage(id: string, outcome?: SearchOutcome): Promise<ParsedAssetPage | null> {
    const slug = slugOf(id);
    const cached = this.pages.get(slug);
    if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) return cached.page;
    let page: ParsedAssetPage | null = null;
    try {
      page = parseAssetPage(await this.http.getText(`https://${HOST}/content/${slug}`));
    } catch (err) {
      // A network failure is not an answer: the page is tried again next time.
      if (isNetworkError(err)) {
        if (outcome) outcome.incomplete = true;
        return null;
      }
      // unreadable page: not offered
    }
    this.pages.set(slug, { at: Date.now(), page });
    return page;
  }

  /**
   * Whether the download of this page would succeed. 2D pages are really processed (the same
   * selection and cutting as the download, whose result is kept for it): a page whose archive
   * only holds GIFs, or whose picture is a banner, is never offered. 3D pages are only checked
   * on their file selection (glTF files are too big to fetch while searching).
   */
  private async isBuildable(
    id: string,
    page: ParsedAssetPage,
    dimension: '2d' | '3d',
    outcome?: SearchOutcome,
  ) {
    if (dimension === '3d') return true;
    const { direct, zips } = pickFiles(page.files, dimension);
    if (direct.length === 0 && zips.every((z) => z.length > MAX_SEARCH_ARCHIVE_BYTES)) return false;
    try {
      return (await this.build2d(slugOf(id), page, MAX_SEARCH_ARCHIVE_BYTES)) !== null;
    } catch (err) {
      if (outcome && isNetworkError(err)) outcome.incomplete = true;
      return false;
    }
  }

  /** The 2D hero files of a page, cached: null when nothing usable. */
  private build2d(slug: string, page: ParsedAssetPage, maxArchive = MAX_FILE_BYTES) {
    const cached = this.pieces.get(slug);
    if (cached && Date.now() - cached.at < SEARCH_CACHE_MS) return cached.piece;
    const piece = this.pickPiece('2d', page, maxArchive);
    // A network error must not be cached as "unusable".
    piece.catch(() => this.pieces.delete(slug));
    this.pieces.set(slug, { at: Date.now(), piece });
    return piece;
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

    if (dimension === '2d' && !looksLikeCharacter(page)) {
      throw unsupportedFile('the page is not a character (font, interface, tiles...)');
    }
    const built =
      dimension === '2d'
        ? await this.build2d(slug, page)
        : await this.pickPiece(dimension, page, MAX_FILE_BYTES);
    if (!built) throw unsupportedFile('no usable file on this page');
    const piece = await this.withNamedPoses(built);
    const dir = join(this.options.assetsDir, 'online', slug);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    try {
      await Promise.all(piece.files.map((f) => writeFile(join(dir, f.name), f.data)));
      const hero = this.heroOf(slug, dimension, page, piece);
      await this.options.heroes.addOnline(hero);
      await this.countDownload();
      return { hero, quota: await this.quota() };
    } catch (err) {
      await rm(dir, { recursive: true, force: true });
      throw err;
    }
  }

  /**
   * The AI names the walk, jump and hurt rows of a sheet, or the walking part of its only line (one
   * call, only here at download time). Without answer the hero keeps just its walk.
   */
  private async withNamedPoses(piece: HeroPiece): Promise<HeroPiece> {
    const runs = piece.cut?.extraRuns;
    const label = this.options.poseLabeller;
    if (!piece.cut || !runs || !label) return piece;
    try {
      const answer = await label(runs);
      if (!answer) return piece;
      if (!answer.walk && !answer.jump && !answer.hurt && !answer.walkRange) return piece;
      return pieceOfCut(applyPoses(piece.cut, answer));
    } catch {
      return piece;
    }
  }

  /** Tries the candidate files of a page, best first. Null when none can be used. */
  private async pickPiece(
    dimension: '2d' | '3d',
    page: ParsedAssetPage,
    maxArchive: number,
  ): Promise<HeroPiece | null> {
    const { direct, zips } = pickFiles(page.files, dimension);
    const use = (name: string, data: Buffer) => this.useFile(name, data, page, dimension);
    for (const file of direct) {
      const piece = await use(file.name, await this.http.getBuffer(file.url, MAX_FILE_BYTES));
      if (piece) return piece;
    }
    const zip = zips[0];
    return zip && zip.length <= maxArchive ? this.fromZip(zip, dimension, use) : null;
  }

  private heroOf(
    slug: string,
    dimension: '2d' | '3d',
    page: ParsedAssetPage,
    piece: HeroPiece,
  ): HeroEntry {
    const saved = (file: string) => join('online', slug, file);
    const title = page.title || slug;
    const name = cleanOnlineTitle(title);
    const nameWords = foldWords(name);
    const tags = [
      dimension,
      'online',
      ...new Set([...nameWords, ...slug.split('-').filter((w) => w.length >= 3)]),
    ]
      .filter((t) => !NOISE_WORD.test(t))
      .slice(0, 12);
    const frames = piece.frames && {
      idle: piece.frames.idle.map(saved),
      ...(piece.frames.walk ? { walk: piece.frames.walk.map(saved) } : {}),
      ...(piece.frames.jump ? { jump: piece.frames.jump.map(saved) } : {}),
      ...(piece.frames.hurt ? { hurt: piece.frames.hurt.map(saved) } : {}),
    };
    return {
      id: `online/${slug}`,
      library: 'online',
      origin: 'online',
      dimension,
      views: dimension === '3d' ? ['3d'] : ['side', 'topdown'],
      name: { fr: name, en: name },
      tags,
      image: saved(piece.image),
      ...(dimension === '3d' ? { model: saved(piece.main) } : { frames }),
      facing: 'front',
      ...(piece.pixelArt ? { pixelArt: true } : {}),
      ...(piece.width && piece.height ? { width: piece.width, height: piece.height } : {}),
      license: 'CC0',
      // The page title stays visible in the credits through the source link.
      source: `https://${HOST}/content/${slug}`,
      ...(page.author ? { author: page.author } : {}),
    };
  }

  /**
   * Turns one downloaded file into the files of a hero (kept in memory, relative names). Null
   * when this file cannot be used (not the right format, a picture that cannot be cut): another
   * one is tried.
   */
  private async useFile(
    name: string,
    data: Buffer,
    page: ParsedAssetPage,
    dimension: '2d' | '3d',
  ): Promise<HeroPiece | null> {
    try {
      this.validate(name, data, dimension);
      if (dimension === '3d') {
        // A 3D hero needs a picture for its card: the page preview.
        if (!page.preview) return null;
        const preview = await this.http.getBuffer(page.preview, 4 * 1024 * 1024);
        const info = sniffImage(preview);
        if (!info) return null;
        return {
          files: [
            { name: 'hero.glb', data },
            { name: `preview.${info.ext}`, data: preview },
          ],
          main: 'hero.glb',
          image: `preview.${info.ext}`,
        };
      }
      return pieceOfCut(cutSprites(data));
    } catch (err) {
      if (err instanceof SpriteUnsupportedError) return null;
      if (err instanceof HttpError && err.messageKey === 'errors:online_unsupported') return null;
      throw err;
    }
  }

  /** Check the bytes of a downloaded file: glTF binary (3D) or a picture of a sane size (2D). */
  private validate(name: string, data: Buffer, dimension: '2d' | '3d'): void {
    if (dimension === '3d') {
      if (data.length < 12 || data.toString('ascii', 0, 4) !== 'glTF') {
        throw unsupportedFile('not a glTF binary');
      }
      return;
    }
    const info = sniffImage(data);
    if (
      !info ||
      !info.width ||
      !info.height ||
      info.width > MAX_IMAGE_SIDE ||
      info.height > MAX_IMAGE_SIDE
    ) {
      throw unsupportedFile(`not a usable picture: ${name}`);
    }
  }

  /** A hero from the animations found in the names of a zip (decoding only the frames kept). */
  private async heroFromFrames(root: string, groups: HeroFrameFiles): Promise<HeroPiece | null> {
    const load = async (paths: readonly string[] | undefined): Promise<RgbaImage[] | undefined> => {
      if (!paths) return undefined;
      return Promise.all(
        paths.map(async (path) => decodeImage(await readFile(join(root, path)))[0]!),
      );
    };
    try {
      const cut = cutHeroPictures({
        walk: (await load(groups.walk))!,
        idle: await load(groups.idle),
        jump: await load(groups.jump),
        hurt: await load(groups.hurt),
      });
      return pieceOfCut(cut);
    } catch (err) {
      if (err instanceof SpriteUnsupportedError || err instanceof ImageDecodeError) return null;
      throw err;
    }
  }

  /** Download a zip, extract it with the audited extractor of assets-tools and use its best file. */
  private async fromZip(
    file: OnlineFile,
    dimension: '2d' | '3d',
    use: (name: string, data: Buffer) => Promise<HeroPiece | null>,
  ): Promise<HeroPiece | null> {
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
      const exts = wantedExts(dimension);
      const wanted = (await walk(out)).filter(
        (f) => exts.includes(extname(f).toLowerCase()) && !PROMO_NAME.test(f),
      );
      const valid: { name: string; size: number; width: number; height: number }[] = [];
      for (const f of wanted) {
        const info = await stat(join(out, f));
        if (info.size <= 0 || info.size > MAX_FILE_BYTES) continue;
        try {
          const data = await readFile(join(out, f));
          this.validate(f, data, dimension);
          const image = dimension === '2d' ? sniffImage(data) : null;
          valid.push({
            name: f,
            size: info.size,
            width: image?.width ?? 0,
            height: image?.height ?? 0,
          });
        } catch {
          // not a valid file: skip it
        }
      }
      // A zip of separate frames (`Idle (1).png`, `Run (1).png`...): the animations are found by
      // their names, like the ones of the asset packs.
      if (dimension === '2d') {
        const groups = findHeroFrames(
          valid.map((v) => ({ path: v.name, width: v.width, height: v.height })),
        );
        const piece = groups ? await this.heroFromFrames(out, groups) : null;
        if (piece) return piece;
      }
      // Otherwise the best single file (sheets, strips), small icons left aside.
      const usable = valid.filter((v) => dimension === '3d' || Math.min(v.width, v.height) >= 24);
      for (const name of rankImageNames(usable).slice(0, MAX_FILE_TRIES)) {
        const piece = await use(name, await readFile(join(out, name)));
        if (piece) return piece;
      }
      return null;
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
}

interface HeroPiece {
  /** Files to write in the hero folder. */
  files: { name: string; data: Buffer }[];
  /** 3D: the model; 2D: the first frame (names relative to the hero folder). */
  main: string;
  /** Picture of the card. */
  image: string;
  frames?: { idle: string[]; walk?: string[]; jump?: string[]; hurt?: string[] };
  width?: number;
  height?: number;
  pixelArt?: boolean;
  /** 2D: the cut hero, kept to name the jump and hurt poses of a sheet at download time. */
  cut?: SpriteResult;
}

const unsupportedFile = (detail: string) =>
  new HttpError('invalid_request', detail, { messageKey: 'errors:online_unsupported' });

const NOISE_WORD = /^(?:free|sprites?|spritesheets?|sheets?|packs?|cc0|assets?|v\d+)$/i;

/** Lowercase accent-free words of a name (at least three letters), for the search tags. */
function foldWords(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
}

/**
 * The files of a cut hero: `hero.png` for a single picture, `frame-<n>.png` for the walk of a
 * sheet, `idle-<n>.png` for its own standing frames, `jump.png` and `hurt.png` for the two poses.
 */
function pieceOfCut(cut: SpriteResult): HeroPiece {
  const named = (prefix: string, list: readonly Buffer[]) =>
    list.map((data, i) => ({ name: `${prefix}${list.length > 1 ? `-${i}` : ''}.png`, data }));
  const walk =
    cut.kind === 'single'
      ? [{ name: 'hero.png', data: cut.frames[0]! }]
      : cut.frames.map((data, i) => ({ name: `frame-${i}.png`, data }));
  const idle = cut.idle ? named('idle', cut.idle) : [];
  const jump = cut.jump ? named('jump', cut.jump) : [];
  const hurt = cut.hurt ? named('hurt', cut.hurt) : [];
  const names = (list: { name: string }[]) => list.map((f) => f.name);
  const first = walk[0]!.name;
  return {
    files: [...walk, ...idle, ...jump, ...hurt],
    main: first,
    image: first,
    frames: {
      idle: idle.length > 0 ? names(idle) : [first],
      ...(walk.length > 1 ? { walk: names(walk) } : {}),
      ...(jump.length > 0 ? { jump: names(jump) } : {}),
      ...(hurt.length > 0 ? { hurt: names(hurt) } : {}),
    },
    width: cut.width,
    height: cut.height,
    pixelArt: cut.pixelArt,
    cut,
  };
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
