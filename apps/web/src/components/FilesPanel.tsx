import type { FileContentResponse, Step, StepDiffResponse } from '@game-builder/shared';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import { translateErrorKey } from '../i18n/keys';
import { GlossaryText } from '../learning';
import { DiffFiles } from './DiffFiles';
import { useStepTitle } from './HistoryTimeline';
import { Spinner } from './Spinner';

interface FilesPanelProps {
  projectId: string;
  /** Newest first. */
  steps: Step[];
  /** Step to show the changes of (chosen from the chat or the history), with a counter so that choosing the same step again works. */
  focus: { stepId: string; n: number } | null;
  /** Go to "Voir et modifier le code expliqué" (GB-006). */
  onOpenExplainedCode: () => void;
}

type Section = 'changes' | 'files';

/**
 * Advanced mode (GB-005): the files of the game, read only, and what changed between two steps
 * of the history. Changing a value is done in the explained code view (GB-006).
 */
export function FilesPanel({ projectId, steps, focus, onOpenExplainedCode }: FilesPanelProps) {
  const { t } = useTranslation();
  const [section, setSection] = useState<Section>('changes');
  useEffect(() => {
    if (focus) setSection('changes');
  }, [focus]);

  return (
    <div className="files-panel">
      <h2 className="panel-title">{t('studio:files.title')}</h2>
      <p className="muted">
        <GlossaryText text={t('studio:files.intro')} />
      </p>
      <div className="row">
        <button type="button" className="btn btn--small" onClick={onOpenExplainedCode}>
          🔍 {t('studio:files.openExplained')}
        </button>
      </div>
      <div
        className="segmented learn-panel__switch"
        role="radiogroup"
        aria-label={t('studio:files.title')}
      >
        {(['changes', 'files'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={section === id}
            className="segmented__btn"
            onClick={() => setSection(id)}
          >
            {id === 'changes' ? '🔀' : '📄'} {t(`studio:files.${id}`)}
          </button>
        ))}
      </div>
      {section === 'changes' ? (
        <Changes projectId={projectId} steps={steps} focus={focus} />
      ) : (
        <Files projectId={projectId} newestId={steps[0]?.id} />
      )}
    </div>
  );
}

const AUTO = '';

function Changes({
  projectId,
  steps,
  focus,
}: Pick<FilesPanelProps, 'projectId' | 'steps' | 'focus'>) {
  const { t } = useTranslation();
  const titleOf = useStepTitle();
  const toId = useId();
  const fromId = useId();
  const newestAi = steps.find((s) => s.kind === 'ai') ?? steps[0];
  const [to, setTo] = useState<string | null>(null);
  const [from, setFrom] = useState(AUTO);
  const [diff, setDiff] = useState<StepDiffResponse | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  // A step chosen elsewhere (chat message, history) becomes the one shown.
  useEffect(() => {
    if (focus) {
      setTo(focus.stepId);
      setFrom(AUTO);
    }
  }, [focus]);

  const shown = to && steps.some((s) => s.id === to) ? to : newestAi?.id;
  const newestId = steps[0]?.id;

  useEffect(() => {
    if (!shown) return;
    let cancelled = false;
    setDiff(null);
    setErrorKey(null);
    api
      .stepDiff(projectId, shown, from || undefined)
      .then((d) => !cancelled && setDiff(d))
      .catch((e: unknown) => !cancelled && setErrorKey(errorKeyOf(e)));
    return () => {
      cancelled = true;
    };
  }, [projectId, shown, from, newestId]);

  if (steps.length === 0) return <p className="empty">{t('studio:files.noSteps')}</p>;

  // Options are plain text (no glossary link possible there): the number only. The titles are
  // given in the sentence under the pickers.
  const option = (s: Step) => t('studio:files.stepOption', { index: s.index });
  const label = (s: Step) => t('studio:files.stepTitled', { index: s.index, title: titleOf(s) });

  return (
    <div className="files-changes">
      <div className="files-changes__pick">
        <label htmlFor={toId}>{t('studio:files.to')}</label>
        <select id={toId} value={shown ?? ''} onChange={(e) => setTo(e.target.value)}>
          {steps.map((s) => (
            <option key={s.id} value={s.id}>
              {option(s)}
            </option>
          ))}
        </select>
        <label htmlFor={fromId}>{t('studio:files.from')}</label>
        <select id={fromId} value={from} onChange={(e) => setFrom(e.target.value)}>
          <option value={AUTO}>{t('studio:files.fromPrevious')}</option>
          {steps
            .filter((s) => s.id !== shown)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {option(s)}
              </option>
            ))}
        </select>
      </div>
      {errorKey && (
        <p className="field-error" role="alert">
          {translateErrorKey(t, errorKey)}
        </p>
      )}
      {!errorKey && !diff && <Spinner label={t('common:loading')} />}
      {diff && (
        <>
          <p className="codeview__step">
            <span aria-hidden="true">🔀</span>{' '}
            <GlossaryText
              text={
                diff.from
                  ? t('studio:files.compared', { from: label(diff.from), to: label(diff.to) })
                  : t('studio:files.comparedStart', { to: label(diff.to) })
              }
            />
          </p>
          {diff.files.length === 0 ? (
            <p className="empty">{t('studio:files.noCodeChange')}</p>
          ) : (
            <DiffFiles files={diff.files} />
          )}
        </>
      )}
    </div>
  );
}

function Files({ projectId, newestId }: { projectId: string; newestId: string | undefined }) {
  const { t } = useTranslation();
  const [list, setList] = useState<{ path: string; size: number }[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [file, setFile] = useState<FileContentResponse | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .files(projectId)
      .then((files) => !cancelled && setList(files))
      .catch((e: unknown) => !cancelled && setErrorKey(errorKeyOf(e)));
    return () => {
      cancelled = true;
    };
  }, [projectId, newestId]);

  useEffect(() => {
    if (!open) {
      setFile(null);
      return;
    }
    let cancelled = false;
    setFile(null);
    api
      .fileContent(projectId, open)
      .then((f) => !cancelled && setFile(f))
      .catch((e: unknown) => !cancelled && setErrorKey(errorKeyOf(e)));
    return () => {
      cancelled = true;
    };
  }, [projectId, open, newestId]);

  if (errorKey) {
    return (
      <p className="field-error" role="alert">
        {translateErrorKey(t, errorKey)}
      </p>
    );
  }
  if (!list) return <Spinner label={t('common:loading')} />;
  if (list.length === 0) return <p className="empty">{t('studio:files.noFiles')}</p>;

  return (
    <div className="files-list">
      <ul className="files-list__items">
        {list.map((f) => (
          <li key={f.path}>
            <button
              type="button"
              className={`files-list__btn${open === f.path ? ' is-open' : ''}`}
              aria-pressed={open === f.path}
              onClick={() => setOpen(open === f.path ? null : f.path)}
            >
              <code>{f.path}</code>
              <span className="muted">
                {t('studio:files.size', { size: Math.ceil(f.size / 1000) || 1 })}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && !file && <Spinner label={t('common:loading')} />}
      {file && (
        <section className="codefile" aria-label={file.path}>
          <header className="codefile__head">
            <code className="codefile__path">{file.path}</code>
          </header>
          <pre className="filecontent">
            {file.content.split('\n').map((text, i) => (
              <div key={i} className="codeline__row">
                <span className="codeline__no" aria-hidden="true">
                  {i + 1}
                </span>
                <code className="codeline__text">{text || ' '}</code>
              </div>
            ))}
          </pre>
          {file.truncated && <p className="muted">{t('learn:code.truncated')}</p>}
        </section>
      )}
    </div>
  );
}
