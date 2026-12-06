import type { Locale } from '@game-builder/shared';
import { useTranslation } from 'react-i18next';
import { currentLocale } from './index';

/** Current UI language, re-rendering on change. */
export function useLocale(): Locale {
  const { i18n } = useTranslation();
  return currentLocale(i18n);
}

/** BCP-47 tag for the Web Speech API. */
export function speechLang(locale: Locale): string {
  return locale === 'fr' ? 'fr-FR' : 'en-US';
}
