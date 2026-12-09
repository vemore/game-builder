import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  HeroIndexSchema,
  type HeroEntry,
  type HeroResult,
  type HeroSearchQuery,
  type HeroSearchResponse,
  heroFitsProject,
  type GameView,
  heroSearchScore,
  suggestHeroWords,
} from '@game-builder/shared';
import { readJson, writeJson } from '../util/fs';
import { KeyedMutex } from '../util/keyed-mutex';

export interface HeroIndexLogger {
  warn(obj: unknown, msg?: string): void;
}

const ONLINE_FILE = 'online-heroes.json';

async function mtimeOf(file: string): Promise<number> {
  try {
    return (await stat(file)).mtimeMs;
  } catch {
    return -1;
  }
}

/**
 * Playable characters: the library index written by assets-tools (data/assets/heroes.json) plus
 * the heroes downloaded from the web (data/assets/online-heroes.json). Reloaded when a file
 * changes; a missing or invalid file behaves as an empty list.
 */
export class HeroIndex {
  private cache: { key: string; heroes: HeroEntry[]; byId: Map<string, HeroEntry> } | null = null;

  private readonly mutex = new KeyedMutex();

  constructor(
    readonly assetsDir: string,
    private readonly logger: HeroIndexLogger = { warn: () => {} },
  ) {}

  private file(name: string): string {
    return join(this.assetsDir, name);
  }

  async heroes(): Promise<HeroEntry[]> {
    return (await this.load()).heroes;
  }

  async get(id: string): Promise<HeroEntry | null> {
    return (await this.load()).byId.get(id) ?? null;
  }

  /** Heroes that can play a project of this genre / dimension, best first. */
  async forProject(genre: string | undefined, dimension: '2d' | '3d' | undefined, view?: GameView) {
    const all = await this.heroes();
    return all.filter((h) => heroFitsProject(h, genre, dimension, view)).sort(compareHeroes);
  }

  /**
   * `fit` ranks the libraries of the theme asked for (GB-022 step E): `theme` heroes come first,
   * then `compatible` ones, then the rest, each group keeping its own order (relevance or default).
   */
  async search(
    query: HeroSearchQuery,
    fit?: (library: string) => 'theme' | 'compatible' | undefined,
  ): Promise<HeroSearchResponse> {
    const fitting = await this.forProject(query.genre, query.dimension, query.view);
    const q = (query.q ?? '').trim();
    const scored = fitting
      .map((hero) => ({ hero, score: q ? heroSearchScore(hero, q) : 1 }))
      .filter((s) => s.score > 0);
    if (q) scored.sort((a, b) => b.score - a.score);
    const tier = (h: HeroEntry) => {
      const f = fit?.(h.library);
      return f === 'theme' ? 0 : f === 'compatible' ? 1 : 2;
    };
    if (fit) scored.sort((a, b) => tier(a.hero) - tier(b.hero)); // stable
    const heroes: HeroResult[] = scored
      .slice(query.offset, query.offset + query.limit)
      .map(({ hero }) => {
        const f = fit?.(hero.library);
        return f ? { ...hero, fit: f } : hero;
      });
    return {
      total: scored.length,
      heroes,
      suggestions: suggestHeroWords(fitting, query.lng ?? 'fr'),
    };
  }

  /** Remember a hero downloaded from the web (replaces an older entry with the same id). */
  async addOnline(hero: HeroEntry): Promise<void> {
    // Serialised: read-modify-write of one file must not interleave (lost entries).
    await this.mutex.run(ONLINE_FILE, async () => {
      const current = await this.readOnline();
      const next = [...current.filter((h) => h.id !== hero.id), hero];
      await writeJson(this.file(ONLINE_FILE), {
        version: 1,
        generatedAt: new Date().toISOString(),
        heroes: next,
      });
      this.cache = null;
    });
  }

  private async readOnline(): Promise<HeroEntry[]> {
    return this.readFile(ONLINE_FILE);
  }

  private async readFile(name: string): Promise<HeroEntry[]> {
    const file = this.file(name);
    if ((await mtimeOf(file)) < 0) return [];
    try {
      return HeroIndexSchema.parse(await readJson(file)).heroes;
    } catch (err) {
      this.logger.warn({ err, file }, 'invalid hero index, ignored');
      return [];
    }
  }

  private async load() {
    const key = `${await mtimeOf(this.file('heroes.json'))}:${await mtimeOf(this.file(ONLINE_FILE))}`;
    if (this.cache?.key === key) return this.cache;
    const heroes = [...(await this.readFile('heroes.json')), ...(await this.readOnline())];
    this.cache = { key, heroes, byId: new Map(heroes.map((h) => [h.id, h])) };
    return this.cache;
  }
}

/** Default order: animated heroes first, then by name. */
function compareHeroes(a: HeroEntry, b: HeroEntry): number {
  const rank = (h: HeroEntry) =>
    (h.frames?.walk?.length ? 2 : 0) + (h.model ? 1 : 0) + (h.origin === 'online' ? -1 : 0);
  return rank(b) - rank(a) || a.name.fr.localeCompare(b.name.fr, 'fr');
}
