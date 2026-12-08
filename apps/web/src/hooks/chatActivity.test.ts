import { describe, expect, it } from 'vitest';
import { applyChatEvent, describeFile, startActivity, toolKindOf } from './chatActivity';

describe('describeFile', () => {
  it('maps game files to kid-friendly targets', () => {
    expect(describeFile('game.config.json')).toBe('config');
    expect(describeFile('assets.json')).toBe('assets');
    expect(describeFile('index.html')).toBe('page');
    expect(describeFile('src/customers.js')).toBe('customers');
    expect(describeFile('src/Player.js')).toBe('hero');
    expect(describeFile('src/enemies/bat.js')).toBe('enemies');
    expect(describeFile('src/hud.js')).toBe('ui');
    expect(describeFile('src/main.js')).toBe('scene');
    expect(describeFile('uploads/me.png')).toBe('media');
    expect(describeFile('src/whatever.js')).toBe('other');
    expect(describeFile(undefined)).toBe('other');
  });
});

describe('toolKindOf', () => {
  it('classifies the studio tools', () => {
    expect(
      [
        'Read',
        'Edit',
        'Write',
        'Glob',
        'Grep',
        'search_assets',
        'copy_asset',
        'search_heroes',
        'set_hero',
        'x',
      ].map(toolKindOf),
    ).toEqual(['read', 'edit', 'write', 'find', 'find', 'search', 'copy', 'hero', 'hero', 'other']);
  });
});

describe('applyChatEvent', () => {
  it('moves the phase forward only and logs the tool events', () => {
    let a = startActivity(1000);
    expect(a.step).toBe('understand');
    a = applyChatEvent(
      a,
      { type: 'tool', name: 'Read', phase: 'start', path: 'src/customers.js' },
      2000,
    );
    expect(a.log).toEqual([{ id: 1, kind: 'read', target: 'customers', at: 1000 }]);
    expect(a.tool?.path).toBe('src/customers.js');
    a = applyChatEvent(
      a,
      { type: 'tool', name: 'Read', phase: 'end', path: 'src/customers.js' },
      2500,
    );
    expect(a.tool).toBeNull();
    expect(a.step).toBe('imagine');
    a = applyChatEvent(a, { type: 'status', phase: 'writing' }, 3000);
    a = applyChatEvent(
      a,
      { type: 'tool', name: 'Edit', phase: 'start', path: 'game.config.json' },
      3100,
    );
    expect(a.step).toBe('write');
    // A late read does not bring the bar back.
    a = applyChatEvent(a, { type: 'tool', name: 'Read', phase: 'end' }, 3200);
    expect(a.step).toBe('write');
    a = applyChatEvent(a, { type: 'status', phase: 'validating' }, 4000);
    expect(a.step).toBe('verify');
    a = applyChatEvent(a, { type: 'status', phase: 'committing' }, 5000);
    expect(a.step).toBe('save');
    expect(a.log.map((e) => e.kind)).toEqual([
      'read',
      'writing',
      'edit',
      'validating',
      'committing',
    ]);
  });

  it('does not repeat identical consecutive entries', () => {
    let a = startActivity(0);
    for (let i = 0; i < 3; i++) {
      a = applyChatEvent(a, { type: 'tool', name: 'Glob', phase: 'start' }, i);
    }
    expect(a.log).toHaveLength(1);
  });
});
