import { describe, expect, it, vi } from 'vitest';
import {
  BADGES,
  LEARNING_STORAGE_KEY,
  createLearningStore,
  emptyLearningState,
  parseLearningState,
} from './store';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

describe('learning store', () => {
  it('records words once and earns the word badges', () => {
    const store = createLearningStore(null, () => new Date('2026-12-06T10:00:00Z'));
    expect(store.record({ type: 'word', id: 'asset' }, 26)).toEqual(['first-word']);
    expect(store.record({ type: 'word', id: 'asset' }, 26)).toEqual([]);
    for (let i = 0; i < 8; i++) store.record({ type: 'word', id: `w${i}` }, 26);
    expect(store.getState().badges['ten-words']).toBeUndefined();
    expect(store.record({ type: 'word', id: 'last' }, 26)).toEqual(['ten-words']);
    expect(Object.keys(store.getState().words)).toHaveLength(10);
    expect(store.getState().badges['first-word']).toBe('2026-12-06T10:00:00.000Z');
  });

  it('earns the game, 3D, companion, code and concept badges from events', () => {
    const store = createLearningStore(null);
    expect(store.record({ type: 'game', dimension: '2d' }, 26)).toEqual(['first-game']);
    expect(store.record({ type: 'game', dimension: '3d' }, 26)).toEqual(['first-3d']);
    expect(store.record({ type: 'aiChange' }, 26)).toEqual(['first-ai-change']);
    expect(store.record({ type: 'sheetView' }, 26)).toEqual(['first-sheet']);
    expect(store.record({ type: 'codeEdit' }, 26)).toEqual(['first-code-edit']);
    for (let i = 0; i < 4; i++) store.record({ type: 'concept', text: `💡 idea ${i}` }, 26);
    expect(store.record({ type: 'concept', text: '💡 idea 4' }, 26)).toEqual(['five-concepts']);
    // The same concept is not counted twice.
    store.record({ type: 'concept', text: '💡 idea 4' }, 26);
    expect(store.getState().concepts).toHaveLength(5);
    expect(BADGES.map((b) => b.id).sort()).toEqual(
      [
        'all-words',
        'first-3d',
        'first-ai-change',
        'first-code-edit',
        'first-game',
        'first-sheet',
        'first-word',
        'five-concepts',
        'ten-words',
      ].sort(),
    );
  });

  it('earns "all words" when every glossary word was opened', () => {
    const store = createLearningStore(null);
    store.record({ type: 'word', id: 'a' }, 2);
    expect(store.record({ type: 'word', id: 'b' }, 2)).toContain('all-words');
  });

  it('persists to storage, notifies listeners and survives corrupt data', () => {
    const storage = memoryStorage();
    const store = createLearningStore(storage);
    const listener = vi.fn();
    const onBadge = vi.fn();
    store.subscribe(listener);
    store.onBadge(onBadge);
    store.record({ type: 'word', id: 'sprite' }, 26);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(onBadge).toHaveBeenCalledWith('first-word');
    expect(JSON.parse(storage.data[LEARNING_STORAGE_KEY] ?? '{}').words).toHaveProperty('sprite');

    const reloaded = createLearningStore(storage);
    expect(Object.keys(reloaded.getState().words)).toEqual(['sprite']);

    expect(parseLearningState('{broken')).toEqual(emptyLearningState());
    expect(
      parseLearningState(JSON.stringify({ words: 3, counters: { games: -2, aiChanges: 'x' } })),
    ).toEqual(emptyLearningState());
    expect(createLearningStore(memoryStorage({ [LEARNING_STORAGE_KEY]: '[]' })).getState()).toEqual(
      emptyLearningState(),
    );
  });

  it('can be reset', () => {
    const store = createLearningStore(null);
    store.record({ type: 'game', dimension: '2d' }, 26);
    store.reset();
    expect(store.getState()).toEqual(emptyLearningState());
  });
});
