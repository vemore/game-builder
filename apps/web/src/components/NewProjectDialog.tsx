import type { Project } from '@game-builder/shared';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import { translateErrorKey } from '../i18n/keys';
import { useLocale } from '../i18n/useLocale';
import { Modal } from './Modal';

/** Project icons offered to the child (a single emoji each). */
export const PROJECT_EMOJIS = [
  '🎮',
  '🚀',
  '🐉',
  '🏰',
  '🐱',
  '🤖',
  '🌈',
  '⚔️',
  '🏎️',
  '🦄',
  '👾',
  '🌋',
  '🧙',
  '🐸',
  '🍕',
  '⭐',
] as const;

interface NewProjectDialogProps {
  onCreated: (project: Project) => void;
  onClose: () => void;
}

export function NewProjectDialog({ onCreated, onClose }: NewProjectDialogProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<string>(PROJECT_EMOJIS[0]);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setErrorKey(null);
    try {
      onCreated(await api.createProject({ name: trimmed, emoji, locale }));
    } catch (err) {
      setErrorKey(errorKeyOf(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={t('projects:new.title')} onClose={onClose}>
      <form className="new-project" onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span className="field__label">{t('projects:new.nameLabel')}</span>
          <input
            className="field__input"
            type="text"
            value={name}
            maxLength={60}
            placeholder={t('projects:new.namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <fieldset className="emoji-picker">
          <legend className="field__label">{t('projects:new.emoji')}</legend>
          <div className="emoji-picker__grid" role="radiogroup">
            {PROJECT_EMOJIS.map((candidate) => (
              <button
                key={candidate}
                type="button"
                role="radio"
                aria-checked={emoji === candidate}
                aria-label={candidate}
                className={`emoji-picker__btn${emoji === candidate ? ' is-selected' : ''}`}
                onClick={() => setEmoji(candidate)}
              >
                {candidate}
              </button>
            ))}
          </div>
        </fieldset>
        {errorKey && (
          <p className="field-error" role="alert">
            {translateErrorKey(t, errorKey)}
          </p>
        )}
        <button type="submit" className="btn btn--primary btn--big" disabled={busy || !name.trim()}>
          {busy ? t('projects:new.creating') : `🚀 ${t('projects:new.create')}`}
        </button>
      </form>
    </Modal>
  );
}
