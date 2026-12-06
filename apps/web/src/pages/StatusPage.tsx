import type { QuotaStatus } from '@game-builder/shared';
import { useTranslation } from 'react-i18next';
import { Header } from '../components/Header';
import { Spinner } from '../components/Spinner';
import { useQuota } from '../hooks/useQuota';
import { useLocale } from '../i18n/useLocale';
import { formatResumeTime } from '../utils/time';

type Window = NonNullable<QuotaStatus['fiveHour']>;

function Meter({ label, window: w }: { label: string; window: Window | null }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <div className="meter">
      <h3>{label}</h3>
      {w ? (
        <>
          <div
            className="meter__bar"
            role="progressbar"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(w.utilizationPercent)}
          >
            <span
              className="meter__fill"
              style={{ width: `${Math.min(100, Math.max(0, w.utilizationPercent))}%` }}
            />
            <span
              className="meter__limit"
              style={{ left: `${Math.min(100, Math.max(0, w.limitPercent))}%` }}
            />
          </div>
          <p className="muted">
            {t('quota:statusPage.usage', {
              percent: Math.round(w.utilizationPercent),
              limit: Math.round(w.limitPercent),
            })}
          </p>
          {w.resetsAt && (
            <p className="muted">
              {t('quota:statusPage.resetsAt', {
                time: formatResumeTime(new Date(w.resetsAt), locale),
              })}
            </p>
          )}
        </>
      ) : (
        <p className="muted">{t('quota:statusPage.unknown')}</p>
      )}
    </div>
  );
}

/** /status : read-only view of the companion's quota guard. */
export function StatusPage() {
  const { t } = useTranslation();
  const { status } = useQuota();
  return (
    <div className="app">
      <Header />
      <main className="home">
        <h1 className="home__title">{t('quota:statusPage.title')}</h1>
        {!status && <Spinner label={t('common:loading')} />}
        {status && (
          <div className="card">
            <p className="status-line">
              {status.available ? '🟢' : '😴'}{' '}
              {status.available ? t('quota:statusPage.available') : t('quota:statusPage.paused')}
            </p>
            <div className="meters">
              <Meter label={t('quota:statusPage.fiveHour')} window={status.fiveHour} />
              <Meter label={t('quota:statusPage.sevenDay')} window={status.sevenDay} />
            </div>
            {status.source && (
              <p className="muted">
                {t('quota:statusPage.source', {
                  source: t(`quota:sources.${status.source}`, {
                    defaultValue: t('quota:sources.other'),
                  }),
                })}
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
