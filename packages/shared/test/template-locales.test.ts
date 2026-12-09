import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../../../tools/sync-template-locales.mjs', import.meta.url));

describe('template locales', () => {
  it('apps/web params.json and templates.json match templates/*/locales', () => {
    // Throws (non-zero exit) when `npm run i18n:templates` was not run after a template change.
    expect(() =>
      execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' }),
    ).not.toThrow();
  });
});

describe('real templates', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { AssetSlotsFileSchema, GameConfigSchema, TemplateMetaSchema } = await import('../src');
  const root = fileURLToPath(new URL('../../../templates/', import.meta.url));
  const ids = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .map((d) => d.name);
  const read = (...p: string[]) => JSON.parse(readFileSync(join(root, ...p), 'utf8')) as unknown;

  it.each(ids)('%s matches the template contract', (id) => {
    const meta = TemplateMetaSchema.parse(read(id, 'template.json'));
    expect(meta.id).toBe(id);
    const config = GameConfigSchema.parse(read(id, 'game', 'game.config.json'));
    AssetSlotsFileSchema.parse(read(id, 'game', 'assets.json'));
    const keys = new Set(config.params.map((p) => p.key));
    for (const rule of meta.wizardMapping) {
      for (const k of Object.keys({ ...rule.set, ...(rule.otherwise ?? {}) }))
        expect(keys).toContain(k);
    }
  });
});

describe('wizard rules catalogue', async () => {
  const { readFileSync } = await import('node:fs');
  const { WIZARD_STEPS } = await import('../src');
  const rules = WIZARD_STEPS.find((s) => s.id === 'rules')!;
  const mapped = (id: string) =>
    (
      JSON.parse(
        readFileSync(new URL(`../../../templates/${id}/template.json`, import.meta.url), 'utf8'),
      ) as { wizardMapping: { when: { step: string; choice: string } }[] }
    ).wizardMapping
      .filter((r) => r.when.step === 'rules')
      .map((r) => r.when.choice);

  it.each([
    'platformer-2d',
    'topdown-2d',
    'explore-3d',
    'arcade-canvas',
    'race-2d',
    'maze-2d',
    'shooter-2d',
  ])('offers exactly the rules %s maps', (id) => {
    const offered = rules.choices
      .filter((c) => !c.templates || c.templates.includes(id as never))
      .map((c) => c.id)
      .sort();
    expect(offered).toEqual(mapped(id).sort());
  });
});
