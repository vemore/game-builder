import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CompositeIndex } from '../src/assets/composite-index';

const element = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: { fr: id, en: id },
  roles: ['decor'],
  tags: [],
  origin: 'curated',
  path: `city/_composed/${id}.png`,
  width: 36,
  height: 24,
  ...over,
});

const index = (elements: unknown[]) => ({
  version: 1,
  generatedAt: '2026-12-09T10:00:00.000Z',
  packs: { city: { source: 'curated', elements } },
});

describe('CompositeIndex (GB-100)', () => {
  let dir: string;
  let warnings: unknown[];
  let composites: CompositeIndex;
  const file = () => join(dir, 'composites.json');
  const write = (data: unknown, mtime?: number) => {
    writeFileSync(file(), typeof data === 'string' ? data : JSON.stringify(data));
    if (mtime) utimesSync(file(), new Date(mtime), new Date(mtime));
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'gb-composites-'));
    mkdirSync(dir, { recursive: true });
    warnings = [];
    composites = new CompositeIndex(dir, { warn: (o) => warnings.push(o) });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is empty without a file', async () => {
    expect(await composites.packs()).toEqual([]);
    expect(await composites.roleItems('city')).toEqual({});
    expect((await composites.extraRoleItems()).size).toBe(0);
    expect(warnings).toHaveLength(0);
  });

  it('gives the elements of a pack as items of the theme roles', async () => {
    write(
      index([
        element('car-green-right', {
          group: 'car-green',
          direction: 'right',
          roles: ['hero', 'decor'],
        }),
        element('car-green-left', { group: 'car-green', direction: 'left', roles: ['decor'] }),
        element('tree', { roles: ['decor'] }),
      ]),
    );
    expect(await composites.packs()).toEqual(['city']);
    const items = await composites.roleItems('city');
    expect(items.decor?.map((i) => [i.frames, i.composite])).toEqual([
      [['_composed/car-green-right.png'], 'city/car-green-right'],
      [['_composed/tree.png'], 'city/tree'],
    ]);
    expect(await composites.roleItems('elsewhere')).toEqual({});
  });

  it('reloads when the file changes', async () => {
    write(index([element('tree')]), 1_000_000);
    expect((await composites.roleItems('city')).decor).toHaveLength(1);
    write(index([element('tree'), element('bench')]), 2_000_000);
    expect((await composites.roleItems('city')).decor).toHaveLength(2);
    expect(await composites.version()).toBe(2_000_000);
  });

  it('treats an invalid file as an empty list and warns once', async () => {
    write('{"version":1,"packs":{"city":{"elements":[{"id":"Bad Id"}]}}}', 1_000_000);
    expect(await composites.roleItems('city')).toEqual({});
    expect(await composites.roleItems('city')).toEqual({});
    expect(warnings).toHaveLength(1);
    write('not json', 2_000_000);
    expect(await composites.packs()).toEqual([]);
    expect(warnings).toHaveLength(2);
  });
});
