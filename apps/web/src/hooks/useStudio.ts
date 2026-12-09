import type { GameConfig, GameConfigValues, Project, Step } from '@game-builder/shared';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { isApiError } from '../api/errors';
import { withValues } from '../utils/config';

export type StudioLoad =
  | { state: 'loading' }
  | { state: 'not_found' }
  | { state: 'error'; messageKey: string }
  | { state: 'ready' };

export interface StudioData {
  load: StudioLoad;
  project: Project | null;
  /** Null until the game has been generated from the wizard answers. */
  config: GameConfig | null;
  /** Newest first. */
  steps: Step[];
  setProject: (project: Project) => void;
  setConfig: (config: GameConfig | null) => void;
  /** Optimistic local update of slider values. */
  patchValues: (values: GameConfigValues) => void;
  /** Reload the timeline; returns the fresh list (undefined when it could not be loaded). */
  refreshSteps: () => Promise<Step[] | undefined>;
  refreshConfig: () => Promise<GameConfig | null>;
  reload: () => void;
}

/** Loads and holds everything the studio needs about one project. */
export function useStudio(projectId: string | undefined): StudioData {
  const [load, setLoad] = useState<StudioLoad>({ state: 'loading' });
  const [project, setProject] = useState<Project | null>(null);
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!projectId) {
      setLoad({ state: 'not_found' });
      return;
    }
    let cancelled = false;
    setLoad({ state: 'loading' });
    (async () => {
      try {
        const loaded = await api.getProject(projectId);
        const [loadedConfig, loadedSteps] = await Promise.all([
          // No game yet (rules not chosen): the config does not exist, do not ask (GB-102).
          loaded.wizard.rules === undefined
            ? Promise.resolve(null)
            : api.getConfig(projectId).catch((e: unknown) => {
                if (isApiError(e) && e.code === 'not_found') return null;
                throw e;
              }),
          api.history(projectId).catch(() => [] as Step[]),
        ]);
        if (cancelled) return;
        setProject(loaded);
        setConfig(loadedConfig);
        setSteps(loadedSteps);
        setLoad({ state: 'ready' });
      } catch (e) {
        if (cancelled) return;
        if (isApiError(e) && e.code === 'not_found') setLoad({ state: 'not_found' });
        else
          setLoad({ state: 'error', messageKey: isApiError(e) ? e.messageKey : 'errors:internal' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, attempt]);

  const refreshSteps = useCallback(async () => {
    if (!projectId) return undefined;
    try {
      const fresh = await api.history(projectId);
      setSteps(fresh);
      return fresh;
    } catch {
      // Keep the previous timeline.
      return undefined;
    }
  }, [projectId]);

  const refreshConfig = useCallback(async () => {
    if (!projectId) return null;
    try {
      const fresh = await api.getConfig(projectId);
      setConfig(fresh);
      return fresh;
    } catch {
      return null;
    }
  }, [projectId]);

  const patchValues = useCallback((values: GameConfigValues) => {
    setConfig((c) => (c ? withValues(c, values) : c));
  }, []);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    load,
    project,
    config,
    steps,
    setProject,
    setConfig,
    patchValues,
    refreshSteps,
    refreshConfig,
    reload,
  };
}
