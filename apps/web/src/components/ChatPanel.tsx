import { LocaleSchema, type Step, type UploadResponse } from '@game-builder/shared';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import type { i18n as I18n } from 'i18next';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import type { ChatController, ChatMessage } from '../hooks/useChat';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { translateErrorKey } from '../i18n/keys';
import { speechLang, useLocale } from '../i18n/useLocale';
import { GlossaryText, useGlossaryNodes } from '../learning';
import { renderMarkdown } from '../utils/markdown';
import { GenerationProgress } from './GenerationProgress';
import { UploadButton } from './UploadButton';

interface ChatPanelProps {
  projectId: string;
  chat: ChatController;
  /** The AI is paused by the quota guard (requests will wait). */
  quotaPaused: boolean;
  /** Called after an uploaded image has been set as the hero (reload the game, refresh steps). */
  onHeroSet: () => void;
  /** Newest first: lets a message that changed the game show its step number. */
  steps?: Step[];
  /** Advanced mode: show the step in the history. */
  onOpenStep?: (step: Step) => void;
  /** Advanced mode: show what the step changed (files and differences). */
  onShowChanges?: (step: Step) => void;
}

export function ChatPanel({
  projectId,
  chat,
  quotaPaused,
  onHeroSet,
  steps = [],
  onOpenStep,
  onShowChanges,
}: ChatPanelProps) {
  const { t, i18n } = useTranslation();
  const locale = useLocale();
  const glossaryNodes = useGlossaryNodes();
  const [draft, setDraft] = useState('');
  const [uploaded, setUploaded] = useState<UploadResponse['upload'] | null>(null);
  const [heroError, setHeroError] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const draftBase = useRef('');

  const speech = useSpeechRecognition(speechLang(locale), (text) => {
    const base = draftBase.current;
    setDraft(base ? `${base} ${text}` : text);
  });

  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.messages, chat.activity]);

  const submit = useCallback(
    (text: string) => {
      if (!text.trim() || chat.streaming) return;
      if (speech.listening) speech.stop();
      chat.send(text);
      setDraft('');
    },
    [chat, speech],
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(draft);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(draft);
    }
  };

  const toggleVoice = () => {
    if (speech.listening) {
      speech.stop();
    } else {
      draftBase.current = draft.trim();
      speech.start();
    }
  };

  const makeHero = async () => {
    if (!uploaded) return;
    setHeroError(null);
    try {
      await api.setSlot(projectId, 'hero', { uploadPath: uploaded.path });
      setUploaded(null);
      onHeroSet();
    } catch (e) {
      setHeroError(translateErrorKey(t, errorKeyOf(e)));
    }
  };

  const advanced = Boolean(chat.advanced);
  const suggestions = ['suggestion1', 'suggestion2', 'suggestion3'] as const;
  const suggestionNs = advanced ? 'studio:advanced' : 'studio:chat';
  const empty = chat.messages.length === 0;
  const lastId = chat.messages.at(-1)?.id;

  return (
    <div className="chat">
      <div className="advanced-bar">
        <button
          type="button"
          role="switch"
          aria-checked={advanced}
          aria-describedby="advanced-hint"
          className={`switch switch--compact${advanced ? ' switch--on' : ''}`}
          disabled={chat.streaming}
          onClick={() => chat.setAdvanced(!advanced)}
        >
          <span className="switch__knob" aria-hidden="true" />
          <span className="switch__text">{t('studio:advanced.switch')}</span>
        </button>
        <p id="advanced-hint" className="advanced-bar__hint">
          <GlossaryText text={t(advanced ? 'studio:advanced.onHint' : 'studio:advanced.offHint')} />
        </p>
      </div>
      <div
        ref={log}
        className="chat__log"
        role="log"
        aria-live="polite"
        aria-label={t('studio:chat.log')}
      >
        <div className="bubble bubble--assistant">
          <span className="bubble__who">{t('studio:chat.companion')}</span>
          <p>
            <GlossaryText text={t('studio:chat.welcome')} />
          </p>
        </div>
        {empty && (
          <div className="suggestions">
            <p className="suggestions__title">{t('studio:chat.suggestionsTitle')}</p>
            <div className="suggestions__list">
              {suggestions.map((key) => (
                <button
                  key={key}
                  type="button"
                  className="chip-btn"
                  onClick={() => submit(t(`${suggestionNs}.${key}`))}
                >
                  {t(`${suggestionNs}.${key}`)}
                </button>
              ))}
            </div>
          </div>
        )}
        {chat.messages.map((m, index) => {
          const failed = m.role === 'assistant' && Boolean(m.errorKey) && !m.stepId;
          const answer =
            m.text &&
            (m.role === 'assistant' ? (
              <div className="bubble__text bubble__md">
                {renderMarkdown(m.text, (text, key) => glossaryNodes(text, key))}
              </div>
            ) : (
              <p className="bubble__text">
                <GlossaryText text={m.text} />
              </p>
            ));
          const retryText =
            failed && m.id === lastId ? retryRequest(chat.messages, index, i18n) : undefined;
          return (
            <div
              key={m.id}
              className={`bubble bubble--${m.role}${failed ? ' bubble--failed' : ''}`}
            >
              <span className="bubble__who">
                {m.role === 'user' ? t('studio:chat.you') : t('studio:chat.companion')}
              </span>
              {failed ? (
                <>
                  <div className="bubble__failure" role="alert">
                    <p className="bubble__failure-title">
                      <span aria-hidden="true">⚠️</span> {t('studio:chat.failed.title')}
                    </p>
                    <p className="bubble__error">
                      <GlossaryText text={translateErrorKey(t, m.errorKey)} />
                    </p>
                  </div>
                  {answer && (
                    <details className="bubble__aside">
                      <summary>{t('studio:chat.failed.showAnswer')}</summary>
                      {answer}
                    </details>
                  )}
                  {retryText && (
                    <div className="bubble__retry">
                      <button
                        type="button"
                        className="btn btn--small btn--primary"
                        disabled={chat.streaming}
                        onClick={() => chat.send(retryText)}
                      >
                        {t('studio:chat.failed.retry')}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {answer}
                  {m.errorKey && (
                    <p className="bubble__error" role="alert">
                      <GlossaryText text={translateErrorKey(t, m.errorKey)} />
                    </p>
                  )}
                </>
              )}
              {advanced && m.role === 'assistant' && (
                <AdvancedExtras
                  message={m}
                  step={m.stepId ? steps.find((s) => s.id === m.stepId) : undefined}
                  last={m.id === lastId}
                  disabled={chat.streaming}
                  onOpenStep={onOpenStep}
                  onShowChanges={onShowChanges}
                  onChoice={(choice) => submit(choice)}
                  onPlan={(action, text) =>
                    m.serverId && chat.send(text, { planAction: { messageId: m.serverId, action } })
                  }
                  onContinue={(text) =>
                    m.serverId && chat.send(text, { continuePlan: { messageId: m.serverId } })
                  }
                />
              )}
            </div>
          );
        })}
      </div>

      {chat.streaming && chat.connection === 'reconnecting' && (
        <p className="chat__connection" role="status">
          <GlossaryText text={t('studio:chat.connectionLost')} />
        </p>
      )}

      {chat.streaming && (
        <GenerationProgress
          activity={chat.activity}
          quotaPaused={quotaPaused}
          onStop={chat.cancel}
        />
      )}

      {uploaded && (
        <div className="upload-card">
          <img
            src={`/games/${projectId}/${uploaded.path}`}
            alt={t('studio:upload.preview')}
            className="upload-card__img"
          />
          <div className="upload-card__body">
            <strong>{t('studio:upload.ready')}</strong>
            <div className="upload-card__actions">
              <button
                type="button"
                className="btn btn--small btn--primary"
                onClick={() => void makeHero()}
              >
                {t('studio:upload.useAsHero')}
              </button>
              <button
                type="button"
                className="btn btn--small"
                onClick={() => {
                  setDraft(t('studio:upload.mention', { path: uploaded.path }));
                  setUploaded(null);
                }}
              >
                {t('studio:upload.talkAbout')}
              </button>
            </div>
            {heroError && (
              <span className="field-error" role="alert">
                {heroError}
              </span>
            )}
          </div>
        </div>
      )}

      <form className="composer" onSubmit={onSubmit}>
        <label className="visually-hidden" htmlFor="chat-input">
          {t('studio:chat.inputLabel')}
        </label>
        <textarea
          id="chat-input"
          className="composer__input"
          rows={2}
          value={draft}
          placeholder={
            speech.listening
              ? t('studio:chat.voiceListening')
              : advanced
                ? t('studio:advanced.placeholder')
                : t('studio:chat.placeholder')
          }
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          maxLength={4000}
        />
        <div className="composer__row">
          <UploadButton
            compact
            projectId={projectId}
            label={t('studio:chat.attach')}
            onUploaded={(res) => setUploaded(res.upload)}
          />
          {speech.supported && (
            <button
              type="button"
              className={`icon-btn${speech.listening ? ' icon-btn--live' : ''}`}
              aria-pressed={speech.listening}
              aria-label={speech.listening ? t('studio:chat.voiceStop') : t('studio:chat.voice')}
              title={speech.listening ? t('studio:chat.voiceStop') : t('studio:chat.voice')}
              onClick={toggleVoice}
            >
              <span aria-hidden="true">{speech.listening ? '⏹' : '🎤'}</span>
            </button>
          )}
          <span className="composer__spacer" />
          <button
            type="submit"
            className="btn btn--primary"
            disabled={chat.streaming || !draft.trim()}
          >
            {t('studio:chat.send')}
          </button>
        </div>
        {speech.error && (
          <p className="field-error" role="alert">
            {t('studio:chat.voiceError')}
          </p>
        )}
      </form>
    </div>
  );
}

/** Errors where sending the same request again can work (the others need something else). */
const RETRYABLE_ERRORS = new Set([
  'busy',
  'quota_paused',
  'internal',
  'agent_failed',
  'game_invalid',
  'network',
  'unknown',
  'conflict',
  'server_restarted',
  'turn_lost',
  'turn_expired',
]);

/**
 * The request to send again for the failed answer at `index`, or undefined when resending the
 * text is not right: no typed request before it, an error a retry cannot fix, or a turn that has
 * its own buttons (answer to a plan, continued plan, custom game build). A conversation keeps
 * the language it was written in, so those turns are recognised in every language.
 */
function retryRequest(messages: ChatMessage[], index: number, i18n: I18n): string | undefined {
  const failed = messages[index];
  const request = messages[index - 1];
  if (!failed?.errorKey || request?.role !== 'user' || !request.text.trim()) return undefined;
  const code = failed.errorKey.split(':').pop() ?? '';
  if (!RETRYABLE_ERRORS.has(code)) return undefined;
  // Recorded action (GB-091): an ordinary message is retried whatever precedes it.
  if (request.action === 'message') return request.text;
  if (request.action) return undefined;
  const text = request.text;
  const marker = '\u0000';
  for (const lng of LocaleSchema.options) {
    const tl = i18n.getFixedT(lng);
    if (
      text === tl('studio:advanced.plan.approveMessage') ||
      text === tl('studio:advanced.plan.refuseMessage') ||
      text === tl('studio:advanced.report.continueMessage')
    ) {
      return undefined;
    }
    const [buildPrefix] = tl('studio:build.request', { idea: marker }).split(marker);
    if (buildPrefix && text.startsWith(buildPrefix)) return undefined;
  }
  // Right after a plan (pending or answered): an answer to it, a modification, whose own plan
  // buttons handle it (the server puts a plan back to pending when its answer fails).
  const before = messages[index - 2];
  if (before?.role === 'assistant' && before.plan) return undefined;
  return text;
}

interface AdvancedExtrasProps {
  message: ChatMessage;
  step: Step | undefined;
  /** The newest message of the conversation (its answer buttons are still useful). */
  last: boolean;
  disabled: boolean;
  onOpenStep?: (step: Step) => void;
  onShowChanges?: (step: Step) => void;
  onChoice: (choice: string) => void;
  onPlan: (action: 'approve' | 'modify' | 'refuse', text: string) => void;
  onContinue: (text: string) => void;
}

/**
 * Advanced mode (GB-005), under an answer of the companion: a clear mark of what it did (changed
 * the game, with a link to the step, or only talked), its plan to validate and its ready-made
 * answers.
 */
function AdvancedExtras({
  message: m,
  step,
  last,
  disabled,
  onOpenStep,
  onShowChanges,
  onChoice,
  onPlan,
  onContinue,
}: AdvancedExtrasProps) {
  const { t } = useTranslation();
  const [modifying, setModifying] = useState(false);
  const [changes, setChanges] = useState('');
  const pending = m.plan?.status === 'pending';
  const canAnswer = pending && !disabled && Boolean(m.serverId);

  return (
    <>
      {m.plan && (
        <section className="plan" aria-label={t('studio:advanced.plan.label')}>
          <h3 className="plan__title">
            <span aria-hidden="true">📝</span>{' '}
            <GlossaryText text={m.plan.title || t('studio:advanced.plan.title')} />
          </h3>
          <ol className="plan__items">
            {m.plan.items.map((item, i) => (
              <li key={i}>
                <GlossaryText text={item} />
              </li>
            ))}
          </ol>
          {m.plan.status !== 'pending' && (
            <p className="plan__status" role="status">
              {t(`studio:advanced.plan.status.${m.plan.status}`)}
            </p>
          )}
          {pending && !modifying && (
            <div className="plan__actions">
              <button
                type="button"
                className="btn btn--small btn--primary"
                disabled={!canAnswer}
                onClick={() => onPlan('approve', t('studio:advanced.plan.approveMessage'))}
              >
                ✅ {t('studio:advanced.plan.approve')}
              </button>
              <button
                type="button"
                className="btn btn--small"
                disabled={!canAnswer}
                onClick={() => setModifying(true)}
              >
                ✏️ {t('studio:advanced.plan.modify')}
              </button>
              <button
                type="button"
                className="btn btn--small"
                disabled={!canAnswer}
                onClick={() => onPlan('refuse', t('studio:advanced.plan.refuseMessage'))}
              >
                🚫 {t('studio:advanced.plan.refuse')}
              </button>
            </div>
          )}
          {pending && modifying && (
            <form
              className="plan__modify"
              onSubmit={(e) => {
                e.preventDefault();
                if (!changes.trim() || !canAnswer) return;
                onPlan('modify', changes);
                setChanges('');
                setModifying(false);
              }}
            >
              <label htmlFor={`plan-changes-${m.id}`}>
                {t('studio:advanced.plan.modifyLabel')}
              </label>
              <textarea
                id={`plan-changes-${m.id}`}
                rows={2}
                value={changes}
                maxLength={4000}
                onChange={(e) => setChanges(e.target.value)}
              />
              <div className="plan__actions">
                <button
                  type="submit"
                  className="btn btn--small btn--primary"
                  disabled={!canAnswer || !changes.trim()}
                >
                  {t('studio:advanced.plan.modifySend')}
                </button>
                <button
                  type="button"
                  className="btn btn--small"
                  onClick={() => setModifying(false)}
                >
                  {t('common:actions.cancel')}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {m.planReport && (
        <section className="plan-report" aria-label={t('studio:advanced.report.label')}>
          <h3 className="plan__title">
            <span aria-hidden="true">📋</span> {t('studio:advanced.report.title')}
          </h3>
          <ul className="plan-report__items">
            {m.planReport.items.map((item, i) => (
              <li
                key={i}
                className={`plan-report__item plan-report__item--${item.done ? 'done' : 'todo'}`}
              >
                <span aria-hidden="true">{item.done ? '✅' : '⬜'}</span>{' '}
                <span className="visually-hidden">
                  {t(item.done ? 'studio:advanced.report.done' : 'studio:advanced.report.notDone')}
                  {' : '}
                </span>
                <GlossaryText text={item.text} />
                {!item.done && item.reason && (
                  <span className="plan-report__reason">
                    {' — '}
                    <GlossaryText text={item.reason} />
                  </span>
                )}
              </li>
            ))}
          </ul>
          {last && !disabled && m.serverId && m.planReport.items.some((item) => !item.done) && (
            <div className="plan__actions">
              <button
                type="button"
                className="btn btn--small btn--primary"
                onClick={() => onContinue(t('studio:advanced.report.continueMessage'))}
              >
                ▶️ {t('studio:advanced.report.continue')}
              </button>
            </div>
          )}
        </section>
      )}

      {m.choices && last && !disabled && (
        <div className="choices" role="group" aria-label={t('studio:advanced.choices.label')}>
          {m.choices.map((choice) => (
            <button
              key={choice}
              type="button"
              className="chip-btn"
              onClick={() => onChoice(choice)}
            >
              {choice}
            </button>
          ))}
          <span className="choices__hint">{t('studio:advanced.choices.orWrite')}</span>
        </div>
      )}

      {m.stepId ? (
        <p className="bubble__mark bubble__mark--changed">
          <span aria-hidden="true">🛠️</span> {t('studio:advanced.changed')}
          {step && (
            <>
              {onOpenStep && (
                <button type="button" className="link-btn" onClick={() => onOpenStep(step)}>
                  {t('studio:advanced.openStep', { index: step.index })}
                </button>
              )}
              {onShowChanges && (
                <button type="button" className="link-btn" onClick={() => onShowChanges(step)}>
                  {t('studio:advanced.showChanges')}
                </button>
              )}
            </>
          )}
        </p>
      ) : (
        m.text &&
        !m.plan &&
        !m.errorKey &&
        m.serverId && (
          <p className="bubble__mark bubble__mark--talk">
            <span aria-hidden="true">💬</span> {t('studio:advanced.unchanged')}
          </p>
        )
      )}
    </>
  );
}
