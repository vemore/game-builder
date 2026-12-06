import { useTranslation } from 'react-i18next';
import { useLocale } from '../i18n/useLocale';
import { formatResumeTime } from '../utils/time';

interface QuotaBannerProps {
  paused: boolean;
  resumeAt: string | null;
  /** True when the child already has a request waiting for the companion. */
  queued?: boolean;
}

/** Friendly "the companion is resting" message. Non-AI features stay usable. */
export function QuotaBanner({ paused, resumeAt, queued }: QuotaBannerProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (!paused) return null;
  const when = resumeAt ? new Date(resumeAt) : null;
  const time = when && !Number.isNaN(when.getTime()) ? formatResumeTime(when, locale) : null;
  return (
    <div className="quota-banner" role="status">
      <span className="quota-banner__icon" aria-hidden="true">
        😴
      </span>
      <div>
        <strong className="quota-banner__title">{t('quota:paused.title')}</strong>
        <p>{time ? t('quota:paused.withTime', { time }) : t('quota:paused.noTime')}</p>
        {queued && <p className="quota-banner__queued">{t('quota:paused.queued')}</p>}
      </div>
    </div>
  );
}
