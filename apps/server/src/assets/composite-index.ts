import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  CompositeIndexSchema,
  compositeRoleItems,
  type CompositeIndex as CompositeIndexData,
  type PackRoleItems,
} from '@game-builder/shared';
import { readJson } from '../util/fs';

export interface CompositeIndexLogger {
  warn(obj: unknown, msg?: string): void;
}

async function mtimeOf(file: string): Promise<number> {
  try {
    return (await stat(file)).mtimeMs;
  } catch {
    return -1;
  }
}

/**
 * Composed elements of the packs (GB-100): `data/assets/composites.json`, written by assets-tools
 * once the pictures of `<pack>/_composed/` are assembled. Reloaded when the file changes; a
 * missing or invalid file behaves as an empty list (a warning is logged once per version).
 *
 * The elements become items of the theme roles (`roleItems`, read by `pickThemeSlots` before the
 * hand-picked ones of the pack); the heroes among them are in `heroes.json`.
 */
export class CompositeIndex {
  private cache: {
    key: number;
    data: CompositeIndexData | null;
    roles: Map<string, PackRoleItems>;
  } | null = null;

  constructor(
    readonly assetsDir: string,
    private readonly logger: CompositeIndexLogger = { warn: () => {} },
  ) {}

  private async load() {
    const file = join(this.assetsDir, 'composites.json');
    const key = await mtimeOf(file);
    if (this.cache?.key === key) return this.cache;
    let data: CompositeIndexData | null = null;
    if (key >= 0) {
      try {
        data = CompositeIndexSchema.parse(await readJson(file));
      } catch (err) {
        this.logger.warn({ err, file }, 'invalid composites index, ignored');
      }
    }
    const roles = new Map<string, PackRoleItems>();
    for (const [pack, entry] of Object.entries(data?.packs ?? {})) {
      roles.set(pack, compositeRoleItems(pack, entry.elements));
    }
    this.cache = { key, data, roles };
    return this.cache;
  }

  /** Changes when the index file changes (the theme scenes are rebuilt then). */
  async version(): Promise<number> {
    return (await this.load()).key;
  }

  /** The packs that have composed elements. */
  async packs(): Promise<string[]> {
    return [...(await this.load()).roles.keys()];
  }

  /** Elements of a pack as items of the theme roles (empty when the pack has none). */
  async roleItems(packId: string): Promise<PackRoleItems> {
    return (await this.load()).roles.get(packId) ?? {};
  }

  /** Items of every pack, ready for `ThemeSlotSource.extraRoleItems`. */
  async extraRoleItems(): Promise<ReadonlyMap<string, PackRoleItems>> {
    return (await this.load()).roles;
  }
}
