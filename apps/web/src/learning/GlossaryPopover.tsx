import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { GlossaryTerm } from './glossary';

interface GlossaryPopoverProps {
  term: GlossaryTerm;
  anchor: HTMLElement;
  isNew: boolean;
  game: string | null;
  onClose: () => void;
}

const MARGIN = 8;

/** Fill `{{game}}` in a definition's example with the name of the child's game. */
export function fillGame(text: string, game: string | null, fallback: string): string {
  return text.replace(/\{\{\s*game\s*\}\}/g, game?.trim() || fallback);
}

/**
 * The tooltip of a glossary word: simple definition, an example from the child's game and a
 * "learn more" paragraph. Opens next to the word, closes with Escape, a click outside or the
 * close button.
 */
export function GlossaryPopover({ term, anchor, isNew, game, onClose }: GlossaryPopoverProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const rect = anchor.getBoundingClientRect();
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    const left = Math.max(
      MARGIN,
      Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - MARGIN),
    );
    const below = rect.bottom + 6;
    const top =
      below + height > window.innerHeight - MARGIN && rect.top - height - 6 > MARGIN
        ? rect.top - height - 6
        : Math.max(MARGIN, Math.min(below, window.innerHeight - height - MARGIN));
    setPos({ top, left });
  }, [anchor, term.id, more]);

  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (panel.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [anchor, onClose]);

  const example = fillGame(term.example, game, t('learn:gloss.yourGame'));

  return createPortal(
    <div
      ref={panel}
      className="gloss-pop"
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}
    >
      <div className="gloss-pop__head">
        <h3 id={titleId} className="gloss-pop__term">
          {term.term}
        </h3>
        {isNew && <span className="chip chip--sun">{t('learn:gloss.new')}</span>}
        <button
          type="button"
          className="icon-btn gloss-pop__close"
          aria-label={t('common:actions.close')}
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      <p className="gloss-pop__short">{term.short}</p>
      <p className="gloss-pop__example">
        <strong>{t('learn:gloss.example')}</strong> {example}
      </p>
      {more && <p className="gloss-pop__more">{term.more}</p>}
      <div className="gloss-pop__actions">
        <button
          type="button"
          className="btn btn--small"
          aria-expanded={more}
          onClick={() => setMore((v) => !v)}
        >
          {more ? t('learn:gloss.lessInfo') : t('learn:gloss.moreInfo')}
        </button>
        <Link to="/words" className="btn btn--small btn--ghost" onClick={onClose}>
          {t('learn:gloss.seeMyWords')}
        </Link>
      </div>
    </div>,
    document.body,
  );
}
