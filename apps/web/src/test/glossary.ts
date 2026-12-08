import { i18n } from '../i18n';
import { loadGlossary, splitGlossary } from '../learning/glossary';

/**
 * Glossary words written in the visible text of `root` that are NOT clickable (not inside a
 * `.gloss` element; words inside a button or link are exempt, GB-050). Used to check that no glossary term reaches the screen unlinked.
 */
export function unlinkedGlossaryWords(root: HTMLElement, locale: 'fr' | 'en' = 'fr'): string[] {
  const glossary = loadGlossary(i18n, locale);
  const found: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest('.gloss, .gloss-pop, script, style, .visually-hidden, button, a'))
      continue;
    for (const part of splitGlossary(node.textContent ?? '', glossary)) {
      if (typeof part !== 'string') found.push(part.text);
    }
  }
  return found;
}
