import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

describe('hand-picked 3D models against the downloaded library (GB-117)', () => {
  const candidates = [
    process.env.DATA_DIR ? join(process.env.DATA_DIR, 'assets/manifest.json') : '',
    join(process.cwd(), 'data/assets/manifest.json'),
    join(process.cwd(), '../../data/assets/manifest.json'),
  ].filter(Boolean);
  const manifestPath = candidates.find((p) => existsSync(p));

  it.skipIf(!manifestPath)('only lists files present in the manifest', () => {
    const manifest = JSON.parse(readFileSync(manifestPath!, 'utf8')) as {
      entries: { path: string }[];
    };
    const known = new Set(manifest.entries.map((e) => e.path));
    // A partial library (a dev checkout) lacks whole packs: only check the packs it has.
    const knownPacks = new Set(manifest.entries.map((e) => e.path.split('/')[0]));
    const missing: string[] = [];
    for (const [pack, roles] of Object.entries(PACK_MODEL_ITEMS)) {
      if (!knownPacks.has(pack)) continue;
      for (const items of Object.values(roles)) {
        for (const item of items ?? []) {
          if (!known.has(`${pack}/${item.file}`)) missing.push(`${pack}/${item.file}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
