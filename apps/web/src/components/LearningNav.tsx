import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';

/** Switch between the two learning pages: "My words" and "What I learned". */
export function LearningNav() {
  const { t } = useTranslation();
  return (
    <nav className="learning-nav" aria-label={t('learn:nav.learned')}>
      <NavLink to="/words" className="learning-nav__link">
        📖 {t('learn:nav.words')}
      </NavLink>
      <NavLink to="/learned" className="learning-nav__link">
        🌟 {t('learn:nav.learned')}
      </NavLink>
    </nav>
  );
}
