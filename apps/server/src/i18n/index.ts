import type { Locale } from '@game-builder/shared';
import webEnParams from '../../../web/src/locales/en/params.json' with { type: 'json' };
import webEnProjects from '../../../web/src/locales/en/projects.json' with { type: 'json' };
import webEnTemplates from '../../../web/src/locales/en/templates.json' with { type: 'json' };
import webEnWizard from '../../../web/src/locales/en/wizard.json' with { type: 'json' };
import webFrParams from '../../../web/src/locales/fr/params.json' with { type: 'json' };
import webFrProjects from '../../../web/src/locales/fr/projects.json' with { type: 'json' };
import webFrTemplates from '../../../web/src/locales/fr/templates.json' with { type: 'json' };
import webFrWizard from '../../../web/src/locales/fr/wizard.json' with { type: 'json' };
import serverEn from './en.json' with { type: 'json' };
import serverFr from './fr.json' with { type: 'json' };

/**
 * Minimal server-side translator. The server only renders a few strings itself: the `text` of
 * step titles (commit messages) in the project language. It reuses the web app's locale files
 * (bundled at build time) so the timeline reads exactly like the UI, plus a small "server"
 * namespace for titles the web namespaces do not cover.
 */
type Tree = { [key: string]: string | Tree };

const RESOURCES: Record<Locale, Record<string, Tree>> = {
  fr: {
    projects: webFrProjects as Tree,
    wizard: webFrWizard as Tree,
    params: webFrParams as Tree,
    templates: webFrTemplates as Tree,
    server: serverFr as Tree,
  },
  en: {
    projects: webEnProjects as Tree,
    wizard: webEnWizard as Tree,
    params: webEnParams as Tree,
    templates: webEnTemplates as Tree,
    server: serverEn as Tree,
  },
};

function lookup(locale: Locale, key: string): string | undefined {
  const [ns, path] = key.includes(':') ? (key.split(':', 2) as [string, string]) : ['server', key];
  let node: string | Tree | undefined = RESOURCES[locale][ns];
  for (const part of path.split('.')) {
    if (!node || typeof node === 'string') return undefined;
    node = node[part];
  }
  return typeof node === 'string' ? node : undefined;
}

/** True when the key exists in the given locale. */
export function hasKey(locale: Locale, key: string): boolean {
  return lookup(locale, key) !== undefined;
}

/**
 * Translate `ns:path.to.key` with `{{name}}` interpolation. Falls back to French, then to
 * `fallback` (or the key itself).
 */
export function t(
  locale: Locale,
  key: string,
  params: Record<string, string | number> = {},
  fallback?: string,
): string {
  const template = lookup(locale, key) ?? lookup('fr', key) ?? fallback ?? key;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) =>
    name in params ? String(params[name]) : '',
  );
}
