import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { transform } from 'esbuild';
import { ZodError } from 'zod';
import { AssetSlotsFileSchema, GameConfigSchema } from '@game-builder/shared';
import { isInside } from '../util/fs';

export interface ValidationResult {
  ok: boolean;
  /** English, developer-facing descriptions of what is broken. */
  problems: string[];
}

/** Issues listed per file, then "and N more". */
const MAX_ISSUES_PER_FILE = 6;
/** Lines of the problem list sent to the AI and stored in the turn detail. */
export const MAX_PROBLEM_LINES = 20;
const MAX_LINE_LENGTH = 300;

/**
 * Short, readable problem lines for a file that failed its schema: one "<file>: <path>: <message>"
 * line per issue (instead of the raw JSON of the zod error), capped at a few lines.
 */
export function describeFileError(file: string, err: unknown): string[] {
  if (!(err instanceof ZodError)) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') return [`${file}: file is missing`];
    const message = err instanceof Error ? err.message : String(err);
    return [`${file}: ${message.split('\n')[0]?.slice(0, 200) ?? 'invalid'}`];
  }
  const lines = err.issues.map((issue) => {
    const path = issue.path.map(String).join('.');
    return `${file}: ${path ? `${path}: ` : ''}${issue.message}`;
  });
  const more = lines.length - MAX_ISSUES_PER_FILE;
  return more > 0
    ? [...lines.slice(0, MAX_ISSUES_PER_FILE), `${file}: and ${more} more problem(s)`]
    : lines;
}

/** The problem list as text: whole lines only, at most MAX_PROBLEM_LINES, never cut mid-line. */
export function formatProblems(problems: string[]): string {
  const lines = problems.flatMap((p) => p.split('\n')).map((l) => l.slice(0, MAX_LINE_LENGTH));
  if (lines.length <= MAX_PROBLEM_LINES) return lines.join('\n');
  const kept = lines.slice(0, MAX_PROBLEM_LINES - 1);
  return [...kept, `... and ${lines.length - kept.length} more problem(s)`].join('\n');
}

const SKIP_DIRS = new Set(['uploads', 'assets', 'node_modules']);

async function listFiles(dir: string, root = dir): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (dir === root && SKIP_DIRS.has(entry.name)) continue;
      out.push(...(await listFiles(abs, root)));
    } else if (entry.isFile()) {
      out.push(abs);
    }
  }
  return out;
}

async function checkSyntax(code: string, file: string): Promise<string | null> {
  try {
    await transform(code, { loader: 'js', format: 'esm', logLevel: 'silent', sourcefile: file });
    return null;
  } catch (err) {
    const first = (err as { errors?: { text: string; location?: { line: number } }[] }).errors?.[0];
    return first
      ? `${file}:${first.location?.line ?? '?'}: ${first.text}`
      : `${file}: ${(err as Error).message}`;
  }
}

/**
 * Static load check of a game folder (no browser in the container): entry point present,
 * game.config.json and assets.json valid, every JS file and inline script parses, local scripts
 * referenced by index.html exist. Catches the usual ways an AI edit breaks a game at load time.
 */
export async function validateGame(gameDir: string): Promise<ValidationResult> {
  const problems: string[] = [];
  const indexPath = join(gameDir, 'index.html');
  if (!existsSync(indexPath)) return { ok: false, problems: ['index.html is missing'] };

  const html = await readFile(indexPath, 'utf8');
  if (!html.trim()) problems.push('index.html is empty');

  try {
    const config = GameConfigSchema.parse(
      JSON.parse(await readFile(join(gameDir, 'game.config.json'), 'utf8')),
    );
    const keys = config.params.map((p) => p.key);
    const dupes = keys.filter((k, i) => keys.indexOf(k) !== i);
    if (dupes.length)
      problems.push(`game.config.json: duplicate keys ${[...new Set(dupes)].join(', ')}`);
  } catch (err) {
    problems.push(...describeFileError('game.config.json', err));
  }

  const assetsJson = join(gameDir, 'assets.json');
  if (existsSync(assetsJson)) {
    try {
      AssetSlotsFileSchema.parse(JSON.parse(await readFile(assetsJson, 'utf8')));
    } catch (err) {
      problems.push(...describeFileError('assets.json', err));
    }
  }

  // Inline scripts of index.html.
  const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(scriptRe)) {
    const attrs = m[1] ?? '';
    const body = m[2] ?? '';
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    if (src) {
      if (/^(https?:)?\/\//i.test(src) || src.startsWith('/') || src.startsWith('data:')) continue;
      const target = resolve(gameDir, src.split(/[?#]/)[0] ?? src);
      if (!isInside(gameDir, target) || !existsSync(target)) {
        problems.push(`index.html references a missing script: ${src}`);
      }
      continue;
    }
    if (!body.trim()) continue;
    if (/type\s*=\s*["']importmap["']/i.test(attrs)) {
      try {
        JSON.parse(body);
      } catch {
        problems.push('index.html: the import map is not valid JSON');
      }
      continue;
    }
    if (/type\s*=\s*["'](?!module|text\/javascript|application\/javascript)[^"']*["']/i.test(attrs))
      continue;
    const err = await checkSyntax(body, 'index.html <script>');
    if (err) problems.push(err);
  }

  // Every JS module of the game.
  const files = (await listFiles(gameDir)).filter((f) => /\.(m?js)$/i.test(f));
  for (const file of files) {
    const err = await checkSyntax(await readFile(file, 'utf8'), relative(gameDir, file));
    if (err) problems.push(err);
  }

  return { ok: problems.length === 0, problems };
}
