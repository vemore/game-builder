import { UPLOAD_ALLOWED_MIME, UPLOAD_MAX_BYTES, type UploadResponse } from '@game-builder/shared';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import { translateErrorKey } from '../i18n/keys';

interface UploadButtonProps {
  projectId: string;
  onUploaded: (result: UploadResponse) => void;
  /** Icon-only rendering (chat composer). */
  compact?: boolean;
  label?: string;
}

/** Image upload with client-side checks mirroring the server rules (type and 5 MB). */
export function UploadButton({ projectId, onUploaded, compact, label }: UploadButtonProps) {
  const { t } = useTranslation();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = label ?? t('studio:upload.button');

  const onChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!(UPLOAD_ALLOWED_MIME as readonly string[]).includes(file.type)) {
      setError(t('studio:upload.badType'));
      return;
    }
    if (file.size > UPLOAD_MAX_BYTES) {
      setError(t('studio:upload.tooLarge'));
      return;
    }
    setBusy(true);
    try {
      onUploaded(await api.upload(projectId, file));
    } catch (e) {
      setError(translateErrorKey(t, errorKeyOf(e)));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <span className="upload">
      <input
        ref={input}
        id={inputId}
        className="visually-hidden"
        type="file"
        accept={UPLOAD_ALLOWED_MIME.join(',')}
        disabled={busy}
        onChange={(e) => void onChange(e.target.files?.[0])}
      />
      <label
        htmlFor={inputId}
        className={compact ? 'icon-btn' : 'btn btn--ghost'}
        title={text}
        aria-label={compact ? text : undefined}
      >
        <span aria-hidden="true">{busy ? '⏳' : '🖼️'}</span>
        {!compact && <span> {busy ? t('studio:upload.uploading') : text}</span>}
      </label>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
