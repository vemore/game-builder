import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MODEL_HEIGHT,
  isRejectedModel,
  MODEL_ROLES,
  PACK_MODEL_ITEMS,
  PACK_MODEL_REJECTS,
  roleOfModelSlot,
  THEME_EXTRA_MODEL_PACKS,
} from './pack-models';

describe('hand-picked 3D models (GB-117)', () => {
  it('reads the role of a slot key', () => {
    expect(roleOfModelSlot('landmark')).toBe('landmark');
    expect(roleOfModelSlot('landmark3')).toBe('landmark');
    expect(roleOfModelSlot('prop2')).toBe('prop');
    expect(roleOfModelSlot('border')).toBe('border');
    expect(roleOfModelSlot('detail')).toBe('detail');
    expect(roleOfModelSlot('detail4')).toBe('detail');
    expect(roleOfModelSlot('landmark4')).toBe('landmark');
    expect(roleOfModelSlot('prop4')).toBe('prop');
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
          // The two standing pieces of the modular dungeon kit are the exception to `template-`.
          const checked = name
            .replace(/^template-(detail|wall)\./, 'x.')
            .replace('tower-slant-roof', 'x')
            .replace('road-sign', 'x')
            .replace('prop_light_floor', 'x')
            .replace('gravestone-roof', 'x');
          for (const bad of ['road', 'floor', 'tile', 'template-', 'roof', 'window'])
            expect(checked, `${pack}/${item.file}`).not.toContain(bad);
          if (item.height !== undefined) expect(item.height).toBeGreaterThan(0);
        }
      }
    }
  });

  it('gives every role a default height, and details are small', () => {
    for (const role of MODEL_ROLES) expect(DEFAULT_MODEL_HEIGHT[role]).toBeGreaterThan(0);
    expect(DEFAULT_MODEL_HEIGHT.detail).toBeLessThan(DEFAULT_MODEL_HEIGHT.prop);
    const details = Object.values(PACK_MODEL_ITEMS).flatMap((roles) => roles.detail ?? []);
    expect(details.length).toBeGreaterThan(40);
    // Details are drawn in the hundreds: nothing tall.
    for (const d of details)
      expect(d.height ?? DEFAULT_MODEL_HEIGHT.detail).toBeLessThanOrEqual(2.5);
  });

  it('describes assemblies with pieces that have a placement', () => {
    const all = Object.entries(PACK_MODEL_ITEMS).flatMap(([pack, roles]) =>
      Object.values(roles).flatMap((items) => (items ?? []).map((item) => ({ pack, item }))),
    );
    const assemblies = all.filter(({ item }) => item.parts);
    expect(assemblies.length).toBeGreaterThanOrEqual(6);
    for (const { pack, item } of assemblies) {
      expect(item.height, `${pack}/${item.file}`).toBeGreaterThan(0);
      expect(item.parts!.length).toBeGreaterThan(0);
      expect(item.parts!.length).toBeLessThan(16);
    }
    // The town windmill is a tower with sails that turn, never the sails alone.
    const mill = PACK_MODEL_ITEMS['kenney-fantasy-town-kit']!.landmark!.find((i) =>
      i.parts?.some((p) => p.file.endsWith('windmill.glb')),
    );
    expect(mill?.parts?.some((p) => p.spin)).toBe(true);
    expect(mill?.parts?.some((p) => p.file.includes('roof'))).toBe(true);
    const alone = Object.values(PACK_MODEL_ITEMS['kenney-fantasy-town-kit']!)
      .flat()
      .filter((i) => !i.parts && /(windmill|watermill)/.test(i.file));
    expect(alone).toEqual([]);
  });

  it('rejects partial models in the name search, never in the curated lists', () => {
    expect(isRejectedModel('kenney-fantasy-town-kit', 'Models/GLB format/windmill.glb')).toBe(true);
    expect(isRejectedModel('kenney-fantasy-town-kit', 'Models/GLB format/watermill-wide.glb')).toBe(
      true,
    );
    expect(isRejectedModel('kenney-fantasy-town-kit', 'Models/GLB format/wall-door.glb')).toBe(
      true,
    );
    expect(isRejectedModel('kenney-fantasy-town-kit', 'Models/GLB format/stall-red.glb')).toBe(
      false,
    );
    expect(isRejectedModel('quaternius-medieval-village-megakit', 'glTF/Wall_Plaster.gltf')).toBe(
      true,
    );
    expect(isRejectedModel('some-other-pack', 'Models/windmill.glb')).toBe(false);
    for (const [pack, roles] of Object.entries(PACK_MODEL_ITEMS)) {
      for (const items of Object.values(roles)) {
        for (const item of items ?? []) {
          if (item.parts) continue;
          expect(isRejectedModel(pack, item.file), `${pack}/${item.file}`).toBe(false);
        }
      }
    }
    expect(Object.keys(PACK_MODEL_REJECTS).length).toBeGreaterThan(20);
  });

  it('lists borrowed packs that have a model table', () => {
    for (const [theme, packs] of Object.entries(THEME_EXTRA_MODEL_PACKS)) {
      for (const pack of packs) expect(PACK_MODEL_ITEMS[pack], `${theme}: ${pack}`).toBeDefined();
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
          for (const part of item.parts ?? []) {
            const where = `${part.pack ?? pack}/${part.file}`;
            if (!known.has(where)) missing.push(`${where} (part of ${item.file})`);
          }
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
