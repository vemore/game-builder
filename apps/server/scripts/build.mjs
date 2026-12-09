// Bundle the server (and the internal workspace packages, which ship TypeScript sources) into
// dist/main.js with esbuild. Real npm dependencies stay external (resolved from node_modules at
// runtime). Prompts are copied next to the bundle.
import { cpSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const external = Object.keys(pkg.dependencies ?? {}).filter((d) => !d.startsWith('@game-builder/'));

rmSync(join(root, 'dist'), { recursive: true, force: true });
await build({
  entryPoints: {
    main: join(root, 'src', 'main.ts'),
    'classify-packs': join(root, 'src', 'classify-packs.ts'),
    'compose-packs': join(root, 'src', 'compose-packs.ts'),
  },
  outdir: join(root, 'dist'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  external: [...external, 'zod'],
  banner: {
    // Some CommonJS dependencies inside the bundle may call require().
    js: "import { createRequire as __gbCreateRequire } from 'node:module'; const require = __gbCreateRequire(import.meta.url);",
  },
  logLevel: 'info',
});
cpSync(join(root, 'src', 'prompts'), join(root, 'dist', 'prompts'), { recursive: true });
