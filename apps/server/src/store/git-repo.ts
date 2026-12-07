import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { simpleGit, type SimpleGit } from 'simple-git';
import type { Step, StepKind, StepTitle } from '@game-builder/shared';

/**
 * Thin wrapper around the git repository of one project. Git vocabulary stays inside this file:
 * the rest of the server talks about "steps".
 *
 * Step metadata travels in commit message trailers:
 *
 *   <title text>
 *
 *   GB-Kind: slider
 *   GB-Title-Key: projects:step.slider
 *   GB-Title-Params: {"param":"Gravité"}
 *   GB-Restored-From: <sha>
 */

const TRAILER_KIND = 'GB-Kind';
const TRAILER_KEY = 'GB-Title-Key';
const TRAILER_PARAMS = 'GB-Title-Params';
const TRAILER_RESTORED = 'GB-Restored-From';
const TRAILER_FULL = 'GB-Title-Full';

/** Git's well-known empty tree: the state before the first step. */
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

const STEP_KINDS: readonly StepKind[] = ['wizard', 'slider', 'ai', 'restore', 'upload', 'code'];

/** Environment for git child processes: no user config, hooks or prompts leak in. */
const GIT_ENV: Record<string, string> = {
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  GIT_AUTHOR_NAME: 'Game Builder',
  GIT_AUTHOR_EMAIL: 'studio@game-builder.local',
  GIT_COMMITTER_NAME: 'Game Builder',
  GIT_COMMITTER_EMAIL: 'studio@game-builder.local',
};

function gitEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of ['PATH', 'HOME', 'LANG', 'TMPDIR', 'SYSTEMROOT']) {
    const v = process.env[key];
    if (v !== undefined) env[key] = v;
  }
  return { ...env, ...GIT_ENV };
}

export interface CommitInput {
  kind: StepKind;
  title: StepTitle;
  restoredFromId?: string;
}

/**
 * Delete every hidden file or folder inside the game tree, except the repository's own top-level
 * .git. The AI cannot create them (path guard), this is defence in depth: a nested repository, a
 * .gitignore or a .gitattributes would make history and restore diverge from the files on disk,
 * or run configured commands.
 */
async function removeHidden(dir: string, top = true): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.name.startsWith('.')) {
      if (top && entry.name === '.git') continue;
      await rm(full, { recursive: true, force: true });
    } else if (entry.isDirectory()) {
      await removeHidden(full, false);
    }
  }
}

export class GitRepo {
  private client: SimpleGit | null = null;

  constructor(readonly dir: string) {}

