import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';
import type { CodeEditRequest } from '@game-builder/shared';
import { HttpError, conflict, invalid } from '../errors';
import { isInside } from '../util/fs';
import { findLiterals, languageOf, normalizeLiteral } from './literals';

export interface PlannedEdit {
  /** Path inside game/, normalised. */
  file: string;
  line: number;
  /** What the code said before and says after. */
  oldValue: string;
  newValue: string;
  /** Whole new content of the file. */
  content: string;
  /** Whole previous content (to put back when the game stops loading). */
  previous: string;
}

/** Resolve a file name from the client to a safe editable path inside game/. */
export function resolveEditablePath(gameDir: string, file: string): string {
  const rel = normalize(file.replace(/\\/g, '/')).replace(/^\.\//, '');
  const parts = rel.split('/');
  if (
    rel.startsWith('/') ||
    parts.some((p) => p === '..' || p === '' || p.startsWith('.')) ||
    ['uploads', 'assets', 'node_modules'].includes(parts[0] ?? '') ||
    !languageOf(rel)
  ) {
    throw invalid('this file cannot be edited');
  }
  if (!isInside(gameDir, join(gameDir, rel))) throw invalid('this file cannot be edited');
  return rel;
}

/**
 * Check a value edit against the file as it is now and return the new file content. The value must
 * still be at the same place (409 `conflict` otherwise: the code moved on) and `newValue` must be
 * valid for its kind (400 `invalid_request`).
 */
export async function planCodeEdit(gameDir: string, req: CodeEditRequest): Promise<PlannedEdit> {
  const file = resolveEditablePath(gameDir, req.file);
  const abs = join(gameDir, file);
  if (!existsSync(abs)) throw conflict('file not found');
  const previous = await readFile(abs, 'utf8');
  const lines = previous.split('\n');
  const text = lines[req.line - 1];
  const language = languageOf(file);
  if (text === undefined || !language) throw conflict('line not found');

  const literal = findLiterals(text, language).find(
    (l) => l.column === req.column && l.raw === req.oldValue,
  );
  if (!literal) {
    throw new HttpError('conflict', 'the value is no longer there', {
      messageKey: 'errors:code_stale',
    });
  }
  const next = normalizeLiteral(literal.kind, literal.raw, req.newValue);
  if (next === null) {
    throw new HttpError('invalid_request', `invalid ${literal.kind} value`, {
      messageKey: 'errors:code_value_invalid',
    });
  }
  if (next === literal.raw) throw invalid('value unchanged');

  lines[req.line - 1] =
    text.slice(0, literal.column) + next + text.slice(literal.column + literal.raw.length);
  return {
    file,
    line: req.line,
    oldValue: literal.raw,
    newValue: next,
    content: lines.join('\n'),
    previous,
  };
}

export async function applyEdit(gameDir: string, edit: PlannedEdit): Promise<void> {
  await writeFile(join(gameDir, edit.file), edit.content);
}

export async function revertEdit(gameDir: string, edit: PlannedEdit): Promise<void> {
  await writeFile(join(gameDir, edit.file), edit.previous);
}
