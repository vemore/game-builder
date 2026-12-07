import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AnimationIndexSchema,
  type AnimationEntry,
  type AnimationSearchQuery,
  type AnimationSearchResponse,
} from '@game-builder/shared';
import { readJson } from '../util/fs';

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
    return { total: found.length, animations: found.slice(0, query.limit ?? 50) };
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
