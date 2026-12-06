import { LocaleSchema, type Locale } from '@game-builder/shared';
import { useTranslation } from 'react-i18next';
import { setLanguage } from '../i18n';
import { useLocale } from '../i18n/useLocale';

export function LanguageSwitcher() {
  const { t } = useTranslation();
  const locale = useLocale();
  return (
    <div className="lang-switch" role="group" aria-label={t('common:language.label')}>
      {LocaleSchema.options.map((lng: Locale) => (
        <button
          key={lng}
          type="button"
          className="lang-switch__btn"
          aria-pressed={locale === lng}
          lang={lng}
          title={t(`common:language.${lng}`)}
          onClick={() => void setLanguage(lng)}
        >
          {lng.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
