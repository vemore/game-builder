import type { CodeFileView } from '@game-builder/shared';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../i18n/useLocale';
import { GlossaryText } from '../learning';
import { annotationText } from './CodeView';

interface DiffFilesProps {
  files: CodeFileView[];
}

/**
 * Files with the lines added (green) and removed (red) between two steps, read only. The same
 * line notes as the code view (GB-006) are shown under added lines.
 */
export function DiffFiles({ files }: DiffFilesProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <>
      {files.map((file) => (
        <section key={file.path} className="codefile" aria-label={file.path}>
          <header className="codefile__head">
            <code className="codefile__path">{file.path}</code>
            <span className={`chip ${file.status === 'added' ? 'chip--mint' : ''}`}>
              {file.status === 'added' ? t('learn:code.fileAdded') : t('learn:code.fileModified')}
            </span>
          </header>
          {file.hunks.map((hunk, h) => (
            <div key={h} className="codefile__hunk">
              {h > 0 && <div className="codefile__gap">⋯ {t('learn:code.gap')}</div>}
              {hunk.lines.map((line, l) => {
                const note = line.annotation
                  ? annotationText(line.annotation, locale, t)
                  : undefined;
                return (
                  <div key={l} className={`codeline codeline--${line.type}`}>
                    <div className="codeline__row">
                      <span className="codeline__no" aria-hidden="true">
                        {line.no ?? ''}
                      </span>
                      <span
                        className="codeline__mark"
                        role="img"
                        aria-label={
                          line.type === 'add'
                            ? t('learn:code.lineAdded')
                            : line.type === 'del'
                              ? t('learn:code.lineRemoved')
                              : ''
                        }
                      >
                        {line.type === 'add' ? '+' : line.type === 'del' ? '−' : ''}
                      </span>
                      <code className="codeline__text">{line.text || ' '}</code>
                    </div>
                    {note && (
                      <p className="codeline__note">
                        <span aria-hidden="true">💬</span>{' '}
                        <span className="visually-hidden">{t('learn:code.noteLabel')}: </span>
                        <GlossaryText text={note} />
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {file.truncated && <p className="muted">{t('learn:code.truncated')}</p>}
        </section>
      ))}
    </>
  );
}
