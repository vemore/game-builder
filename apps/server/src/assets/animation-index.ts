import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AnimationIndexSchema,
  type AnimationEntry,
  type AnimationSearchQuery,
  type AnimationSearchResponse,
  expandSearchTerm,
} from '@game-builder/shared';
import { readJson } from '../util/fs';

/** Search of the AI tools: free words (French or English) plus pack constraints. */
export interface AnimationFindQuery {
  q?: string;
  action?: AnimationEntry['action'];
  /** Only animations of these libraries (packs). */
  libraries?: ReadonlySet<string>;
  /** Rank of a library, lower comes first (theme pack, compatible, other). */
  tier?: (library: string) => number;
  limit?: number;
}

export interface AnimationIndexLogger {
  warn(obj: unknown, msg?: string): void;
}

async function mtimeOf(file: string): Promise<number> {
  try {
    return (await stat(file)).mtimeMs;
  } catch {
    return -1;
  }
}

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Animations of the asset packs: `data/assets/animations.json` (written by assets-tools, GB-022
 * step C). Reloaded when the file changes; a missing or invalid file behaves as an empty index.
 */
export class AnimationIndex {
  private cache: {
    key: number;
    animations: AnimationEntry[];
    byId: Map<string, AnimationEntry>;
    byPath: Map<string, AnimationEntry[]>;
  } | null = null;

  constructor(
    readonly assetsDir: string,
    private readonly logger: AnimationIndexLogger = { warn: () => {} },
  ) {}

  async animations(): Promise<AnimationEntry[]> {
    return (await this.load()).animations;
  }

  async get(id: string): Promise<AnimationEntry | null> {
    return (await this.load()).byId.get(id) ?? null;
  }

  /** Animations that use the picture `path` (manifest path) as one of their frames. */
  async forPath(path: string): Promise<AnimationEntry[]> {
    return (await this.load()).byPath.get(path) ?? [];
  }

  /** Pictures (manifest paths) that are a frame of at least one animation. */
  async animatedPaths(): Promise<ReadonlySet<string>> {
    return new Set((await this.load()).byPath.keys());
  }

  /**
   * Animations matching every typed word (each one expanded to its alternatives, e.g. abeille ->
   * bee) against the subject, the action and the tags, best tier first.
   */
  async find(query: AnimationFindQuery): Promise<AnimationSearchResponse> {
    const terms = (query.q ?? '')
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((w) => {
        const alts = expandSearchTerm(w);
        const singular = w.toLowerCase().replace(/s$/, '');
        return alts.length > 0 && singular.length > 2 ? [...new Set([...alts, singular])] : alts;
      })
      .filter((alts) => alts.length > 0);
    const scored: { anim: AnimationEntry; score: number; tier: number }[] = [];
    for (const anim of await this.animations()) {
      if (query.libraries && !query.libraries.has(anim.library)) continue;
      if (query.action && anim.action !== query.action) continue;
      const own = new Set(words(anim.subject));
      const tags = new Set(anim.tags.flatMap(words));
      let score = 0;
      for (const alternatives of terms) {
        let best = 0;
        for (const term of alternatives) {
          if (own.has(term) || anim.action === term) best = Math.max(best, 3);
          else if (tags.has(term)) best = Math.max(best, 2);
          else if (anim.subject.includes(term)) best = Math.max(best, 1);
        }
        if (best === 0) {
          score = -1;
          break;
        }
        score += best;
      }
      if (score < 0) continue;
      scored.push({ anim, score, tier: query.tier?.(anim.library) ?? 0 });
    }
    scored.sort(
      (a, b) => a.tier - b.tier || b.score - a.score || a.anim.id.localeCompare(b.anim.id),
    );
    return {
      total: scored.length,
      animations: scored.slice(0, query.limit ?? 20).map((s) => s.anim),
    };
  }

  /**
   * Filters by library, subject (a whole word of it: `slime` finds `slime-blue`), action and free
   * words (every word must be in the subject, the action or the tags).
   */
  async search(query: AnimationSearchQuery): Promise<AnimationSearchResponse> {
    const all = await this.animations();
    const subject = query.subject ? words(query.subject) : [];
    const q = query.q ? words(query.q) : [];
    const found = all.filter((a) => {
      if (query.library && a.library !== query.library) return false;
      if (query.action && a.action !== query.action) return false;
      const own = new Set(words(a.subject));
      if (subject.length && !subject.every((w) => own.has(w))) return false;
      if (q.length) {
        const haystack = new Set([...own, a.action, ...a.tags.flatMap(words)]);
        if (!q.every((w) => haystack.has(w))) return false;
      }
      return true;
    });
    const offset = query.offset ?? 0;
    const end = offset + (query.limit ?? 50);
    const res: AnimationSearchResponse = {
      total: found.length,
      animations: found.slice(offset, end),
    };
    if (end < found.length) {
      res.truncated = true;
      res.nextOffset = end;
    }
    return res;
  }

  private async load() {
    const file = join(this.assetsDir, 'animations.json');
    const key = await mtimeOf(file);
    if (this.cache?.key === key) return this.cache;
    let animations: AnimationEntry[] = [];
    if (key >= 0) {
      try {
        animations = AnimationIndexSchema.parse(await readJson(file)).animations;
      } catch (err) {
        this.logger.warn({ err, file }, 'invalid animation index, ignored');
      }
    }
    const byId = new Map(animations.map((a) => [a.id, a]));
    const byPath = new Map<string, AnimationEntry[]>();
    for (const a of animations) {
      for (const f of a.frames) {
        const list = byPath.get(f.path) ?? [];
        if (!list.includes(a)) list.push(a);
        byPath.set(f.path, list);
      }
    }
    this.cache = { key, animations, byId, byPath };
    return this.cache;
  }
}
