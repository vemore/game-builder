import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/node_modules/**',
      'data/**',
      'templates/**/vendor/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // The recorder passes small functions to page.evaluate: they run in the browser.
    files: ['tools/previews/**/*.mjs', 'tools/smoke/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}', 'templates/**/*.{js,ts}'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Phaser games load the engine as a UMD global (<script src="/vendor/phaser.js">).
    files: ['templates/**/*.js'],
    languageOptions: { globals: { Phaser: 'readonly' } },
  },
);
