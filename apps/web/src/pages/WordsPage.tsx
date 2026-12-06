import { GLOSSARY_CATEGORIES } from '@game-builder/shared';
import { useTranslation } from 'react-i18next';
import { Header } from '../components/Header';
import { LearningNav } from '../components/LearningNav';
import { useLocale } from '../i18n/useLocale';
import { useGlossary, useLearning } from '../learning';
import { fillGame } from '../learning/GlossaryPopover';
import { formatRelative } from '../utils/time';

/** "Mes mots": the glossary words the child has opened, with their full definition. */
export function WordsPage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const ctx = useGlossary();
  const { state } = useLearning();
  const terms = ctx?.glossary.terms ?? [];
  const found = terms.filter((term) => state.words[term.id]).length;

  return (
    <div className="app">
      <Header />
      <main className="learning-page">
        <LearningNav />
        <h1>{t('learn:words.title')}</h1>
        <p className="muted">{t('learn:words.intro')}</p>
        <p className="learning-page__progress" role="status">
          {t('learn:words.progress', { count: found, total: terms.length })}
        </p>
        {found === 0 && <p className="empty">{t('learn:words.empty')}</p>}

        {GLOSSARY_CATEGORIES.map((category) => {
          const inCategory = terms.filter((term) => term.category === category);
          if (inCategory.length === 0) return null;
          const known = inCategory.filter((term) => state.words[term.id]);
          const unknown = inCategory.filter((term) => !state.words[term.id]);
          return (
            <section key={category} className="word-group">
              <h2>{t(`learn:words.categories.${category}`)}</h2>
              <ul className="word-list">
                {known.map((term) => (
                  <li key={term.id} className="word-card">
                    <h3>{term.term}</h3>
                    <p>{term.short}</p>
                    <p className="word-card__example">
                      <strong>{t('learn:words.example')}</strong>{' '}
                      {fillGame(term.example, ctx?.game ?? null, t('learn:gloss.yourGame'))}
                    </p>
                    <details>
                      <summary>{t('learn:words.more')}</summary>
                      <p>{term.more}</p>
                    </details>
                    <p className="muted word-card__date">
                      {t('learn:words.discoveredOn', {
                        when: formatRelative(state.words[term.id] ?? '', locale),
                      })}
                    </p>
                  </li>
                ))}
              </ul>
              {unknown.length > 0 && (
                <div className="word-todo">
                  <span className="muted">{t('learn:words.toDiscover')} :</span>
                  {unknown.map((term) => (
                    <button
                      key={term.id}
                      type="button"
                      className="chip-btn"
                      title={t('learn:words.toDiscoverHint')}
                      onClick={(e) => ctx?.open(term.id, e.currentTarget)}
                    >
                      {term.term}
                    </button>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </main>
    </div>
  );
}
