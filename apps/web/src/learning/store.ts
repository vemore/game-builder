/**
 * Light progress tracking (GB-006): the words the child opened, a few counters and the badges
 * they unlock. Stored in the browser (`localStorage`), per install: no account, no grade, no
 * comparison. A small external store so every component (tooltip, pages, badges toast) reads the
 * same state through `useSyncExternalStore`.
 */

export const LEARNING_STORAGE_KEY = 'gb.learning';

export interface LearningCounters {
  /** Games generated from the wizard. */
  games: number;
  games3d: number;
  /** Turns of the companion that changed the game. */
  aiChanges: number;
  /** Values the child changed in the code view. */
  codeEdits: number;
  /** Times the "How is your game made" sheet was opened. */
  sheetViews: number;
}

export interface LearnedConcept {
  /** ISO date. */
  at: string;
  /** The 💡 paragraph the companion wrote. */
  text: string;
}

export interface LearningState {
  version: 1;
  /** Word id -> ISO date of the first time the child opened its explanation. */
  words: Record<string, string>;
  counters: LearningCounters;
  /** Newest first, capped. */
  concepts: LearnedConcept[];
  /** Badge id -> ISO date it was earned. */
  badges: Record<string, string>;
}

export type LearningEvent =
  | { type: 'word'; id: string }
  | { type: 'game'; dimension: '2d' | '3d' | null }
  | { type: 'aiChange' }
  | { type: 'codeEdit' }
  | { type: 'sheetView' }
  | { type: 'concept'; text: string };

export interface BadgeDef {
  id: string;
  emoji: string;
  /** True once the state satisfies the badge. */
  earned: (state: LearningState, totalWords: number) => boolean;
}

export const BADGES: readonly BadgeDef[] = [
  { id: 'first-word', emoji: '🔤', earned: (s) => Object.keys(s.words).length >= 1 },
  { id: 'ten-words', emoji: '📚', earned: (s) => Object.keys(s.words).length >= 10 },
  {
    id: 'all-words',
    emoji: '🎓',
    earned: (s, total) => total > 0 && Object.keys(s.words).length >= total,
  },
  { id: 'first-game', emoji: '🎮', earned: (s) => s.counters.games >= 1 },
  { id: 'first-3d', emoji: '🧊', earned: (s) => s.counters.games3d >= 1 },
  { id: 'first-ai-change', emoji: '✨', earned: (s) => s.counters.aiChanges >= 1 },
  { id: 'first-sheet', emoji: '🧩', earned: (s) => s.counters.sheetViews >= 1 },
  { id: 'first-code-edit', emoji: '🧑‍💻', earned: (s) => s.counters.codeEdits >= 1 },
  { id: 'five-concepts', emoji: '💡', earned: (s) => s.concepts.length >= 5 },
];

const MAX_CONCEPTS = 30;

export function emptyLearningState(): LearningState {
  return {
    version: 1,
    words: {},
    counters: { games: 0, games3d: 0, aiChanges: 0, codeEdits: 0, sheetViews: 0 },
    concepts: [],
    badges: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Tolerant parse of what is in storage: anything unexpected falls back to the empty state. */
export function parseLearningState(raw: string | null): LearningState {
  const state = emptyLearningState();
  if (!raw) return state;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return state;
  }
  if (!isRecord(data)) return state;
  const dates = (value: unknown): Record<string, string> =>
    isRecord(value)
      ? Object.fromEntries(
          Object.entries(value).filter((e): e is [string, string] => typeof e[1] === 'string'),
        )
      : {};
  state.words = dates(data.words);
  state.badges = dates(data.badges);
  if (isRecord(data.counters)) {
    for (const key of Object.keys(state.counters) as (keyof LearningCounters)[]) {
      const n = data.counters[key];
      if (typeof n === 'number' && Number.isFinite(n) && n >= 0)
        state.counters[key] = Math.floor(n);
    }
  }
  if (Array.isArray(data.concepts)) {
    state.concepts = data.concepts
      .filter(
        (c): c is LearnedConcept =>
          isRecord(c) && typeof c.at === 'string' && typeof c.text === 'string',
      )
      .slice(0, MAX_CONCEPTS);
  }
  return state;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export interface LearningStore {
  getState(): LearningState;
  subscribe(listener: () => void): () => void;
  /** Record something the child did. Returns the ids of the badges earned by this event. */
  record(event: LearningEvent, totalWords: number): string[];
  /** Be told of every new badge (used to show a "new badge" message). */
  onBadge(listener: (badgeId: string) => void): () => void;
  /** Forget everything (tests, and a possible "start again" button). */
  reset(): void;
}

export function createLearningStore(
  storage: StorageLike | null,
  now: () => Date = () => new Date(),
): LearningStore {
  const read = (): LearningState => {
    try {
      return parseLearningState(storage?.getItem(LEARNING_STORAGE_KEY) ?? null);
    } catch {
      return emptyLearningState();
    }
  };
  let state = read();
  const listeners = new Set<() => void>();
  const badgeListeners = new Set<(badgeId: string) => void>();

  const commit = (next: LearningState) => {
    state = next;
    try {
      storage?.setItem(LEARNING_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage full or blocked: the progress still lives for this session.
    }
    for (const l of listeners) l();
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onBadge(listener) {
      badgeListeners.add(listener);
      return () => badgeListeners.delete(listener);
    },
    record(event, totalWords) {
      const at = now().toISOString();
      const next: LearningState = {
        ...state,
        words: { ...state.words },
        counters: { ...state.counters },
        concepts: [...state.concepts],
        badges: { ...state.badges },
      };
      switch (event.type) {
        case 'word':
          if (next.words[event.id]) return [];
          next.words[event.id] = at;
          break;
        case 'game':
          next.counters.games++;
          if (event.dimension === '3d') next.counters.games3d++;
          break;
        case 'aiChange':
          next.counters.aiChanges++;
          break;
        case 'codeEdit':
          next.counters.codeEdits++;
          break;
        case 'sheetView':
          next.counters.sheetViews++;
          break;
        case 'concept': {
          const text = event.text.trim();
          if (!text || next.concepts.some((c) => c.text === text)) return [];
          next.concepts = [{ at, text }, ...next.concepts].slice(0, MAX_CONCEPTS);
          break;
        }
      }
      const earned: string[] = [];
      for (const badge of BADGES) {
        if (!next.badges[badge.id] && badge.earned(next, totalWords)) {
          next.badges[badge.id] = at;
          earned.push(badge.id);
        }
      }
      commit(next);
      for (const id of earned) for (const l of badgeListeners) l(id);
      return earned;
    },
    reset() {
      commit(emptyLearningState());
    },
  };
}

function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The store of this browser. */
export const learning = createLearningStore(browserStorage());
