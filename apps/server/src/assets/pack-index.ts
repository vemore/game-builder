import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AssetsStatusSchema,
  PackIndexSchema,
  type AssetsStatus,
  type PackIndex,
  type PackIndexResponse,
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

/**
 * Asset packs and themes: `data/assets/packs.json` (v2, written by assets-tools) plus the
 * bootstrap status `_status.json`. Reloaded when a file changes; a missing, old (v1) or invalid
 * file behaves as an empty index (a warning is logged once per version of the file).
 */
export class PackIndexStore {
  private cache: { key: number; index: PackIndex | null } | null = null;

  constructor(
    readonly assetsDir: string,
    private readonly logger: PackIndexLogger = { warn: () => {} },
  ) {}

  /** The index, or an empty one when `packs.json` is missing or invalid. */
  async index(): Promise<PackIndex> {
    return (await this.load()) ?? EMPTY;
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
    const index = loaded ?? EMPTY;
    return {
      generatedAt: loaded ? index.generatedAt : null,
      packs: onlyUncertain ? index.packs.filter((p) => p.classification.uncertain) : index.packs,
      themes: index.themes,
      download: await this.status(),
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
