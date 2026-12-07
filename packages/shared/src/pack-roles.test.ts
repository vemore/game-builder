import { describe, expect, it } from 'vitest';
import { PACK_ROLE_ITEMS, THEME_ROLES, roleOfSlot } from './pack-roles';

describe('pack roles', () => {
  it('reads the role of a template slot key', () => {
    expect(roleOfSlot('enemy')).toBe('enemy');
    expect(roleOfSlot('decor2')).toBe('decor');
    expect(roleOfSlot('hero')).toBeNull();
    expect(roleOfSlot('background')).toBeNull();
  });

  it('only lists relative pictures of known roles', () => {
    for (const [pack, roles] of Object.entries(PACK_ROLE_ITEMS)) {
      expect(pack).toMatch(/^[a-z0-9-]+$/);
      for (const [role, items] of Object.entries(roles)) {
        expect(THEME_ROLES).toContain(role);
        for (const item of items ?? []) {
          expect(item.frames.length).toBeGreaterThan(0);
          for (const frame of item.frames) {
            expect(frame).toMatch(/\.png$/);
            expect(frame.startsWith('/')).toBe(false);
            expect(frame.split('/')).not.toContain('..');
          }
        }
      }
    }
  });
});
