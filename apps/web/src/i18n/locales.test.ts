import { WIZARD_STEPS } from '@game-builder/shared';
import { describe, expect, it } from 'vitest';
import { buildResources, NAMESPACES } from './index';

interface WizardBag {
  title?: string;
  choices?: Record<string, { label?: string; explain?: string }>;
}

function flatten(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [prefix];
  return Object.entries(value as Record<string, unknown>)
    .filter(([key]) => !key.startsWith('_'))
    .flatMap(([key, child]) => flatten(child, prefix ? `${prefix}.${key}` : key));
}

describe('locales', () => {
  const resources = buildResources();

  it.each(NAMESPACES)('namespace %s has identical keys in fr and en', (ns) => {
    const fr = flatten(resources.fr?.[ns]).sort();
    const en = flatten(resources.en?.[ns]).sort();
    expect(en).toEqual(fr);
  });

  it('has no empty translation', () => {
    for (const lng of ['fr', 'en']) {
      for (const ns of NAMESPACES) {
        const bag = resources[lng]?.[ns] as Record<string, unknown>;
        const walk = (node: unknown, path: string) => {
          if (typeof node === 'string') expect(node.trim(), `${lng}:${ns}.${path}`).not.toBe('');
          else if (node && typeof node === 'object')
            for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
        };
        walk(bag, '');
      }
    }
  });

  it('covers every wizard step and choice of the shared catalogue', () => {
    for (const lng of ['fr', 'en']) {
      const wizard = resources[lng]?.wizard as Record<string, WizardBag>;
      for (const step of WIZARD_STEPS) {
        expect(wizard[step.id]?.title, `${lng} ${step.id}.title`).toBeTruthy();
        for (const choice of step.choices) {
          expect(wizard[step.id]?.choices?.[choice.id]?.label, `${lng} ${choice.id}`).toBeTruthy();
          expect(
            wizard[step.id]?.choices?.[choice.id]?.explain,
            `${lng} ${choice.id}`,
          ).toBeTruthy();
        }
      }
    }
  });
});
