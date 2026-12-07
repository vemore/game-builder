import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Find the folder of an installed package (works with hoisted npm workspaces). */
export function packageDir(name: string, rootDir: string): string | null {
  // From the repository root first, then from the server's own location.
  for (const base of [join(rootDir, 'package.json'), fileURLToPath(import.meta.url)]) {
    try {
      return dirname(createRequire(base).resolve(`${name}/package.json`));
    } catch {
      // Package with an "exports" map hiding package.json: walk up node_modules folders.
    }
    let dir = dirname(base);
    for (;;) {
      const candidate = join(dir, 'node_modules', name);
      if (existsSync(join(candidate, 'package.json'))) return candidate;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return null;
}

export interface VendorMap {
  /** Exact files: URL path under /vendor/ -> absolute file. */
  files: Map<string, string>;
  /** Directory served under /vendor/three-addons/. */
  threeAddonsDir: string | null;
}

/**
 * Fixed allowlist of local libraries served under /vendor (docs/CONTRACTS.md B.2). Nothing else
 * from node_modules is reachable.
 */
export function buildVendorMap(
  rootDir: string,
  templatesDir: string,
  options: { testHook?: boolean } = {},
): VendorMap {
  const files = new Map<string, string>();
  const phaser = packageDir('phaser', rootDir);
  if (phaser) files.set('phaser.js', join(phaser, 'dist', 'phaser.js'));
  const three = packageDir('three', rootDir);
  if (three) {
    files.set('three.module.js', join(three, 'build', 'three.module.js'));
    files.set('three.core.js', join(three, 'build', 'three.core.js'));
  }
  files.set('gb-bridge.js', join(templatesDir, '_shared', 'gb-bridge.js'));
  files.set('gb-touch.js', join(templatesDir, '_shared', 'gb-touch.js'));
  files.set('gb-hero.js', join(templatesDir, '_shared', 'gb-hero.js'));
  files.set('gb-anim.js', join(templatesDir, '_shared', 'gb-anim.js'));
  files.set('gb-style.js', join(templatesDir, '_shared', 'gb-style.js'));
  // GB-042: the test hook exists only where GB_TEST_HOOK is set (never in the deployed container).
  if (options.testHook) files.set('gb-test.js', join(templatesDir, '_shared', 'gb-test.js'));
  return { files, threeAddonsDir: three ? join(three, 'examples', 'jsm') : null };
}
