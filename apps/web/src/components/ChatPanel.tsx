import type { UploadResponse } from '@game-builder/shared';
import type { TFunction } from 'i18next';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import type { ChatController } from '../hooks/useChat';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { translateErrorKey } from '../i18n/keys';
import { speechLang, useLocale } from '../i18n/useLocale';
import { GlossaryText, useGlossaryNodes } from '../learning';
import { renderMarkdown } from '../utils/markdown';
import { UploadButton } from './UploadButton';

interface ChatPanelProps {
  projectId: string;
  chat: ChatController;
  /** The AI is paused by the quota guard (requests will wait). */
  quotaPaused: boolean;
  /** Called after an uploaded image has been set as the hero (reload the game, refresh steps). */
  onHeroSet: () => void;
}

const TOOL_KEYS: [RegExp, string][] = [
  [/edit|write/i, 'studio:tool.editing'],
  [/read|glob|grep/i, 'studio:tool.reading'],
  [/asset|search/i, 'studio:tool.searching'],
];

function toolLabel(t: TFunction, tool: { name: string; path?: string }): string {
  const match = TOOL_KEYS.find(([re]) => re.test(tool.name));
  return match ? t(match[1], { path: tool.path ?? '' }) : t('studio:tool.working');
}

export function ChatPanel({ projectId, chat, quotaPaused, onHeroSet }: ChatPanelProps) {
  const { t } = useTranslation();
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

  const suggestions = ['suggestion1', 'suggestion2', 'suggestion3'] as const;
  const empty = chat.messages.length === 0;

  return (
    <div className="chat">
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
                  onClick={() => submit(t(`studio:chat.${key}`))}
                >
                  <GlossaryText nested text={t(`studio:chat.${key}`)} />
                </button>
              ))}
            </div>
          </div>
        )}
        {chat.messages.map((m) => (
          <div key={m.id} className={`bubble bubble--${m.role}`}>
            <span className="bubble__who">
              {m.role === 'user' ? t('studio:chat.you') : t('studio:chat.companion')}
            </span>
            {m.text &&
              (m.role === 'assistant' ? (
                <div className="bubble__text bubble__md">
                  {renderMarkdown(m.text, (text, key) => glossaryNodes(text, key))}
                </div>
              ) : (
                <p className="bubble__text">
                  <GlossaryText text={m.text} />
                </p>
              ))}
            {m.errorKey && (
              <p className="bubble__error" role="alert">
                <GlossaryText text={translateErrorKey(t, m.errorKey)} />
              </p>
            )}
          </div>
        ))}
        {chat.streaming && (
          <div className="activity" role="status">
            <span className="activity__dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>
              {quotaPaused
                ? t('studio:chat.waitingQuota')
                : chat.activity.tool
                  ? toolLabel(t, chat.activity.tool)
                  : chat.activity.phase
                    ? t(`studio:status.${chat.activity.phase}`)
                    : t('studio:status.thinking')}
            </span>
          </div>
        )}
      </div>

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
            speech.listening ? t('studio:chat.voiceListening') : t('studio:chat.placeholder')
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
          {chat.streaming ? (
            <button type="button" className="btn btn--ghost" onClick={chat.cancel}>
              {t('studio:chat.stop')}
            </button>
          ) : (
            <button type="submit" className="btn btn--primary" disabled={!draft.trim()}>
              {t('studio:chat.send')}
            </button>
          )}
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
