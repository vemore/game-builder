import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AssetsStatusSchema,
  PackIndexSchema,
  mergePackVision,
  type AssetsStatus,
  type PackIndex,
  type PackIndexResponse,
  type PackVisionStatus,
  type VisionOutcome,
} from '@game-builder/shared';
import { readJson } from '../util/fs';

export interface PackIndexLogger {
  warn(obj: unknown, msg?: string): void;
}

const EMPTY: PackIndex = {
  version: 2,
  generatedAt: new Date(0).toISOString(),
  packs: [],
  themes: [],
};

async function mtimeOf(file: string): Promise<number> {
  try {
    return (await stat(file)).mtimeMs;
  } catch {
    return -1;
  }
}

const VISION_OFF: PackVisionStatus = { state: 'off', done: 0, total: 0, reason: 'not-started' };

/**
 * Asset packs and themes: `data/assets/packs.json` (v2, written by assets-tools, the names pass)
 * plus the bootstrap status `_status.json`. Reloaded when a file changes; a missing, old (v1) or
 * invalid file behaves as an empty index (a warning is logged once per version of the file).
 *
 * The index served to the rest of the server is the names pass refined by the vision outcomes
 * (GB-022 step B, set by the PackVisionJob): classification, compatibilities and themes are
 * recomputed in memory; the file on disk is never rewritten.
 */
export class PackIndexStore {
  private cache: { key: number; index: PackIndex | null } | null = null;
  private outcomes = new Map<string, VisionOutcome>();
  private visionStatus: PackVisionStatus = VISION_OFF;
  private composeStatus: PackVisionStatus = VISION_OFF;
  private revision = 0;
  private merged: { key: number; revision: number; index: PackIndex } | null = null;

  constructor(
    readonly assetsDir: string,
    private readonly logger: PackIndexLogger = { warn: () => {} },
  ) {}

  /** The index (names + vision), or an empty one when `packs.json` is missing or invalid. */
  async index(): Promise<PackIndex> {
    const names = await this.load();
    if (!names) return EMPTY;
    if (!this.outcomes.size) return names;
    const key = this.cache?.key ?? -1;
    if (this.merged?.key === key && this.merged.revision === this.revision) {
      return this.merged.index;
    }
    const index = mergePackVision(names, this.outcomes);
    this.merged = { key, revision: this.revision, index };
    return index;
  }

  /** The names pass alone, as written by assets-tools (what the vision pass starts from). */
  async namesIndex(): Promise<PackIndex> {
    return (await this.load()) ?? EMPTY;
  }

  /** Replaces all the vision outcomes (the job loads its cache at start). */
  setVisionOutcomes(outcomes: ReadonlyMap<string, VisionOutcome>): void {
    this.outcomes = new Map(outcomes);
    this.revision++;
  }

  setVisionOutcome(id: string, outcome: VisionOutcome | null): void {
    if (outcome) this.outcomes.set(id, outcome);
    else this.outcomes.delete(id);
    this.revision++;
  }

  setVisionStatus(status: PackVisionStatus): void {
    this.visionStatus = status;
  }

  /** Progress of the composed-elements pass (GB-100). */
  setComposeStatus(status: PackVisionStatus): void {
    this.composeStatus = status;
  }

  get compose(): PackVisionStatus {
    return this.composeStatus;
  }

  get vision(): PackVisionStatus {
    return this.visionStatus;
  }

  async get(id: string) {
    return (await this.index()).packs.find((p) => p.id === id) ?? null;
  }

  /** Bootstrap status, or null when no bootstrap ran (or the file is unreadable). */
  async status(): Promise<AssetsStatus | null> {
    const file = join(this.assetsDir, '_status.json');
    if ((await mtimeOf(file)) < 0) return null;
    try {
      return AssetsStatusSchema.parse(await readJson(file));
    } catch (err) {
      this.logger.warn({ err, file }, 'invalid assets status, ignored');
      return null;
    }
  }

  async response(onlyUncertain = false): Promise<PackIndexResponse> {
    const loaded = await this.load();
    const index = await this.index();
    return {
      generatedAt: loaded ? index.generatedAt : null,
      packs: onlyUncertain ? index.packs.filter((p) => p.classification.uncertain) : index.packs,
      themes: index.themes,
      download: await this.status(),
      vision: this.visionStatus,
      compose: this.composeStatus,
    };
  }

  private async load(): Promise<PackIndex | null> {
    const file = join(this.assetsDir, 'packs.json');
    const key = await mtimeOf(file);
    if (this.cache?.key === key) return this.cache.index;
    let index: PackIndex | null = null;
    if (key >= 0) {
      try {
        index = PackIndexSchema.parse(await readJson(file));
      } catch (err) {
        this.logger.warn({ err, file }, 'invalid pack index, ignored');
      }
    }
    this.cache = { key, index };
    return index;
  }
}
