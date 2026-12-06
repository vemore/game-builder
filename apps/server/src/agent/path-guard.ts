import { existsSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { isInside } from '../util/fs';
import { COPY_ASSET_TOOL, SEARCH_ASSETS_TOOL } from './asset-tools';

/** Built-in tools the AI may use. Everything else (Bash, web, sub-agents...) is refused. */
export const BUILTIN_TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep'] as const;
export const ALLOWED_TOOLS = [...BUILTIN_TOOLS, SEARCH_ASSETS_TOOL, COPY_ASSET_TOOL];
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

  if (toolName === 'Read' || WRITE_TOOLS.has(toolName)) {
    const filePath = str(input, 'file_path');
    if (!filePath) return 'file_path is required.';
    if (!inside(filePath)) return 'You can only work inside the game folder.';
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
  if (path && !inside(path)) return 'You can only search inside the game folder.';
  for (const key of ['pattern', 'glob']) {
    const pattern = toolName === 'Grep' && key === 'pattern' ? undefined : str(input, key);
    if (pattern && (isAbsolute(pattern) || pattern.split(/[\\/]/).includes('..'))) {
      return 'Search patterns must stay inside the game folder.';
    }
  }
  return null;
}
