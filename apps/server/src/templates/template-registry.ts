import { existsSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { TemplateMetaSchema, type TemplateMeta } from '@game-builder/shared';
import { readJson } from '../util/fs';

export interface TemplateRegistryLogger {
  warn(obj: unknown, msg?: string): void;
}

/**
 * Reads templates/<id>/template.json. The list is cached and refreshed when a template.json
 * changes (cheap mtime check), so template builders can iterate without restarting the server.
 */
export class TemplateRegistry {
  private cache: { key: string; templates: TemplateMeta[] } | null = null;

  constructor(
    readonly templatesDir: string,
    private readonly logger: TemplateRegistryLogger = { warn: () => {} },
  ) {}

  async list(): Promise<TemplateMeta[]> {
    if (!existsSync(this.templatesDir)) return [];
    const dirs = (await readdir(this.templatesDir, { withFileTypes: true }))
      .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.startsWith('.'))
      .map((d) => d.name)
      .sort();
    const stamps = await Promise.all(
      dirs.map(async (d) => {
        try {
          return `${d}:${(await stat(join(this.templatesDir, d, 'template.json'))).mtimeMs}`;
        } catch {
          return `${d}:-`;
        }
      }),
    );
    const key = stamps.join('|');
    if (this.cache?.key === key) return this.cache.templates;

    const templates: TemplateMeta[] = [];
    for (const dir of dirs) {
      const file = join(this.templatesDir, dir, 'template.json');
      if (!existsSync(file)) continue;
      try {
        const meta = TemplateMetaSchema.parse(await readJson(file));
        if (meta.id !== dir) throw new Error(`id "${meta.id}" does not match folder "${dir}"`);
        templates.push(meta);
      } catch (err) {
        this.logger.warn({ err, template: dir }, 'invalid template.json, skipped');
      }
    }
    this.cache = { key, templates };
    return templates;
  }

  async get(id: string): Promise<TemplateMeta | null> {
    return (await this.list()).find((t) => t.id === id) ?? null;
  }

  /** Folder copied into a new project (templates/<id>/game). */
  gameDir(id: string): string {
    return join(this.templatesDir, id, 'game');
  }

  templateDir(id: string): string {
    return join(this.templatesDir, id);
  }
}
