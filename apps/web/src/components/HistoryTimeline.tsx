import type { Step } from '@game-builder/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../i18n/useLocale';
import { formatRelative } from '../utils/time';
import { GlossaryText } from '../learning';
import { ConfirmDialog } from './Modal';

const KIND_EMOJI: Record<Step['kind'], string> = {
  wizard: '🧭',
  slider: '🎚️',
  ai: '✨',
  restore: '⏪',
  upload: '🖼️',
  code: '🧑‍💻',
};

interface HistoryTimelineProps {
  /** Newest first. */
  steps: Step[];
  busy?: boolean;
  onRestore: (step: Step) => Promise<void> | void;
  /** A step to open and scroll to (chosen from the chat). `n` changes on each request. */
  highlight?: { stepId: string; n: number } | null;
  /** Advanced mode: show the files changed by a step. */
  onShowChanges?: (step: Step) => void;
}

/** Child-friendly title: re-rendered in the UI language when the step carries an i18n key. */
export function useStepTitle() {
  const { t, i18n } = useTranslation();
  return (step: Step): string => {
    const { key, params, text } = step.title;
    // Older steps stored an empty choice as "-": show a readable title instead.
    if (key === 'projects:step.wizard' && (!params?.choice || params.choice === '-')) {
      return t('projects:step.wizardNone');
    }
    if (key && i18n.exists(key)) return t(key, params ?? {});
    return text;
  };
}

export function HistoryTimeline({
  steps,
  busy,
  onRestore,
  highlight,
  onShowChanges,
}: HistoryTimelineProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const titleOf = useStepTitle();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Step | null>(null);

  const newestId = steps[0]?.id;
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!highlight) return;
    setSelectedId(highlight.stepId);
    // After the panel is shown again: bring the step into view.
    const timer = setTimeout(() => {
      list.current
        ?.querySelector(`[data-step-id="${highlight.stepId}"]`)
        ?.scrollIntoView?.({ block: 'center' });
    }, 0);
    return () => clearTimeout(timer);
  }, [highlight]);

  return (
    <div className="history">
      <p className="muted">{t('studio:history.intro')}</p>
      {steps.length === 0 && <p className="empty">{t('studio:history.empty')}</p>}
      <ol className="timeline" ref={list}>
        {steps.map((step) => {
          const selected = step.id === selectedId;
          const isCurrent = step.id === newestId;
          return (
            <li
              key={step.id}
              data-step-id={step.id}
              className={`timeline__item${selected ? ' is-selected' : ''}`}
            >
              <button
                type="button"
                className="timeline__btn"
                aria-expanded={selected}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => setSelectedId(selected ? null : step.id)}
              >
                <span className="timeline__node" aria-hidden="true">
                  {KIND_EMOJI[step.kind]}
                </span>
                <span className="timeline__text">
                  <span className="timeline__title">
                    <GlossaryText
                      nested
                      text={t('studio:history.step', { index: step.index, title: titleOf(step) })}
                    />
                  </span>
                  <span className="timeline__meta">
                    {isCurrent ? (
                      <span className="chip chip--mint">{t('studio:history.now')}</span>
                    ) : (
                      <span className="chip">{t(`studio:history.kind.${step.kind}`)}</span>
                    )}
                    <time dateTime={step.createdAt}>{formatRelative(step.createdAt, locale)}</time>
                  </span>
                </span>
              </button>
              {selected && (step.title.full || !isCurrent || onShowChanges) && (
                <div className="timeline__detail">
                  {step.title.full && !step.title.key && (
                    <p className="timeline__full">{step.title.full}</p>
                  )}
                  {!isCurrent && (
                    <button
                      type="button"
                      className="btn btn--small btn--primary"
                      disabled={busy}
                      onClick={() => setConfirming(step)}
                    >
                      ⏪ {t('studio:history.restore')}
                    </button>
                  )}
                  {onShowChanges && (
                    <button
                      type="button"
                      className="btn btn--small"
                      onClick={() => onShowChanges(step)}
                    >
                      🔀 {t('studio:history.showChanges')}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {confirming && (
        <ConfirmDialog
          title={t('studio:history.restoreTitle')}
          message={t('studio:history.restoreConfirm', { index: confirming.index })}
          confirmLabel={t('studio:history.restore')}
          busy={busy}
          onCancel={() => setConfirming(null)}
          onConfirm={() => {
            const step = confirming;
            setConfirming(null);
            setSelectedId(null);
            void onRestore(step);
          }}
        />
      )}
    </div>
  );
}
