import type { CodeLiteral } from '@game-builder/shared';

/**
 * Finds the values of a code line that a child can safely change: numbers, true / false and
 * colours (`'#ff8800'` or `0xff8800`). Strings and comments are skipped, so a number inside a
 * text or a note is never offered. The scan is line based on purpose: it only has to be right for
 * the simple, one-value-per-expression code that the templates and the AI write.
 */

export type CodeLanguage = 'js' | 'json';

/** Editable language of a game file, or null when the file is not offered for editing. */
export function languageOf(path: string): CodeLanguage | null {
  if (/\.(m?js)$/i.test(path)) return 'js';
  if (/\.json$/i.test(path)) return 'json';
  return null;
}

const MAX_LITERALS_PER_LINE = 6;
const NUMBER = /-?\d+(?:\.\d+)?/y;
const HEX_COLOR = /0[xX][0-9a-fA-F]{6}/y;
const WORD = /[A-Za-z_$][\w$]*/y;
/** A "-" is a sign (not a subtraction) after one of these characters or at the start of a line. */
const SIGN_CONTEXT = /[(,=:[{+*/%<>?!&|-]/;

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\w$]/.test(ch);
}

export function findLiterals(line: string, language: CodeLanguage = 'js'): CodeLiteral[] {
  const found: CodeLiteral[] = [];
  let i = 0;
  let prevSignificant = '';
  while (i < line.length && found.length < MAX_LITERALS_PER_LINE) {
    const ch = line[i] as string;

    if (language === 'js' && ch === '/' && line[i + 1] === '/') break;
    if (language === 'js' && ch === '/' && line[i + 1] === '*') {
      const end = line.indexOf('*/', i + 2);
      if (end === -1) break;
      i = end + 2;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < line.length && line[j] !== ch) j += line[j] === '\\' ? 2 : 1;
      const content = line.slice(i + 1, j);
      if (/^#[0-9a-fA-F]{6}$/.test(content)) {
        found.push({ column: i + 1, raw: content, kind: 'color' });
      }
      prevSignificant = ch;
      i = j + 1;
      continue;
    }

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/[A-Za-z_$]/.test(ch)) {
      WORD.lastIndex = i;
      const word = WORD.exec(line)?.[0] ?? ch;
      const before = line[i - 1];
      if ((word === 'true' || word === 'false') && before !== '.') {
        found.push({ column: i, raw: word, kind: 'boolean' });
      }
      prevSignificant = word.slice(-1);
      i += word.length;
      continue;
    }

    if (/[\d-]/.test(ch) || (ch === '.' && /\d/.test(line[i + 1] ?? ''))) {
      const signed = ch === '-';
      // A "-" after an operand is a subtraction: step over it and read the number on its own.
      const subtraction = signed && !(prevSignificant === '' || SIGN_CONTEXT.test(prevSignificant));
      if (subtraction) {
        prevSignificant = '-';
        i++;
        continue;
      }
      HEX_COLOR.lastIndex = i;
      const hex = !signed ? HEX_COLOR.exec(line)?.[0] : undefined;
      NUMBER.lastIndex = i;
      const num = NUMBER.exec(line)?.[0];
      const raw = hex ?? num;
      if (!raw) {
        prevSignificant = ch;
        i++;
        continue;
      }
      const end = i + raw.length;
      const standalone =
        !isWordChar(line[end]) &&
        // "1.5.2" or "x.5": the dot belongs to something else.
        !(line[end] === '.' && /\d/.test(line[end + 1] ?? '')) &&
        line[i - 1] !== '.' &&
        !isWordChar(line[i - 1]);
      if (standalone) {
        found.push({ column: i, raw, kind: hex ? 'color' : 'number' });
      }
      prevSignificant = '0';
      i = Math.max(end, i + 1);
      // Swallow the rest of an odd token like 1e3 or 0xff so it is not read as another number.
      while (i < line.length && isWordChar(line[i])) i++;
      continue;
    }

    prevSignificant = ch;
    i++;
  }
  return found;
}

/**
 * Check `newValue` for a literal of `kind` and return it as it will be written, or null when it
 * is not acceptable (a text instead of a number, a huge number, a colour that is not #rrggbb...).
 */
export function normalizeLiteral(
  kind: CodeLiteral['kind'],
  oldRaw: string,
  newValue: string,
): string | null {
  const value = newValue.trim();
  switch (kind) {
    case 'number': {
      if (!/^-?\d+(?:\.\d+)?$/.test(value) || value.length > 12) return null;
      return Number.isFinite(Number(value)) && Math.abs(Number(value)) <= 1e9 ? value : null;
    }
    case 'boolean':
      return value === 'true' || value === 'false' ? value : null;
    case 'color': {
      const hex = /^(?:#|0[xX])([0-9a-fA-F]{6})$/.exec(value)?.[1];
      if (!hex) return null;
      return oldRaw.startsWith('#') ? `#${hex.toLowerCase()}` : `0x${hex.toLowerCase()}`;
    }
  }
}
