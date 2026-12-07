import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AssetManifestSchema,
  type AssetManifestEntry,
  type AssetSearchQuery,
  type AssetSearchResponse,
  expandSearchTerm,
} from '@game-builder/shared';
import { readJson } from '../util/fs';

export interface AssetIndexLogger {
  warn(obj: unknown, msg?: string): void;
}

/** Extra constraints of the AI tools (GB-022 step D), on top of the REST search query. */
export interface AssetSearchScope {
  /** Rank of a library, lower comes first; beats the text score (theme pack, compatible, other). */
  tier?: (library: string) => number;
  /** Extra predicate on an entry (e.g. only pictures that belong to an animation). */
  accept?: (entry: AssetManifestEntry) => boolean;
}

/**
 * Searchable view of data/assets/manifest.json (shared CC0 libraries). Reloaded when the file
 * changes; a missing or invalid manifest behaves as an empty library.
 */
export class AssetIndex {
  private cache: {
    mtimeMs: number;
    entries: AssetManifestEntry[];
    byId: Map<string, AssetManifestEntry>;
  } | null = null;

  constructor(
    readonly assetsDir: string,
    private readonly logger: AssetIndexLogger = { warn: () => {} },
  ) {}

  get manifestPath(): string {
    return join(this.assetsDir, 'manifest.json');
  }

  async entries(): Promise<AssetManifestEntry[]> {
    return (await this.load()).entries;
  }

  async get(id: string): Promise<AssetManifestEntry | null> {
    return (await this.load()).byId.get(id) ?? null;
  }

  async search(
    query: AssetSearchQuery,
    scope: AssetSearchScope = {},
  ): Promise<AssetSearchResponse> {
    const entries = await this.entries();
    const tags = query.tag === undefined ? [] : Array.isArray(query.tag) ? query.tag : [query.tag];
    const wantedTags = tags.map((t) => t.toLowerCase());
    // Each typed word (French or English) becomes a list of alternatives, e.g. chevalier -> knight.
    const terms = (query.q ?? '')
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(expandSearchTerm)
      .filter((alts) => alts.length > 0);

    const scored: { entry: AssetManifestEntry; score: number; tier: number }[] = [];
    for (const entry of entries) {
      if (query.kind && entry.kind !== query.kind) continue;
      if (query.library && entry.library !== query.library) continue;
      if (scope.accept && !scope.accept(entry)) continue;
      if (wantedTags.length && !wantedTags.every((t) => entry.tags.includes(t))) continue;
      let score = 0;
      if (terms.length) {
        const id = entry.id.toLowerCase();
        const path = entry.path.toLowerCase();
        for (const alternatives of terms) {
          let best = 0;
          for (const term of alternatives) {
            if (entry.tags.includes(term)) best = Math.max(best, 3);
            else if (entry.tags.some((t) => t.includes(term))) best = Math.max(best, 2);
            else if (id.includes(term) || path.includes(term)) best = Math.max(best, 1);
          }
          if (best === 0) {
            score = -1;
            break;
          }
          score += best;
        }
        if (score < 0) continue;
      }
      scored.push({ entry, score, tier: scope.tier?.(entry.library) ?? 0 });
    }
    scored.sort(
      (a, b) => a.tier - b.tier || b.score - a.score || a.entry.id.localeCompare(b.entry.id),
    );
    return {
      total: scored.length,
      entries: scored.slice(query.offset, query.offset + query.limit).map((s) => s.entry),
    };
  }

  private async load() {
    let mtimeMs: number;
    try {
      mtimeMs = (await stat(this.manifestPath)).mtimeMs;
    } catch {
      return { entries: [], byId: new Map<string, AssetManifestEntry>() };
    }
    if (this.cache?.mtimeMs === mtimeMs) return this.cache;
    try {
      const manifest = AssetManifestSchema.parse(await readJson(this.manifestPath));
      this.cache = {
        mtimeMs,
        entries: manifest.entries,
        byId: new Map(manifest.entries.map((e) => [e.id, e])),
      };
    } catch (err) {
      this.logger.warn({ err }, 'invalid assets manifest, ignored');
      this.cache = { mtimeMs, entries: [], byId: new Map() };
    }
    return this.cache;
  }
}
