import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL_HEIGHT,
  MODEL_ROLES,
  PACK_MODEL_ITEMS,
  roleOfModelSlot,
} from './pack-models';

describe('hand-picked 3D models (GB-117)', () => {
  it('reads the role of a slot key', () => {
    expect(roleOfModelSlot('landmark')).toBe('landmark');
    expect(roleOfModelSlot('landmark3')).toBe('landmark');
    expect(roleOfModelSlot('prop2')).toBe('prop');
    expect(roleOfModelSlot('border')).toBe('border');
    expect(roleOfModelSlot('tree')).toBeNull();
    expect(roleOfModelSlot('hero')).toBeNull();
    expect(roleOfModelSlot('sky')).toBeNull();
    expect(roleOfModelSlot('landmarks')).toBeNull();
  });

  it('lists glTF files only, and never tiles, roads, floors or templates', () => {
    for (const [pack, roles] of Object.entries(PACK_MODEL_ITEMS)) {
      for (const role of Object.keys(roles)) expect(MODEL_ROLES).toContain(role);
      for (const items of Object.values(roles)) {
        for (const item of items ?? []) {
          expect(item.file, pack).toMatch(/\.(glb|gltf)$/);
          const name = item.file.split('/').pop()!.toLowerCase();
          for (const bad of ['road', 'floor', 'tile', 'template-', 'roof', 'window'])
            expect(name, `${pack}/${item.file}`).not.toContain(bad);
          if (item.height !== undefined) expect(item.height).toBeGreaterThan(0);
        }
      }
    }
  });

  it('only floats the models made for the sea', () => {
    const floating = Object.entries(PACK_MODEL_ITEMS).flatMap(([pack, roles]) =>
      Object.values(roles).flatMap((items) =>
        (items ?? []).filter((i) => i.water).map((i) => `${pack}/${i.file}`),
      ),
    );
    expect(floating.length).toBeGreaterThan(0);
    for (const f of floating) expect(f).toMatch(/watercraft|pirate/);
    expect(DEFAULT_MODEL_HEIGHT.landmark).toBeGreaterThan(DEFAULT_MODEL_HEIGHT.prop);
  });
});
