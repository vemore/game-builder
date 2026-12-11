import { describe, expect, it } from 'vitest';
import { GameConfigSchema, isParamVisible, paramLabelKey } from './game-config';

describe('isParamVisible (GB-132)', () => {
  const layout = { key: 'worldLayout', value: 'streets' };
  const rule = { visibleWhen: { key: 'worldLayout', in: ['island', 'plain'] } };

  it('shows a parameter without a rule', () => {
    expect(isParamVisible({}, [layout])).toBe(true);
  });
  it('shows it only while the named parameter has a listed value', () => {
    expect(isParamVisible(rule, [layout])).toBe(false);
    expect(isParamVisible(rule, [{ ...layout, value: 'plain' }])).toBe(true);
  });
  it('never hides a parameter whose rule names an unknown parameter', () => {
    expect(isParamVisible(rule, [{ key: 'other', value: 'x' }])).toBe(true);
  });
  it('is accepted by the config schema and survives a parse', () => {
    const cfg = GameConfigSchema.parse({
      schemaVersion: 1,
      params: [
        {
          key: 'hilliness',
          type: 'number',
          group: 'world',
          labelKey: 'a:b',
          explainKey: 'a:c',
          min: 0,
          max: 5,
          step: 1,
          default: 2,
          value: 2,
          ...rule,
        },
      ],
    });
    expect(cfg.params[0]?.visibleWhen).toEqual(rule.visibleWhen);
  });
});

describe('paramLabelKey (GB-149)', () => {
  const param = {
    labelKey: 'p:default',
    labelKeyWhen: { key: 'mapLayout', labels: { space: 'p:space' } },
  };
  it('uses the label of the current value, else the default one', () => {
    expect(paramLabelKey(param, [{ key: 'mapLayout', value: 'space' }])).toBe('p:space');
    expect(paramLabelKey(param, [{ key: 'mapLayout', value: 'open' }])).toBe('p:default');
    expect(paramLabelKey(param, [])).toBe('p:default');
    expect(paramLabelKey({ labelKey: 'p:x' }, [])).toBe('p:x');
  });
});
