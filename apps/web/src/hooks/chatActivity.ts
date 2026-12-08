import type { ChatEvent } from '@game-builder/shared';

/**
 * Progress of an AI turn as the child sees it (GB-004). Built from the SSE events only: there is
 * no percentage, because the total duration is unknown; the bar shows the phase, which only ever
 * moves forward during a turn.
 */

export const PROGRESS_STEPS = ['understand', 'imagine', 'write', 'verify', 'save'] as const;
export type ProgressStep = (typeof PROGRESS_STEPS)[number];

/** What a log line talks about (a kid-friendly name for a file), see `describeFile`. */
export const LOG_TARGETS = [
  'config',
  'assets',
  'page',
  'notes',
  'texts',
  'hero',
  'enemies',
  'customers',
  'world',
  'ui',
  'sounds',
  'scene',
  'media',
  'other',
] as const;
export type LogTarget = (typeof LOG_TARGETS)[number];

export const LOG_KINDS = [
  'read',
  'edit',
  'write',
  'find',
  'search',
  'copy',
  'hero',
  'other',
  'writing',
  'validating',
  'committing',
] as const;
export type LogKind = (typeof LOG_KINDS)[number];

export interface ActivityLogEntry {
  id: number;
  kind: LogKind;
  /** Set for the file tools (read / edit / write). */
  target?: LogTarget;
  /** Milliseconds since the start of the turn. */
  at: number;
}

export interface ChatActivity {
  phase: 'queued' | 'thinking' | 'writing' | 'validating' | 'committing' | null;
  tool: { name: string; path?: string } | null;
  /** Current progress step (monotonic during a turn); null when no turn runs. */
  step: ProgressStep | null;
  /** `Date.now()` at the start of the turn; null when no turn runs. */
  startedAt: number | null;
  /** Plain-language activity log of the turn, oldest first. */
  log: ActivityLogEntry[];
}

export const IDLE_ACTIVITY: ChatActivity = {
  phase: null,
  tool: null,
  step: null,
  startedAt: null,
  log: [],
};

export function startActivity(now: number): ChatActivity {
  return { ...IDLE_ACTIVITY, step: 'understand', startedAt: now };
}

const MAX_LOG = 60;

/** Kind of a tool by its name (Read, Edit, Write, Glob, Grep, search_assets, copy_asset, search_heroes, set_hero). */
export function toolKindOf(name: string): LogKind {
  switch (name.toLowerCase()) {
    case 'read':
      return 'read';
    case 'edit':
    case 'multiedit':
      return 'edit';
    case 'write':
      return 'write';
    case 'glob':
    case 'grep':
      return 'find';
    case 'search_assets':
      return 'search';
    case 'copy_asset':
      return 'copy';
    case 'search_heroes':
    case 'set_hero':
      return 'hero';
    default:
      return 'other';
  }
}

const FILE_RULES: [RegExp, LogTarget][] = [
  [/(hero|player|joueur|perso)/, 'hero'],
  [/(enem|monster|ennem|boss|bat|zombie|ghost)/, 'enemies'],
  [/(customer|client|npc|visitor)/, 'customers'],
  [/(world|level|map|terrain|tile|decor|background|room)/, 'world'],
  [/(^|[^a-z])(hud|ui|score|menu|lives|hearts)/, 'ui'],
  [/(sound|audio|music|sfx)/, 'sounds'],
  [/(main|scene|game|boot|play|index)/, 'scene'],
];

/** Kid-friendly name of a file of the game, from its path inside game/. */
export function describeFile(path: string | undefined): LogTarget {
  if (!path) return 'other';
  const lower = path.toLowerCase();
  if (lower.startsWith('uploads/') || lower.startsWith('assets/')) return 'media';
  const base = lower.split('/').pop() ?? lower;
  if (base === 'game.config.json') return 'config';
  if (base === 'assets.json') return 'assets';
  if (base === 'index.html') return 'page';
  if (base === 'code-notes.json') return 'notes';
  if (base === 'strings.js') return 'texts';
  return FILE_RULES.find(([re]) => re.test(base))?.[1] ?? 'other';
}

function later(a: ProgressStep | null, b: ProgressStep): ProgressStep {
  return a && PROGRESS_STEPS.indexOf(a) >= PROGRESS_STEPS.indexOf(b) ? a : b;
}

function pushLog(
  activity: ChatActivity,
  entry: Omit<ActivityLogEntry, 'id' | 'at'>,
  now: number,
): ActivityLogEntry[] {
  const last = activity.log.at(-1);
  if (last && last.kind === entry.kind && last.target === entry.target) return activity.log;
  const next: ActivityLogEntry = {
    ...entry,
    id: (last?.id ?? 0) + 1,
    at: Math.max(0, now - (activity.startedAt ?? now)),
  };
  return [...activity.log, next].slice(-MAX_LOG);
}

/** Fold one SSE event into the activity (pure: `now` is a `Date.now()` value). */
export function applyChatEvent(
  activity: ChatActivity,
  event: ChatEvent,
  now: number,
): ChatActivity {
  switch (event.type) {
    case 'text':
      return { ...activity, step: later(activity.step, 'imagine') };
    case 'tool': {
      const kind = toolKindOf(event.name);
      if (event.phase === 'end') {
        const reading = kind === 'read' || kind === 'find' || kind === 'search';
        return {
          ...activity,
          tool: null,
          step: reading ? later(activity.step, 'imagine') : activity.step,
        };
      }
      const writing = kind === 'edit' || kind === 'write';
      const target = kind === 'read' || writing ? describeFile(event.path) : undefined;
      return {
        ...activity,
        tool: { name: event.name, ...(event.path ? { path: event.path } : {}) },
        step: writing ? later(activity.step, 'write') : later(activity.step, 'understand'),
        log: pushLog(activity, { kind, ...(target && { target }) }, now),
      };
    }
    case 'status': {
      const base = { ...activity, phase: event.phase };
      switch (event.phase) {
        case 'writing':
          return {
            ...base,
            step: later(activity.step, 'write'),
            log: pushLog(activity, { kind: 'writing' }, now),
          };
        case 'validating':
          return {
            ...base,
            step: later(activity.step, 'verify'),
            log: pushLog(activity, { kind: 'validating' }, now),
          };
        case 'committing':
          return {
            ...base,
            step: later(activity.step, 'save'),
            log: pushLog(activity, { kind: 'committing' }, now),
          };
        default:
          return { ...base, step: later(activity.step, 'understand') };
      }
    }
    default:
      return activity;
  }
}
