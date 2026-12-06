import type { TFunction } from 'i18next';

/**
 * Server-provided keys are full "namespace:path" keys. Tolerate bare keys by assuming the
 * "errors" namespace, and fall back to a generic message when nothing matches.
 */
export function translateErrorKey(t: TFunction, key: string | undefined): string {
  if (!key) return t('errors:unknown');
  const full = key.includes(':') ? key : `errors:${key}`;
  return t(full, { defaultValue: t('errors:unknown') });
}

/** Turn "platformer-2d.gravity.label" into a readable fallback ("Gravity") when no translation exists. */
export function humanizeKey(key: string): string {
  const parts = key.split(':').pop()?.split('.') ?? [];
  const name = parts.length > 1 ? parts[parts.length - 2] : parts[0];
  const spaced = (name ?? key).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
