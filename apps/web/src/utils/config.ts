import type { GameConfig, GameConfigValues } from '@game-builder/shared';

/** Return a copy of `config` with `values` set as live values (no clamping: used for optimistic UI). */
export function withValues(config: GameConfig, values: GameConfigValues): GameConfig {
  return {
    ...config,
    params: config.params.map((p) =>
      p.key in values ? ({ ...p, value: values[p.key] } as typeof p) : p,
    ),
  };
}

/** Values of every parameter reset to its template default. */
export function defaultValues(config: GameConfig): GameConfigValues {
  return Object.fromEntries(config.params.map((p) => [p.key, p.default]));
}

/** Group params in first-seen order. */
export function groupParams<T extends { group: string }>(params: readonly T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const p of params) {
    const list = groups.get(p.group) ?? [];
    list.push(p);
    groups.set(p.group, list);
  }
  return [...groups.entries()];
}
