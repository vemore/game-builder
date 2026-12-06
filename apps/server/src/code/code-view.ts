import type {
  CodeAnnotation,
  CodeFileView,
  CodeLine,
  CodeViewResponse,
} from '@game-builder/shared';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { GitRepo } from '../store/git-repo';
import { isInside } from '../util/fs';
import { annotateLine, parseAiNotes, type AiNotes } from './annotate';
import { findLiterals, languageOf } from './literals';

/** File the AI writes next to the game to explain its last change (both languages). */
export const AI_NOTES_FILE = 'code-notes.json';

const MAX_FILES = 8;
const MAX_LINES_PER_FILE = 220;
const SHOWN_EXTENSIONS = /\.(m?js|json|html|css)$/i;
/** Files that are part of the game but not code the child should read. */
const HIDDEN_FILES = new Set([AI_NOTES_FILE, 'assets.json']);

interface ParsedFile {
  path: string;
  status: 'added' | 'modified';
  hunks: { lines: { type: CodeLine['type']; text: string; no: number | null }[] }[];
}

/** Parse the output of `git diff --unified=3 --no-renames` (paths inside game/ only). */
export function parseUnifiedDiff(diff: string): ParsedFile[] {
  const files: ParsedFile[] = [];
  let file: ParsedFile | null = null;
  let hunk: ParsedFile['hunks'][number] | null = null;
  let newNo = 0;
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      const m = /^diff --git a\/(.+) b\/(.+)$/.exec(raw);
      const full = m?.[2] ?? '';
      file = { path: full.replace(/^game\//, ''), status: 'modified', hunks: [] };
      files.push(file);
      hunk = null;
      continue;
    }
    if (!file) continue;
    if (!hunk) {
      if (raw.startsWith('new file mode')) file.status = 'added';
      const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
      if (h) {
        hunk = { lines: [] };
        file.hunks.push(hunk);
        newNo = Number(h[1]);
      }
      continue;
    }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (h) {
      hunk = { lines: [] };
      file.hunks.push(hunk);
      newNo = Number(h[1]);
      continue;
    }
    const mark = raw[0];
    if (mark === '+') hunk.lines.push({ type: 'add', text: raw.slice(1), no: newNo++ });
    else if (mark === '-') hunk.lines.push({ type: 'del', text: raw.slice(1), no: null });
    else if (mark === ' ') hunk.lines.push({ type: 'context', text: raw.slice(1), no: newNo++ });
    // "\ No newline at end of file" and blank trailing lines are ignored.
  }
  return files;
}

function isShownPath(path: string): boolean {
  if (!SHOWN_EXTENSIONS.test(path) || HIDDEN_FILES.has(path)) return false;
  const first = path.split('/')[0] ?? '';
  return (
    !['uploads', 'assets', 'node_modules'].includes(first) &&
    !path.split('/').some((p) => p.startsWith('.'))
  );
}

function annotation(
  path: string,
  line: CodeLine,
  notes: AiNotes,
  language: ReturnType<typeof languageOf>,
): CodeAnnotation | undefined {
  const aiNote = line.no ? notes.get(path)?.get(line.no) : undefined;
  if (aiNote) return { text: aiNote };
  if (language) return annotateLine(line.text, language);
  return undefined;
}

/**
 * Turn a parsed diff into the files shown to the child: at most 220 lines per file, added lines
 * annotated, and (when `withLiterals`) their editable values.
 */
function toFileViews(diff: string, notes: AiNotes, withLiterals: boolean): CodeFileView[] {
  const files: CodeFileView[] = [];
  for (const parsed of parseUnifiedDiff(diff)) {
    const language = languageOf(parsed.path);
    let budget = MAX_LINES_PER_FILE;
    let truncated = false;
    const hunks: CodeFileView['hunks'] = [];
    for (const h of parsed.hunks) {
      const lines: CodeLine[] = [];
      for (const l of h.lines) {
        if (budget <= 0) {
          truncated = true;
          break;
        }
        budget--;
        const line: CodeLine = { no: l.no, type: l.type, text: l.text };
        if (l.type === 'add') {
          const literals = withLiterals && language ? findLiterals(l.text, language) : [];
          if (literals.length) line.literals = literals;
          const note = annotation(parsed.path, line, notes, language);
          if (note) line.annotation = note;
        }
        lines.push(line);
      }
      if (lines.length) hunks.push({ lines });
      if (truncated) break;
    }
    if (hunks.length) files.push({ path: parsed.path, status: parsed.status, hunks, truncated });
  }
  return files;
}

