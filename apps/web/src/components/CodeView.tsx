import {
  pickText,
  type CodeAnnotation,
  type CodeEditResponse,
  type CodeFileView,
  type CodeLine,
  type CodeLiteral,
  type CodeViewResponse,
  type Step,
} from '@game-builder/shared';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import { translateErrorKey } from '../i18n/keys';
import { useLocale } from '../i18n/useLocale';
import { GlossaryText } from '../learning';
import { useStepTitle } from './HistoryTimeline';
import { Spinner } from './Spinner';

interface CodeViewProps {
  projectId: string;
  /** Newest first: the view reloads whenever the newest step changes. */
  steps: Step[];
  /** The child changed a value: reload the game and the timeline. */
  onEdited: (result: CodeEditResponse) => void | Promise<void>;
  /** Undo the last value change by going back to the step before it. */
  onUndo: (step: Step) => Promise<void>;
}

interface EditTarget {
  file: string;
  line: CodeLine;
  literal: CodeLiteral;
}

interface LastEdit {
  from: string;
  to: string;
  /** Newest step before the edit: where the undo goes back to. */
  before: Step;
}

/**
 * "See and change the code, explained" (GB-006): the code changed by the last AI step with a
 * French (or English) note per line, where the child can change a number, a colour or a
 * true/false. Each change is a step of the history and can be undone.
 */
export function CodeView({ projectId, steps, onEdited, onUndo }: CodeViewProps) {
  const { t } = useTranslation();
  const titleOf = useStepTitle();
  const newestId = steps[0]?.id;
  const [view, setView] = useState<CodeViewResponse | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [lastEdit, setLastEdit] = useState<LastEdit | null>(null);
  const [undoing, setUndoing] = useState(false);

  const load = useCallback(() => {
    setErrorKey(null);
    api
      .codeView(projectId)
      .then(setView)
      .catch((e: unknown) => setErrorKey(errorKeyOf(e)));
  }, [projectId]);

  // Reload when the newest step changes (a new AI change, an edit, an undo, a restore).
  useEffect(() => {
    setEditing(null);
    load();
  }, [load, newestId]);

  const apply = async (target: EditTarget, newValue: string): Promise<string | null> => {
    const before = steps[0];
    try {
      const res = await api.editCode(projectId, {
        file: target.file,
        line: target.line.no ?? 1,
        column: target.literal.column,
        oldValue: target.literal.raw,
        newValue,
      });
      if (before) setLastEdit({ from: target.literal.raw, to: res.value, before });
      setEditing(null);
      await onEdited(res);
      return null;
    } catch (e) {
      return translateErrorKey(t, errorKeyOf(e));
    }
  };

  const undo = async () => {
    if (!lastEdit) return;
    setUndoing(true);
    try {
      await onUndo(lastEdit.before);
      setLastEdit(null);
    } finally {
      setUndoing(false);
    }
  };

  return (
    <div className="codeview">
      <h2 className="panel-title">{t('learn:code.title')}</h2>
      <p className="muted">
        <GlossaryText text={t('learn:code.intro')} />
      </p>

      {lastEdit && (
        <div className="codeview__undo" role="status">
          <span>
            ✅ {t('learn:code.edit.saved', { old: lastEdit.from, new: lastEdit.to })}{' '}
            <span className="muted">{t('learn:code.edit.history')}</span>
          </span>
          <button
            type="button"
            className="btn btn--small"
            disabled={undoing}
            onClick={() => void undo()}
          >
            ↩ {t('learn:code.edit.undo')}
          </button>
        </div>
      )}

      {errorKey && (
        <div className="card card--notice" role="alert">
          <p>{t('learn:code.loadError')}</p>
          <button type="button" className="btn btn--small" onClick={load}>
            {t('common:actions.retry')}
          </button>
        </div>
      )}
      {!errorKey && view === null && <Spinner label={t('common:loading')} />}

      {view && !view.step && (
        <div className="empty">
          <p>{t('learn:code.empty')}</p>
          <p className="muted">{t('learn:code.emptyHint')}</p>
        </div>
      )}

      {view?.step && (
        <>
          <p className="codeview__step">
            <span aria-hidden="true">✨</span>{' '}
            {t('learn:code.lastChange', { index: view.step.index, title: titleOf(view.step) })}
          </p>
          {view.files.length === 0 && <p className="empty">{t('learn:code.noFiles')}</p>}
          {view.files.map((file) => (
            <CodeFile
              key={file.path}
              file={file}
              editing={editing}
              onEdit={setEditing}
              onApply={apply}
            />
          ))}
        </>
      )}
    </div>
  );
}

