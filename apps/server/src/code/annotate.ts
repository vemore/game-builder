import type { CodeAnnotation } from '@game-builder/shared';
import type { CodeLanguage } from './literals';

/**
 * Line-by-line explanations that need no AI call: simple rules on the shape of a line. The text
 * itself lives in the web locales (`learn:code.note.<kind>`) so it follows the UI language; this
 * module only picks the kind and the values to show. Lines the AI explained itself (notes file)
 * take precedence over these.
 */

type Rule = [RegExp, (m: RegExpExecArray) => CodeAnnotation];

const note = (kind: string, params?: Record<string, string | number>): CodeAnnotation => ({
  key: `learn:code.note.${kind}`,
  ...(params && { params }),
});

const short = (value: string): string => (value.length > 24 ? `${value.slice(0, 23)}…` : value);

const JS_RULES: Rule[] = [
  [/^import\b/, () => note('import')],
  [/^(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/, (m) => note('class', { name: m[1] ?? '' })],
  [
    /^(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/,
    (m) => note('function', { name: m[1] ?? '' }),
  ],
  [/\b(?:requestAnimationFrame|setInterval)\s*\(/, () => note('gameLoop')],
  [
    /^(?:async\s+)?(update|animate|tick|loop|render)\s*\([^)]*\)\s*\{/,
    (m) => note('gameLoopFunction', { name: m[1] ?? '' }),
  ],
  [/\b(?:overlap|collide|collider|collision|intersects?|hitTest)\w*/i, () => note('collision')],
  [/\bgravity\b/i, () => note('gravity')],
  [
    /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(-?\d+(?:\.\d+)?|true|false|'[^']*'|"[^"]*")\s*;?\s*(?:\/\/.*)?$/,
    (m) => note('variableValue', { name: m[1] ?? '', value: short(m[2] ?? '') }),
  ],
  [
    /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/,
    (m) => note('variable', { name: m[1] ?? '' }),
  ],
  [/^(?:else\s+)?if\s*\(/, () => note('condition')],
  [/^else\b/, () => note('else')],
  [/^(?:for|while)\s*\(/, () => note('loop')],
  [/^return\b/, () => note('return')],
  [/\bemit\s*\(/, () => note('emit')],
  [/\bonConfigUpdate\s*\(/, () => note('configUpdate')],
  [
    /^(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{$/,
    (m) => note('method', { name: m[1] ?? '' }),
  ],
  [/=>/, () => note('arrow')],
];

const JSON_RULES: Rule[] = [
  [/^"value"\s*:\s*(.+?),?$/, (m) => note('jsonValue', { value: short(m[1] ?? '') })],
  [/^"default"\s*:\s*(.+?),?$/, (m) => note('jsonDefault', { value: short(m[1] ?? '') })],
  [/^"(?:min|max)"\s*:/, () => note('jsonRange')],
  [/^"step"\s*:/, () => note('jsonStep')],
  [/^"key"\s*:\s*"([^"]+)"/, (m) => note('jsonKey', { name: m[1] ?? '' })],
];

/** Explanation of one added line, or undefined when it has nothing worth saying (braces, blanks). */
export function annotateLine(text: string, language: CodeLanguage): CodeAnnotation | undefined {
  const line = text.trim();
  if (!line || /^[{}()[\],;]+$/.test(line)) return undefined;
  if (language === 'js' && /^(?:\/\/|\/\*|\*)/.test(line)) return undefined;
  const rules = language === 'json' ? JSON_RULES : JS_RULES;
  for (const [re, build] of rules) {
    const m = re.exec(line);
    if (m) return build(m);
  }
  return undefined;
}

/** Notes written by the AI (game/code-notes.json) for one step: `file -> line -> text`. */
export type AiNotes = Map<string, Map<number, { fr?: string; en?: string }>>;

export function parseAiNotes(raw: string | null): AiNotes {
  const out: AiNotes = new Map();
  if (!raw) return out;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return out;
  }
  const list = (data as { notes?: unknown } | null)?.notes;
  if (!Array.isArray(list)) return out;
  for (const item of list.slice(0, 400)) {
    if (!item || typeof item !== 'object') continue;
    const { file, line, fr, en } = item as Record<string, unknown>;
    if (typeof file !== 'string' || typeof line !== 'number' || !Number.isInteger(line)) continue;
    const text: { fr?: string; en?: string } = {};
    if (typeof fr === 'string' && fr.trim()) text.fr = fr.trim().slice(0, 400);
    if (typeof en === 'string' && en.trim()) text.en = en.trim().slice(0, 400);
    if (!text.fr && !text.en) continue;
    const path = file.replace(/^\.\//, '').replace(/^game\//, '');
    const lines = out.get(path) ?? new Map();
    lines.set(line, text);
    out.set(path, lines);
  }
  return out;
}
