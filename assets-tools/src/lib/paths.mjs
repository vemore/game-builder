import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** assets-tools/ directory. */
export const TOOLS_DIR = path.resolve(here, '..', '..');
/** Repository root. */
export const REPO_ROOT = path.resolve(TOOLS_DIR, '..');

/** Data volume root (data/ by default, overridable for the container). */
export function dataDir() {
  return path.resolve(
    process.env.GAME_BUILDER_DATA_DIR ??
      process.env.GB_DATA_DIR ??
      process.env.DATA_DIR ??
      path.join(REPO_ROOT, 'data'),
  );
}

/** Shared asset libraries root: <data>/assets. */
export function assetsDir() {
  return path.join(dataDir(), 'assets');
}

export const SOURCES_FILE = path.join(TOOLS_DIR, 'sources.json');
export const LOCK_FILE = path.join(TOOLS_DIR, 'checksums.lock.json');
