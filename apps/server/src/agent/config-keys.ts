import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isName = (value: unknown): value is string => typeof value === 'string' && value !== '';

/**
 * The AI cannot edit the studio locale files, so the settings it adds carry a literal `label` /
 * `explain` but often forget `labelKey` / `explainKey`, which `GameConfigSchema` requires (the
 * studio renders the key when it exists and falls back to the literal text otherwise). Complete
 * the absent keys in `game.config.json` on disk, so the stored file satisfies the schema for
 * every later reader:
 *   - `params:custom.<key>.label` and `params:custom.<key>.explain` on each parameter;
 *   - `params:custom.<key>.options.<value>` on each option of a `select`.
 *
 * Only absent keys are filled. A file that cannot be parsed, or whose shape is otherwise wrong, is
 * left untouched for the validation to report; the file is not rewritten when nothing is missing.
 * Returns true when the file was rewritten.
 */
export async function fillMissingConfigKeys(gameDir: string): Promise<boolean> {
  const path = join(gameDir, 'game.config.json');
  let raw: string;
  let data: unknown;
  try {
    raw = await readFile(path, 'utf8');
    data = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!isObject(data) || !Array.isArray(data.params)) return false;

  let changed = false;
  const fill = (target: Json, field: string, value: string) => {
    if (field in target) return;
    target[field] = value;
    changed = true;
  };
  for (const param of data.params) {
    if (!isObject(param) || !isName(param.key)) continue;
    fill(param, 'labelKey', `params:custom.${param.key}.label`);
    fill(param, 'explainKey', `params:custom.${param.key}.explain`);
    if (param.type !== 'select' || !Array.isArray(param.options)) continue;
    for (const option of param.options) {
      if (!isObject(option) || !isName(option.value)) continue;
      fill(option, 'labelKey', `params:custom.${param.key}.options.${option.value}`);
    }
  }
  if (!changed) return false;

  // Keep the indentation the file already uses.
  const indent = /^([ \t]+)"/m.exec(raw)?.[1] ?? 2;
  await writeFile(path, `${JSON.stringify(data, null, indent)}\n`, 'utf8');
  return true;
}
