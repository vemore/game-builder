import {
  readIdeaAnswers,
  type CustomRule,
  type IdeaAnswer,
  type IdeaQuestion,
  type Locale,
  type Project,
} from '@game-builder/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { isApiError } from '../api/errors';
import { useQuota } from '../hooks/useQuota';
import { useLocale } from '../i18n/useLocale';
import { GlossaryText } from '../learning';
import { formatResumeTime } from '../utils/time';
import { Spinner } from './Spinner';

/** What happened to one AI call about the idea ("Autre idée", GB-003). */
type IdeaCall<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  | { state: 'paused' }
  | { state: 'unavailable' }
  | { state: 'failed' };

/**
 * Run an AI call about the idea. While the quota guard pauses the AI, the call is tried again by
 * itself when the companion comes back (the child can also retry by hand).
 */
function useIdeaCall<T>(fetcher: (locale: Locale, refresh: boolean) => Promise<T>): {
  call: IdeaCall<T>;
  retry: (refresh?: boolean) => void;
  resumeAt: string | null;
} {
  const locale = useLocale();
  const quota = useQuota();
  const [call, setCall] = useState<IdeaCall<T>>({ state: 'loading' });
  const [attempt, setAttempt] = useState({ n: 0, refresh: false });
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  // The locale is read once per attempt: switching language does not re-ask the AI.
  const localeRef = useRef(locale);
  localeRef.current = locale;

  useEffect(() => {
    let cancelled = false;
    setCall({ state: 'loading' });
    fetcherRef
      .current(localeRef.current, attempt.refresh)
      .then((data) => {
        if (!cancelled) setCall({ state: 'ready', data });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (isApiError(e) && e.code === 'quota_paused') setCall({ state: 'paused' });
        else if (isApiError(e) && e.messageKey === 'errors:agent_unavailable')
          setCall({ state: 'unavailable' });
        else setCall({ state: 'failed' });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback((refresh = false) => setAttempt((a) => ({ n: a.n + 1, refresh })), []);

  // The companion is back: try again without the child doing anything.
  const available = quota.status?.available ?? null;
  useEffect(() => {
    if (call.state === 'paused' && available) retry();
  }, [available, call.state, retry]);

  return { call, retry, resumeAt: quota.status?.resumeAt ?? null };
}

/** Loading, resting companion, missing credentials or failure: never a silent fallback game. */
function CallStatus({
  call,
  loadingKey,
  failedKey,
  resumeAt,
  onRetry,
}: {
  call: IdeaCall<unknown>;
  loadingKey: string;
  failedKey: string;
  resumeAt: string | null;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (call.state === 'loading') {
    return (
      <div className="idea__status">
        <Spinner label={t(loadingKey)} />
      </div>
    );
  }
  if (call.state === 'ready') return null;
  const text =
    call.state === 'paused'
      ? resumeAt
        ? t('wizard:ui.idea.paused', { time: formatResumeTime(new Date(resumeAt), locale) })
        : t('wizard:ui.idea.pausedNoTime')
      : call.state === 'unavailable'
        ? t('wizard:ui.idea.unavailable')
        : t(failedKey);
  return (
    <div
      className={`idea__status idea__status--${call.state}`}
      role={call.state === 'failed' ? 'alert' : 'status'}
    >
      <p>
        {call.state === 'paused' && <span aria-hidden="true">😴 </span>}
        <GlossaryText text={text} />
      </p>
      <button type="button" className="btn" onClick={onRetry}>
        {t('wizard:ui.idea.retry')}
      </button>
    </div>
  );
}

interface IdeaQuestionsProps {
  project: Project;
  disabled: boolean;
  onProjectChange: (project: Project) => void;
  onAnswered: (answers: IdeaAnswer[]) => void;
}

/** The AI asks 2 or 3 questions about the idea; buttons or a free answer for each. */
export function IdeaQuestions({
  project,
  disabled,
  onProjectChange,
  onAnswered,
}: IdeaQuestionsProps) {
  const { t } = useTranslation();
  const onChange = useRef(onProjectChange);
  onChange.current = onProjectChange;
  const fetcher = useCallback(
    async (locale: Locale, refresh: boolean) => {
      const res = await api.ideaQuestions(project.id, { locale, ...(refresh && { refresh }) });
      onChange.current(res.project);
      return res.questions;
    },
    [project.id],
  );
  const { call, retry, resumeAt } = useIdeaCall<IdeaQuestion[]>(fetcher);
  const [given, setGiven] = useState<Record<string, string>>(() =>
    Object.fromEntries(readIdeaAnswers(project.wizard).map((a) => [a.question, a.answer])),
  );

  if (call.state !== 'ready') {
    return (
      <CallStatus
        call={call}
        loadingKey="wizard:ui.idea.loading"
        failedKey="wizard:ui.idea.failed"
        resumeAt={resumeAt}
        onRetry={() => retry()}
      />
    );
  }
  const questions = call.data;
  const complete = questions.every((q) => given[q.text]?.trim());
  const answerOf = (q: IdeaQuestion) => given[q.text] ?? '';
  const set = (q: IdeaQuestion, value: string) => setGiven((g) => ({ ...g, [q.text]: value }));

  return (
    <div className="idea">
      {questions.map((q, i) => {
        const free = !q.choices.includes(answerOf(q));
        return (
          <fieldset key={q.id} className="idea__question">
            <legend>
              <span className="idea__index">{t('wizard:ui.idea.question', { index: i + 1 })}</span>{' '}
              <GlossaryText text={q.text} />
            </legend>
            <div className="idea__choices" role="radiogroup" aria-label={q.text}>
              {q.choices.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={answerOf(q) === c}
                  className={`chip-btn${answerOf(q) === c ? ' is-selected' : ''}`}
                  disabled={disabled}
                  onClick={() => set(q, c)}
                >
                  <GlossaryText nested text={c} />
                </button>
              ))}
            </div>
            <label className="idea__free">
              <span>{t('wizard:ui.idea.freeLabel')}</span>
              <input
                type="text"
                maxLength={300}
                value={free ? answerOf(q) : ''}
                placeholder={t('wizard:ui.idea.freePlaceholder')}
                disabled={disabled}
                onChange={(e) => set(q, e.target.value)}
              />
            </label>
          </fieldset>
        );
      })}
      <div className="row">
        <button
          type="button"
          className="btn btn--primary"
          disabled={disabled || !complete}
          onClick={() =>
            onAnswered(questions.map((q) => ({ question: q.text, answer: answerOf(q).trim() })))
          }
        >
          {t('wizard:ui.idea.continue')} →
        </button>
        <button
          type="button"
          className="btn btn--ghost"
          disabled={disabled}
          onClick={() => retry(true)}
        >
          {t('wizard:ui.idea.other')}
        </button>
      </div>
    </div>
  );
}

interface CustomRulesProps {
  project: Project;
  disabled: boolean;
  onProjectChange: (project: Project) => void;
  /** Called once the rules are known (the wizard ticks them all when nothing was saved). */
  onLoaded: (rules: CustomRule[]) => void;
  children: (rules: CustomRule[]) => React.ReactNode;
}

/** The AI proposes rules made for the idea; the wizard shows them as checkable cards. */
export function CustomRules({
  project,
  disabled,
  onProjectChange,
  onLoaded,
  children,
}: CustomRulesProps) {
  const { t } = useTranslation();
  const onChange = useRef(onProjectChange);
  onChange.current = onProjectChange;
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  const fetcher = useCallback(
    async (locale: Locale, refresh: boolean) => {
      const res = await api.ideaRules(project.id, { locale, ...(refresh && { refresh }) });
      onChange.current(res.project);
      loaded.current(res.rules);
      return res.rules;
    },
    [project.id],
  );
  const { call, retry, resumeAt } = useIdeaCall<CustomRule[]>(fetcher);
  if (call.state !== 'ready') {
    return (
      <CallStatus
        call={call}
        loadingKey="wizard:ui.customRules.loading"
        failedKey="wizard:ui.customRules.failed"
        resumeAt={resumeAt}
        onRetry={() => retry()}
      />
    );
  }
  return (
    <>
      <p className="muted">
        <GlossaryText text={t('wizard:ui.customRules.explain')} />
      </p>
      {children(call.data)}
      <button
        type="button"
        className="btn btn--ghost"
        disabled={disabled}
        onClick={() => retry(true)}
      >
        {t('wizard:ui.customRules.other')}
      </button>
    </>
  );
}
