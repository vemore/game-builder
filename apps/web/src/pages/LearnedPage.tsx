import { GLOSSARY_CATEGORIES } from '@game-builder/shared';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Header } from '../components/Header';
import { LearningNav } from '../components/LearningNav';
import { useLocale } from '../i18n/useLocale';
import { BADGES, GlossaryText, useGlossary, useLearning } from '../learning';
import { formatRelative } from '../utils/time';

/** "Ce que j'ai appris": light progress, badges and the ideas explained, with no grade. */
export function LearnedPage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const ctx = useGlossary();
  const { state } = useLearning();
  const terms = ctx?.glossary.terms ?? [];
  const found = terms.filter((term) => state.words[term.id]).length;
  const stats = [
    { id: 'words', emoji: '📖', value: found },
    { id: 'games', emoji: '🎮', value: state.counters.games },
    { id: 'aiChanges', emoji: '✨', value: state.counters.aiChanges },
    { id: 'codeEdits', emoji: '🧑‍💻', value: state.counters.codeEdits },
  ] as const;

  return (
    <div className="app">
      <Header />
      <main className="learning-page">
        <LearningNav />
        <h1>{t('learn:learned.title')}</h1>
        <p className="muted">{t('learn:learned.intro')}</p>

        <ul className="stat-list">
          {stats.map((stat) => (
            <li key={stat.id} className="stat">
              <span className="stat__emoji" aria-hidden="true">
                {stat.emoji}
              </span>
              <strong className="stat__value">{stat.value}</strong>
              <span>{t(`learn:learned.stats.${stat.id}`)}</span>
            </li>
          ))}
        </ul>

        <section>
          <h2>{t('learn:learned.badgesTitle')}</h2>
          <ul className="badge-list">
            {BADGES.map((badge) => {
              const earnedAt = state.badges[badge.id];
              return (
                <li key={badge.id} className={`badge${earnedAt ? ' is-earned' : ''}`}>
                  <span className="badge__emoji" aria-hidden="true">
                    {earnedAt ? badge.emoji : '🔒'}
                  </span>
                  <strong>{t(`learn:badges.items.${badge.id}.name`)}</strong>
                  <span className="badge__desc">
                    {t(`learn:badges.items.${badge.id}.description`)}
                  </span>
                  <span className="chip">
                    {earnedAt
                      ? t('learn:badges.earnedOn', { when: formatRelative(earnedAt, locale) })
                      : t('learn:badges.locked')}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h2>{t('learn:learned.conceptsTitle')}</h2>
          {state.concepts.length === 0 ? (
            <p className="empty">{t('learn:learned.conceptsEmpty')}</p>
          ) : (
            <ul className="concept-list">
              {state.concepts.map((concept) => (
                <li key={concept.at + concept.text} className="concept-card">
                  <GlossaryText text={concept.text} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2>{t('learn:learned.categoriesTitle')}</h2>
          <ul className="progress-list">
            {GLOSSARY_CATEGORIES.map((category) => {
              const inCategory = terms.filter((term) => term.category === category);
              const done = inCategory.filter((term) => state.words[term.id]).length;
              return (
                <li key={category}>
                  <span>{t(`learn:words.categories.${category}`)}</span>
                  <progress value={done} max={Math.max(inCategory.length, 1)} />
                  <span className="muted">
                    {done} / {inCategory.length}
                  </span>
                </li>
              );
            })}
          </ul>
          <Link to="/words" className="btn btn--small">
            {t('learn:learned.wordsLink')}
          </Link>
        </section>
      </main>
    </div>
  );
}
