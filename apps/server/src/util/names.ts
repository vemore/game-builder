import { randomBytes } from 'node:crypto';

/** Lowercase ASCII slug: accents removed, anything else becomes '-'. */
export function slugify(input: string, maxLength = 40): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
}

/** New project id: "<slug>-<4 hex>" (always matches ProjectIdSchema). */
export function newProjectId(name: string): string {
  const base = slugify(name, 40) || 'jeu';
  return `${base}-${randomBytes(2).toString('hex')}`;
}

/** Safe file base name for uploads (no extension, no path, ASCII only). */
export function sanitizeFileBase(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const withoutExt = base.replace(/\.[^.]*$/, '');
  return slugify(withoutExt, 48) || 'image';
}
