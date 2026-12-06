import type { GlossaryEntryText, Locale } from '@game-builder/shared';
import enGlossary from '../../../web/src/locales/en/glossary.json' with { type: 'json' };
import frGlossary from '../../../web/src/locales/fr/glossary.json' with { type: 'json' };

/**
 * The reviewed glossary of the web app (bundled at build time). The server only uses it to tell
 * the AI which words the studio underlines and explains for the child.
 */
const GLOSSARY: Record<Locale, { terms: Record<string, GlossaryEntryText> }> = {
  fr: frGlossary,
  en: enGlossary,
};

/** Names of the glossary terms in the given language, e.g. "asset, sprite, bibliothèque". */
export function glossaryWords(locale: Locale): string {
  const { terms } = GLOSSARY[locale] ?? GLOSSARY.fr;
  return Object.values(terms)
    .map((entry) => entry.term)
    .join(', ');
}
