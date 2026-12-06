import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../components/Toast';
import { useLocale } from '../i18n/useLocale';
import { loadGlossary, type Glossary } from './glossary';
import { GlossaryPopover } from './GlossaryPopover';
import { learning, type LearningEvent, type LearningState, type LearningStore } from './store';

interface OpenTerm {
  id: string;
  anchor: HTMLElement;
  /** True the first time the child opens this word. */
  isNew: boolean;
}

interface GlossaryContextValue {
  glossary: Glossary;
  /** Name of the game being edited: used in the examples of the definitions. */
  game: string | null;
  setGame: (name: string | null) => void;
  open: (id: string, anchor: HTMLElement) => void;
  close: () => void;
  record: (event: LearningEvent) => void;
  store: LearningStore;
}

const GlossaryContext = createContext<GlossaryContextValue | null>(null);

interface GlossaryProviderProps {
  children: ReactNode;
  /** Progress store (the browser's by default; tests pass their own). */
  store?: LearningStore;
}

/**
 * Holds the glossary of the current language, the one open tooltip and the progress store, and
 * shows a small message when the child earns a badge.
 */
export function GlossaryProvider({ children, store = learning }: GlossaryProviderProps) {
  const { t, i18n } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const glossary = useMemo(() => loadGlossary(i18n, locale), [i18n, locale]);
  const [game, setGame] = useState<string | null>(null);
  const [openTerm, setOpenTerm] = useState<OpenTerm | null>(null);
  const totalWords = glossary.terms.length;

  const record = useCallback(
    (event: LearningEvent) => {
      store.record(event, totalWords);
    },
    [store, totalWords],
  );

  const open = useCallback(
    (id: string, anchor: HTMLElement) => {
      const isNew = !store.getState().words[id];
      setOpenTerm({ id, anchor, isNew });
      store.record({ type: 'word', id }, totalWords);
    },
    [store, totalWords],
  );
  const close = useCallback(() => setOpenTerm(null), []);

  useEffect(
    () =>
      store.onBadge((id) => {
        toast.show(
          t('learn:badges.toast', {
            name: t(`learn:badges.items.${id}.name`, { defaultValue: id }),
          }),
          'success',
        );
      }),
    [store, toast, t],
  );

  const value = useMemo<GlossaryContextValue>(
    () => ({ glossary, game, setGame, open, close, record, store }),
    [glossary, game, open, close, record, store],
  );
  const term = openTerm ? glossary.byId.get(openTerm.id) : undefined;

  return (
    <GlossaryContext.Provider value={value}>
      {children}
      {openTerm && term && (
        <GlossaryPopover
          term={term}
          anchor={openTerm.anchor}
          isNew={openTerm.isNew}
          game={game}
          onClose={close}
        />
      )}
    </GlossaryContext.Provider>
  );
}

/** The glossary context, or null outside a provider (texts then stay plain). */
export function useGlossary(): GlossaryContextValue | null {
  return useContext(GlossaryContext);
}

/** Use the name of the current game in the examples of the definitions while mounted. */
export function useGlossaryGame(name: string | null): void {
  const ctx = useGlossary();
  const setGame = ctx?.setGame;
  useEffect(() => {
    setGame?.(name);
    return () => setGame?.(null);
  }, [setGame, name]);
}

/** Progress of the child (words, counters, badges, concepts), live. */
export function useLearning(): { state: LearningState; record: (event: LearningEvent) => void } {
  const ctx = useGlossary();
  const store = ctx?.store ?? learning;
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  const record = ctx?.record ?? ((event: LearningEvent) => void store.record(event, 0));
  return { state, record };
}