  /** Created lazily: simple-git refuses a folder that does not exist yet. */
  private get git(): SimpleGit {
    this.client ??= simpleGit({
      baseDir: this.dir,
      trimmed: false,
      unsafe: { allowUnsafeTemplateDir: true },
      allowEnvironment: Object.keys(GIT_ENV),
      allowConfig: ['core.hooksPath', 'commit.gpgsign'],
    }).env(gitEnv());
    return this.client;
  }

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    await this.git.raw(['init', '-q', '-b', 'main', '--template=']);
    await this.git.raw(['config', 'commit.gpgsign', 'false']);
    await this.git.raw(['config', 'core.hooksPath', '/dev/null']);
    await this.git.raw(['config', 'core.autocrlf', 'false']);
    await this.git.raw(['config', 'core.quotepath', 'false']);
  }

  /** True when the working tree differs from the last step (new, changed or deleted files). */
  async hasChanges(): Promise<boolean> {
    await removeHidden(this.dir);
    const out = await this.git.raw(['status', '--porcelain', '--untracked-files=all']);
    return out.trim().length > 0;
  }

  /** Stage everything and record a step. `allowEmpty` records it even without changes. */
  async commit(input: CommitInput, options: { allowEmpty?: boolean } = {}): Promise<Step> {
    await removeHidden(this.dir);
    await this.git.raw(['add', '-A']);
    const lines = [input.title.text.replace(/\s+/g, ' ').trim() || input.kind, ''];
    lines.push(`${TRAILER_KIND}: ${input.kind}`);
    if (input.title.key) lines.push(`${TRAILER_KEY}: ${input.title.key}`);
    if (input.title.params && Object.keys(input.title.params).length) {
      lines.push(`${TRAILER_PARAMS}: ${JSON.stringify(input.title.params)}`);
    }
    if (input.title.full) lines.push(`${TRAILER_FULL}: ${JSON.stringify(input.title.full)}`);
    if (input.restoredFromId) lines.push(`${TRAILER_RESTORED}: ${input.restoredFromId}`);
    const args = ['commit', '-q', '--no-verify', '-m', lines.join('\n')];
    if (options.allowEmpty) args.push('--allow-empty');
    await this.git.raw(args);
    const steps = await this.steps(1);
    const step = steps[0];
    if (!step) throw new Error('commit did not produce a step');
    return step;
  }

  /** Steps newest first (`limit` newest only when given). */
  async steps(limit?: number): Promise<Step[]> {
    let total: number;
    try {
      total = Number.parseInt((await this.git.raw(['rev-list', '--count', 'HEAD'])).trim(), 10);
    } catch {
      return []; // no commit yet
    }
    const args = ['log', '--format=%H%x1f%cI%x1f%B%x1e'];
    if (limit) args.push(`-n${limit}`);
    const out = await this.git.raw(args);
    const records = out
      .split('\x1e')
      .map((r) => r.replace(/^\n+/, ''))
      .filter((r) => r.trim());
    return records.map((record, i) => parseStep(record, total - i));
  }

  async stepExists(id: string): Promise<boolean> {
    try {
      const type = (await this.git.raw(['cat-file', '-t', id])).trim();
      return type === 'commit';
    } catch {
      return false;
    }
  }

  /** Full id of a step (accepts abbreviated ids). */
  async resolveStep(id: string): Promise<string | null> {
    if (!/^[0-9a-f]{7,64}$/.test(id)) return null;
    try {
      return (await this.git.raw(['rev-parse', '--verify', '-q', `${id}^{commit}`])).trim() || null;
    } catch {
      return null;
    }
  }

  /**
   * Make the working tree and index identical to step `id` (files added since are removed, files
   * deleted since come back). History is not touched: the caller commits a new step afterwards.
   */
  async checkoutTree(id: string): Promise<void> {
    await removeHidden(this.dir);
    await this.git.raw(['read-tree', '-u', '--reset', id]);
    await this.git.raw(['clean', '-ffdxq']);
    await removeHidden(this.dir);
  }

  /** Throw away uncommitted changes (back to the last step). */
  async discardChanges(): Promise<void> {
    await this.checkoutTree('HEAD');
  }

  /** Paths (relative to the repository) changed by step `id`, compared with the step before it. */
  async changedFiles(id: string, pathspec: string): Promise<string[]> {
    const out = await this.git.raw([
      'diff',
      '--name-only',
      '--no-renames',
      '--no-ext-diff',
      `${id}^`,
      id,
      '--',
      pathspec,
    ]);
    return out.split('\n').filter(Boolean);
  }

  /**
   * Paths changed between two steps (`from` null: since the very beginning, an empty tree). Used
   * to compare any two steps of the history.
   */
  async changedBetween(from: string | null, to: string, pathspec: string): Promise<string[]> {
    const out = await this.git.raw([
      'diff',
      '--name-only',
      '--no-renames',
      '--no-ext-diff',
      from ?? EMPTY_TREE,
      to,
      '--',
      pathspec,
    ]);
    return out.split('\n').filter(Boolean);
  }

  /** Unified diff (3 lines of context) between two steps for the given paths. */
  async diffBetween(from: string | null, to: string, paths: string[]): Promise<string> {
    if (paths.length === 0) return '';
    return this.git.raw([
      'diff',
      '--no-color',
      '--no-ext-diff',
      '--no-renames',
      '--unified=3',
      from ?? EMPTY_TREE,
      to,
      '--',
      ...paths,
    ]);
  }

  /**
   * Unified diff (3 lines of context) between step `base` and the working tree for the given
   * paths, in git's plain format. Used to show the code a step changed in its current state.
   */
  async diffToWorktree(base: string, paths: string[]): Promise<string> {
    if (paths.length === 0) return '';
    return this.git.raw([
      'diff',
      '--no-color',
      '--no-ext-diff',
      '--no-renames',
      '--unified=3',
      base,
      '--',
      ...paths,
    ]);
  }

  /** Content of a file at a given step, or null when absent. */
  async readFileAt(id: string, path: string): Promise<string | null> {
    try {
      return await this.git.raw(['show', `${id}:${path}`]);
    } catch {
      return null;
    }
  }
}

function parseStep(record: string, index: number): Step {
  const [sha = '', date = '', body = ''] = record.split('\x1f');
  const lines = body.replace(/\n+$/, '').split('\n');
  const trailers = new Map<string, string>();
  for (const line of lines) {
    const m = /^(GB-[A-Za-z-]+): (.*)$/.exec(line);
    if (m && m[1] && m[2] !== undefined) trailers.set(m[1], m[2]);
  }
  const text = (lines[0] ?? '').trim() || '…';
  const kindRaw = trailers.get(TRAILER_KIND) as StepKind | undefined;
  const kind: StepKind = kindRaw && STEP_KINDS.includes(kindRaw) ? kindRaw : 'ai';
  const title: StepTitle = { text: text.slice(0, 200) };
  const key = trailers.get(TRAILER_KEY);
  if (key) title.key = key;
  const params = trailers.get(TRAILER_PARAMS);
  if (params) {
    try {
      title.params = JSON.parse(params) as StepTitle['params'];
    } catch {
      // ignore malformed params
    }
  }
  const full = trailers.get(TRAILER_FULL);
  if (full) {
    try {
      const parsed: unknown = JSON.parse(full);
      if (typeof parsed === 'string' && parsed.trim()) title.full = parsed.slice(0, 1000);
    } catch {
      // ignore a malformed full title
    }
  }
  const restored = trailers.get(TRAILER_RESTORED);
  return {
    id: sha.trim(),
    index,
    title,
    kind,
    createdAt: new Date(date.trim()).toISOString(),
    ...(restored && { restoredFromId: restored }),
  };
}
