import { Fragment, useCallback, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { splitGlossary } from './glossary';
import { useGlossary } from './GlossaryProvider';

interface GlossaryTextProps {
  text: string;
  /**
   * Set when the text sits inside a button or a link (a choice card): a word can then only be a
   * plain clickable span, since interactive elements cannot be nested.
   */
  nested?: boolean;
}

/**
 * Text in which every glossary word is underlined and opens its tooltip on click. The only
 * component to use for a user-facing string that may contain a glossary word.
 */
export function GlossaryText({ text, nested = false }: GlossaryTextProps) {
  const nodes = useGlossaryNodes();
  return <>{nodes(text, 'g', nested)}</>;
}

/** Build the nodes of a text with its glossary words linked (`(text, key) => nodes`). */
export function useGlossaryNodes(): (text: string, key: string, nested?: boolean) => ReactNode[] {
  const ctx = useGlossary();
  const { t } = useTranslation();
  const open = ctx?.open;
  const glossary = ctx?.glossary;
  const hint = t('learn:gloss.openHint');
  return useCallback(
    (text, key, nested = false) => {
      if (!glossary || !open) return [text];
      return splitGlossary(text, glossary).map((part, i) => {
        if (typeof part === 'string') return <Fragment key={`${key}-${i}`}>{part}</Fragment>;
        return nested ? (
          <span
            key={`${key}-${i}`}
            className="gloss gloss--nested"
            data-gloss={part.id}
            title={hint}
            aria-description={hint}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              open(part.id, e.currentTarget);
            }}
          >
            {part.text}
          </span>
        ) : (
          <button
            key={`${key}-${i}`}
            type="button"
            className="gloss"
            data-gloss={part.id}
            title={hint}
            aria-description={hint}
            onClick={(e) => {
              // A word inside a clickable card must not pick the card.
              e.stopPropagation();
              open(part.id, e.currentTarget);
            }}
          >
            {part.text}
          </button>
        );
      });
    },
    [glossary, open, hint],
  );
}