/**
 * The code changed by the last AI step: files touched by that step, shown as they are now
 * (compared with the state before the step, so the child's own value edits appear in green too).
 */
export async function buildCodeView(repo: GitRepo): Promise<CodeViewResponse> {
  const steps = await repo.steps();
  const step = steps.find((s) => s.kind === 'ai') ?? null;
  if (!step) return { step: null, files: [] };

  let changed: string[];
  try {
    changed = await repo.changedFiles(step.id, 'game');
  } catch {
    return { step, files: [] };
  }
  const inGame = changed.map((p) => p.replace(/^game\//, ''));
  const notes = inGame.includes(AI_NOTES_FILE)
    ? parseAiNotes(await repo.readFileAt(step.id, `game/${AI_NOTES_FILE}`))
    : (new Map() as AiNotes);

  const shown = inGame.filter(isShownPath).sort(byImportance).slice(0, MAX_FILES);
  const diff = await repo.diffToWorktree(
    `${step.id}^`,
    shown.map((p) => `game/${p}`),
  );
  return { step, files: toFileViews(diff, notes, true) };
}

/**
 * What changed between two steps (advanced mode). `from` null means "before the first step".
 * Values are shown as they were at step `to`: no editable literals, the code view is the place
 * to change the current game.
 */
export async function buildStepDiff(
  repo: GitRepo,
  from: string | null,
  to: string,
): Promise<CodeFileView[]> {
  let changed: string[];
  try {
    changed = await repo.changedBetween(from, to, 'game');
  } catch {
    return [];
  }
  const inGame = changed.map((p) => p.replace(/^game\//, ''));
  const notes = inGame.includes(AI_NOTES_FILE)
    ? parseAiNotes(await repo.readFileAt(to, `game/${AI_NOTES_FILE}`))
    : (new Map() as AiNotes);
  const shown = inGame.filter(isShownPath).sort(byImportance).slice(0, MAX_FILES);
  const diff = await repo.diffBetween(
    from,
    to,
    shown.map((p) => `game/${p}`),
  );
  return toFileViews(diff, notes, false);
}

const MAX_FILE_BYTES = 200_000;
const MAX_LISTED_FILES = 200;

/** The code files of the game folder the child may read (same filter as the code view). */
export async function listGameFiles(gameDir: string): Promise<{ path: string; size: number }[]> {
  const out: { path: string; size: number }[] = [];
  const walk = async (rel: string): Promise<void> => {
    if (out.length >= MAX_LISTED_FILES) return;
    let entries;
    try {
      entries = await readdir(join(gameDir, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const path = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.name.startsWith('.')) continue;
      if (entry.isDirectory()) {
        if (!['uploads', 'assets', 'node_modules'].includes(path)) await walk(path);
      } else if (entry.isFile() && isShownPath(path)) {
        out.push({ path, size: (await stat(join(gameDir, path))).size });
      }
    }
  };
  await walk('');
  return out.sort((a, b) => byImportance(a.path, b.path));
}

/** Content of one code file of the game, cut when long. Null when the path is not a code file. */
export async function readGameFile(
  gameDir: string,
  path: string,
): Promise<{ path: string; content: string; truncated: boolean } | null> {
  const clean = path.replace(/\\/g, '/');
  if (
    clean.startsWith('/') ||
    clean.split('/').some((part) => part === '..' || part === '') ||
    !isShownPath(clean)
  ) {
    return null;
  }
  const full = join(gameDir, clean);
  if (!isInside(gameDir, full)) return null;
  try {
    const info = await stat(full);
    if (!info.isFile()) return null;
    const content = await readFile(full, 'utf8');
    const truncated = content.length > MAX_FILE_BYTES;
    return {
      path: clean,
      content: truncated ? content.slice(0, MAX_FILE_BYTES) : content,
      truncated,
    };
  } catch {
    return null;
  }
}

/** Game logic before markup, config last: the most instructive file comes first. */
function byImportance(a: string, b: string): number {
  const rank = (p: string) => (p.endsWith('.json') ? 2 : p.endsWith('.html') ? 1 : 0);
  return rank(a) - rank(b) || a.localeCompare(b);
}
