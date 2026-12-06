import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../i18n/useLocale';
import { listFacts, pickFact, type Fact, type FactContext } from './facts';
import { GlossaryText } from './GlossaryText';

interface UseDidYouKnowOptions {
  /** Show another fact every `rotateMs` milliseconds (0 or undefined: keep the first one). */
  rotateMs?: number;
  random?: () => number;
}

/** A fact for a context, changing when the context or the language changes (and on `next`). */
export function useDidYouKnow(
  context: FactContext,
  options: UseDidYouKnowOptions = {},
): { fact: Fact | null; next: () => void } {
  const { i18n } = useTranslation();
  const locale = useLocale();
  const contextKey = JSON.stringify(context);
  const facts = useMemo(
    () => listFacts(i18n, locale, JSON.parse(contextKey) as FactContext),
    [i18n, locale, contextKey],
  );
  const randomRef = useRef(options.random);
  randomRef.current = options.random;
  const [fact, setFact] = useState<Fact | null>(() =>
    pickFact(facts, { ...(options.random && { random: options.random }) }),
  );
  const lastId = useRef<string | null>(fact?.id ?? null);

  const next = useCallback(() => {
    const picked = pickFact(facts, {
      exclude: lastId.current ? [lastId.current] : [],
      ...(randomRef.current && { random: randomRef.current }),
    });
    lastId.current = picked?.id ?? null;
    setFact(picked);
  }, [facts]);

  // New context or language: pick again.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    next();
  }, [next]);

  const { rotateMs } = options;
  useEffect(() => {
    if (!rotateMs) return;
    const timer = window.setInterval(next, rotateMs);
    return () => window.clearInterval(timer);
  }, [rotateMs, next]);

  return { fact, next };
}

interface DidYouKnowProps extends UseDidYouKnowOptions {
  context: FactContext;
  /** Show the "another one" button. */
  canSkip?: boolean;
  className?: string;
}

/** The "Le sais-tu ?" card. Renders nothing when the context has no fact. */
export function DidYouKnow({ context, canSkip = true, className, ...options }: DidYouKnowProps) {
  const { t } = useTranslation();
  const { fact, next } = useDidYouKnow(context, options);
  if (!fact) return null;
  return (
    <aside
      className={`did-you-know${className ? ` ${className}` : ''}`}
      aria-label={t('learn:facts.title')}
    >
      <span className="did-you-know__icon" aria-hidden="true">
        💡
      </span>
      <div className="did-you-know__body">
        <strong className="did-you-know__title">{t('learn:facts.title')}</strong>
        <p className="did-you-know__text">
          <GlossaryText text={fact.text} />
        </p>
      </div>
      {canSkip && (
        <button type="button" className="btn btn--small btn--ghost" onClick={next}>
          {t('learn:facts.another')}
        </button>
      )}
    </aside>
  );
}
