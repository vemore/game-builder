import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locale } from '@game-builder/shared';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Where prompts live: env GB_PROMPTS_DIR, src/prompts (dev, tsx), or dist/prompts (bundle, the
 * build copies the folder next to main.js).
 */
export function findPromptsDir(): string {
  const candidates = [
    process.env.GB_PROMPTS_DIR,
    join(here, '..', 'prompts'),
    join(here, 'prompts'),
  ].filter((p): p is string => !!p);
  return (
    candidates.find((p) => existsSync(join(p, 'fr', 'system.md'))) ?? join(here, '..', 'prompts')
  );
}

const cache = new Map<string, string>();

/** Load prompts/<locale>/<name>.md (falls back to French) and fill `{{placeholders}}`. */
export function renderPrompt(
  name: string,
  locale: Locale,
  vars: Record<string, string | number | undefined | null>,
  dir: string = findPromptsDir(),
): string {
  const load = (lng: string): string | null => {
    const file = join(dir, lng, `${name}.md`);
    if (cache.has(file)) return cache.get(file) ?? null;
    if (!existsSync(file)) return null;
    const text = readFileSync(file, 'utf8');
    if (process.env.NODE_ENV === 'production') cache.set(file, text);
    return text;
  };
  const template = load(locale) ?? load('fr');
  if (template === null) throw new Error(`prompt ${name} not found`);
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const v = vars[key];
    return v === undefined || v === null || v === '' ? '-' : String(v);
  });
}