/** Text of a line note: written by the AI in both languages, or an i18n key of the studio. */
export function annotationText(
  annotation: CodeAnnotation,
  locale: 'fr' | 'en',
  t: TFunction,
): string | undefined {
  if (annotation.text) {
    return (
      pickText(annotation.text, locale) ?? pickText(annotation.text, locale === 'fr' ? 'en' : 'fr')
    );
  }
  if (annotation.key) return t(annotation.key, annotation.params ?? {});
  return undefined;
}

interface CodeFileProps {
  file: CodeFileView;
  editing: EditTarget | null;
  onEdit: (target: EditTarget | null) => void;
  onApply: (target: EditTarget, newValue: string) => Promise<string | null>;
}

function CodeFile({ file, editing, onEdit, onApply }: CodeFileProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <section className="codefile" aria-label={file.path}>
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
            const note = line.annotation ? annotationText(line.annotation, locale, t) : undefined;
            const isEditing = editing !== null && editing.line === line;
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
                  <code className="codeline__text">
                    {renderLine(line, (literal) => (
                      <button
                        key={literal.column}
                        type="button"
                        className={`code-lit code-lit--${literal.kind}`}
                        aria-label={t('learn:code.edit.open', { value: literal.raw })}
                        title={t('learn:code.edit.open', { value: literal.raw })}
                        onClick={() => onEdit({ file: file.path, line, literal })}
                      >
                        {literal.raw}
                      </button>
                    ))}
                  </code>
                </div>
                {note && (
                  <p className="codeline__note">
                    <span aria-hidden="true">💬</span>{' '}
                    <span className="visually-hidden">{t('learn:code.noteLabel')}: </span>
                    <GlossaryText text={note} />
                  </p>
                )}
                {isEditing && (
                  <LiteralEditor
                    target={editing}
                    onClose={() => onEdit(null)}
                    onApply={(value) => onApply(editing, value)}
                  />
                )}
              </div>
            );
          })}
        </div>
      ))}
      {file.truncated && <p className="muted">{t('learn:code.truncated')}</p>}
    </section>
  );
}

/** The text of a line with each editable value replaced by `renderLiteral`. */
function renderLine(line: CodeLine, renderLiteral: (literal: CodeLiteral) => ReactNode): ReactNode {
  if (!line.literals?.length) return line.text || ' ';
  const parts: ReactNode[] = [];
  let at = 0;
  for (const literal of [...line.literals].sort((a, b) => a.column - b.column)) {
    if (literal.column < at) continue;
    parts.push(line.text.slice(at, literal.column), renderLiteral(literal));
    at = literal.column + literal.raw.length;
  }
  parts.push(line.text.slice(at));
  return parts;
}

/** `0xff8800` or `#ff8800` as the `#rrggbb` an <input type="color"> wants. */
const toColorInput = (raw: string) => `#${raw.replace(/^(#|0[xX])/, '').toLowerCase()}`;

interface LiteralEditorProps {
  target: EditTarget;
  onClose: () => void;
  onApply: (value: string) => Promise<string | null>;
}

function LiteralEditor({ target, onClose, onApply }: LiteralEditorProps) {
  const { t } = useTranslation();
  const id = useId();
  const { literal } = target;
  const [value, setValue] = useState(
    literal.kind === 'color' ? toColorInput(literal.raw) : literal.raw,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (literal.kind === 'number' && !/^-?\d+(\.\d+)?$/.test(value.trim())) {
      setError(t('learn:code.edit.invalidNumber'));
      return;
    }
    setBusy(true);
    setError(null);
    const failure = await onApply(value.trim());
    setBusy(false);
    if (failure) setError(failure);
  };

  return (
    <form
      className="literal-editor"
      onSubmit={(e) => void submit(e)}
      aria-label={t('learn:code.edit.title', { value: literal.raw })}
    >
      <label htmlFor={id}>{t('learn:code.edit.label')}</label>
      {literal.kind === 'number' && (
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value.replace(',', '.'))}
        />
      )}
      {literal.kind === 'boolean' && (
        <select id={id} value={value} onChange={(e) => setValue(e.target.value)}>
          <option value="true">{t('learn:code.edit.true')}</option>
          <option value="false">{t('learn:code.edit.false')}</option>
        </select>
      )}
      {literal.kind === 'color' && (
        <input id={id} type="color" value={value} onChange={(e) => setValue(e.target.value)} />
      )}
      <button type="submit" className="btn btn--small btn--primary" disabled={busy}>
        {t('learn:code.edit.apply')}
      </button>
      <button type="button" className="btn btn--small btn--ghost" onClick={onClose}>
        {t('learn:code.edit.close')}
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}
