import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { LanguageSwitcher } from './LanguageSwitcher';

interface HeaderProps {
  /** Project title block shown in the middle (studio). */
  title?: ReactNode;
  actions?: ReactNode;
}

export function Header({ title, actions }: HeaderProps) {
  const { t } = useTranslation();
  return (
    <header className="app-header">
      <Link to="/" className="brand" aria-label={t('common:actions.home')}>
        <span className="brand__logo" aria-hidden="true">
          🎮
        </span>
        <span className="brand__name">{t('common:app.name')}</span>
      </Link>
      {title && <div className="app-header__title">{title}</div>}
      <div className="app-header__actions">
        {actions}
        <Link to="/status" className="header-link" title={t('quota:statusPage.title')}>
          <span aria-hidden="true">🤖</span>
          <span className="header-link__text">{t('common:actions.status')}</span>
        </Link>
        <LanguageSwitcher />
      </div>
    </header>
  );
}
