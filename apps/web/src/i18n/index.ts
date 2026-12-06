import { DEFAULT_LOCALE, LocaleSchema, type Locale } from '@game-builder/shared';
import i18next, { type i18n as I18nInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

export const LANG_STORAGE_KEY = 'gb.lang';
export const NAMESPACES = [
  'common',
  'studio',
  'wizard',
  'projects',
  'params',
  'templates',
  'quota',
  'errors',
  'glossary',
  'facts',
  'learn',
] as const;

const modules = import.meta.glob('../locales/*/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, Record<string, unknown>>;

/** Collect `locales/<lng>/<ns>.json` into the i18next resources shape. */
export function buildResources(): Record<string, Record<string, Record<string, unknown>>> {
  const resources: Record<string, Record<string, Record<string, unknown>>> = {};
  for (const [path, content] of Object.entries(modules)) {
    const match = /locales\/([^/]+)\/([^/]+)\.json$/.exec(path);
    if (!match) continue;
    const [, lng, ns] = match as unknown as [string, string, string];
    (resources[lng] ??= {})[ns] = content;
  }
  return resources;
}

export function getStoredLanguage(): Locale {
  try {
    const parsed = LocaleSchema.safeParse(localStorage.getItem(LANG_STORAGE_KEY));
    if (parsed.success) return parsed.data;
  } catch {
    // localStorage can be unavailable (private mode): fall back to the default language.
  }
  return DEFAULT_LOCALE;
}

export function createI18n(lng: Locale = getStoredLanguage()): I18nInstance {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    resources: buildResources(),
    lng,
    fallbackLng: DEFAULT_LOCALE,
    supportedLngs: LocaleSchema.options,
    ns: [...NAMESPACES],
    defaultNS: 'common',
    nsSeparator: ':',
    keySeparator: '.',
    interpolation: { escapeValue: false },
    initAsync: false,
    returnNull: false,
  });
  instance.on('languageChanged', (next) => {
    if (typeof document !== 'undefined') document.documentElement.lang = next;
  });
  if (typeof document !== 'undefined') document.documentElement.lang = lng;
  return instance;
}

export const i18n = createI18n();

/** Switch the UI language and remember the choice. */
export async function setLanguage(lng: Locale): Promise<void> {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lng);
  } catch {
    // Not persisted: the choice still applies for this session.
  }
  await i18n.changeLanguage(lng);
}

/** Current UI language as a validated Locale. */
export function currentLocale(instance: I18nInstance = i18n): Locale {
  const parsed = LocaleSchema.safeParse(instance.resolvedLanguage ?? instance.language);
  return parsed.success ? parsed.data : DEFAULT_LOCALE;
}
