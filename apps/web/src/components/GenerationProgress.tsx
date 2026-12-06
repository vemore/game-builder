import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PROGRESS_STEPS, type ActivityLogEntry, type ChatActivity } from '../hooks/chatActivity';
import { DidYouKnow, GlossaryText, factActivityOf } from '../learning';

interface GenerationProgressProps {
  activity: ChatActivity;
  /** The AI is paused by the quota guard: the request waits. */
  quotaPaused: boolean;
  onStop: () => void;
}

/** `m:ss` from a duration in milliseconds. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Elapsed milliseconds since `startedAt`, refreshed every second. */
export function useElapsed(startedAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return startedAt === null ? 0 : Math.max(0, now - startedAt);
}

/** One plain-language sentence for a log entry (every part comes from i18n). */
function useEntryText(): (entry: ActivityLogEntry) => string {
  const { t } = useTranslation();
  return (entry) =>
    entry.target
      ? t(`studio:progress.log.${entry.kind}`, {
          what: t(`studio:progress.target.${entry.target}`),
        })
      : t(`studio:progress.log.${entry.kind}`);
}

/**
 * What the companion is doing while it builds the game: phase bar, elapsed time, last action in
 * plain words, expandable activity log, a "Le sais-tu ?" card and a visible Stop button.
 * No percentage: the total duration is unknown.
 */
export function GenerationProgress({ activity, quotaPaused, onStop }: GenerationProgressProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const elapsed = useElapsed(activity.startedAt);
  const entryText = useEntryText();
  const current = Math.max(0, activity.step ? PROGRESS_STEPS.indexOf(activity.step) : 0);
  const last = activity.log.at(-1);

  return (
    <section className="progress" aria-label={t('studio:progress.title')}>
      <header className="progress__head">
        <strong className="progress__title">{t('studio:progress.title')}</strong>
        <span
          className="progress__time"
          role="timer"
          aria-label={t('studio:progress.elapsedLabel')}
        >
          {formatElapsed(elapsed)}
        </span>
        <button type="button" className="btn btn--danger progress__stop" onClick={onStop}>
          <span aria-hidden="true">⏹</span> {t('studio:progress.stop')}
        </button>
      </header>

      <ol className="progress__steps" aria-label={t('studio:progress.stepsLabel')}>
        {PROGRESS_STEPS.map((step, i) => {
          const state = i < current ? 'done' : i === current ? 'current' : 'todo';
          return (
            <li
              key={step}
              className={`progress__step progress__step--${state}`}
              {...(state === 'current' ? { 'aria-current': 'step' as const } : {})}
            >
              <span className="progress__dot" aria-hidden="true">
                {state === 'done' ? '✓' : i + 1}
              </span>
              <span className="progress__label">{t(`studio:progress.steps.${step}`)}</span>
            </li>
          );
        })}
      </ol>

      <p className="progress__last" role="status" aria-live="polite">
        <span className="activity__dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>
          {quotaPaused ? (
            t('studio:chat.waitingQuota')
          ) : last ? (
            <GlossaryText text={entryText(last)} />
          ) : (
            t('studio:progress.starting')
          )}
        </span>
      </p>

      <button
        type="button"
        className="progress__toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? t('studio:progress.hideLog') : t('studio:progress.showLog')}
      </button>
      {open && (
        <ol className="progress__log" aria-label={t('studio:progress.logLabel')}>
          {activity.log.length === 0 && <li>{t('studio:progress.starting')}</li>}
          {activity.log.map((entry) => (
            <li key={entry.id}>
              <span className="progress__log-time">{formatElapsed(entry.at)}</span>{' '}
              <GlossaryText text={entryText(entry)} />
            </li>
          ))}
        </ol>
      )}

      <DidYouKnow context={{ activity: factActivityOf(activity) }} rotateMs={20000} />

      <p className="progress__hint">
        <GlossaryText text={t('studio:progress.stopHint')} />
      </p>
      <p className="progress__hint">{t('studio:progress.playHint')}</p>
    </section>
  );
}
