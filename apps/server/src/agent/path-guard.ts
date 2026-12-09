import { existsSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { isInside } from '../util/fs';
import {
  COPY_ASSET_TOOL,
  GET_ANIMATION_TOOL,
  LIST_THEMES_TOOL,
  SEARCH_ASSETS_TOOL,
  SEARCH_HEROES_TOOL,
  SET_HERO_TOOL,
  SET_THEME_TOOL,
  THEME_INFO_TOOL,
} from './asset-tools';
import { DIALOG_TOOLS } from './dialog-tools';

/** Built-in tools the AI may use. Everything else (Bash, web, sub-agents...) is refused. */
export const BUILTIN_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep'] as const;
/** Tools of every turn. The dialog tools (advanced mode) are added on top by the runner. */
export const BASE_ALLOWED_TOOLS = [
  ...BUILTIN_TOOLS,
  SEARCH_ASSETS_TOOL,
  GET_ANIMATION_TOOL,
  THEME_INFO_TOOL,
  COPY_ASSET_TOOL,
  SEARCH_HEROES_TOOL,
  SET_HERO_TOOL,
  LIST_THEMES_TOOL,
  SET_THEME_TOOL,
];
export const ALLOWED_TOOLS = [...BASE_ALLOWED_TOOLS, ...DIALOG_TOOLS];
/** Tools that change the game folder: refused while the child has not validated a change. */
export const MODIFYING_TOOLS = new Set<string>([
  'Write',
  'Edit',
  COPY_ASSET_TOOL,
  SET_HERO_TOOL,
  SET_THEME_TOOL,
]);
export const DISALLOWED_TOOLS = [
  'Bash',
  'BashOutput',
  'KillShell',
  'WebFetch',
  'WebSearch',
  'Task',
  'Agent',
  'NotebookEdit',
  'Skill',
];

const WRITE_TOOLS = new Set(['Write', 'Edit']);

/** Resolve symlinks of the deepest existing ancestor, so links cannot escape the game folder. */
function realish(path: string): string {
  let current = path;
  const suffix: string[] = [];
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) return path;
    suffix.unshift(current.slice(parent.length + 1));
    current = parent;
  }
  return resolve(realpathSync(current), ...suffix);
}

/** Shell-like expansions the Claude Code tools may apply to a path before using it. */
function hasExpansion(p: string): boolean {
  return p.startsWith('~') || /[$%`\0]/.test(p);
}

/** True when any segment is a dot-file or dot-folder (.git, .gitignore, .env...), relative to root. */
function touchesDotSegment(p: string): boolean {
  return p.split(/[\\/]/).some((seg) => seg.startsWith('.') && seg !== '.' && seg !== '..');
}

function str(input: unknown, key: string): string | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const v = (input as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : undefined;
}

/**
 * Decide whether a tool call stays inside the project's game folder. Returns null when allowed,
 * otherwise an English reason given back to the model.
 */
export function checkToolCall(toolName: string, input: unknown, gameDir: string): string | null {
  if (!ALLOWED_TOOLS.includes(toolName)) return `Tool ${toolName} is not available in this studio.`;
  if (toolName.startsWith('mcp__')) return null;

  const root = realish(resolve(gameDir));
  const inside = (p: string) => isInside(root, realish(resolve(gameDir, p)));
  // A hidden file or folder inside the game folder (.git, .gitignore, .gitattributes...) would let
  // the AI tamper with the history repository, so those are off limits.
  const hidden = (p: string) => {
    const abs = realish(resolve(gameDir, p));
    return isInside(root, abs) && touchesDotSegment(abs.slice(root.length + 1));
  };

  if (toolName === 'Read' || WRITE_TOOLS.has(toolName)) {
    const filePath = str(input, 'file_path');
    if (!filePath) return 'file_path is required.';
    if (hasExpansion(filePath)) return 'Use plain relative paths inside the game folder.';
    if (!inside(filePath)) return 'You can only work inside the game folder.';
    if (hidden(filePath))
      return 'Hidden files and folders (starting with a dot) are not available.';
    if (WRITE_TOOLS.has(toolName)) {
      const rel = realish(resolve(gameDir, filePath)).slice(root.length + 1);
      if (rel === 'uploads' || rel.startsWith('uploads/')) {
        return "Files in uploads/ are the child's drawings: they are read-only.";
      }
    }
    return null;
  }

  // Glob / Grep
  const path = str(input, 'path');
  if (path && hasExpansion(path)) return 'Use plain relative paths inside the game folder.';
  if (path && !inside(path)) return 'You can only search inside the game folder.';
  if (path && hidden(path))
    return 'Hidden files and folders (starting with a dot) are not available.';
  for (const key of ['pattern', 'glob']) {
    const pattern = toolName === 'Grep' && key === 'pattern' ? undefined : str(input, key);
    if (
      pattern &&
      (isAbsolute(pattern) ||
        hasExpansion(pattern) ||
        pattern.split(/[\\/]/).includes('..') ||
        touchesDotSegment(pattern))
    ) {
      return 'Search patterns must stay inside the game folder.';
    }
  }
  return null;
}
