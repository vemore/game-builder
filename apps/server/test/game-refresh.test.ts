import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { addMissingParams, migrateTreeSlot } from '../src/store/game-refresh';

const dirs: string[] = [];
function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), 'gb-refresh-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const write = (dir: string, name: string, value: unknown) =>
  writeFileSync(join(dir, name), JSON.stringify(value));
const read = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'));

describe('addMissingParams (GB-122)', () => {
  it('adds a param the template gained, next to its neighbour, and keeps the child values', async () => {
    const template = tmp();
    const game = tmp();
    write(template, 'game.config.json', {
      params: [
        { key: 'a', value: 1 },
        { key: 'sky', value: 'auto' },
        { key: 'b', value: 2 },
      ],
    });
    write(game, 'game.config.json', {
      params: [
        { key: 'a', value: 5 },
        { key: 'b', value: 9 },
      ],
    });
    expect(await addMissingParams(game, template)).toBe(true);
    const params = read(game, 'game.config.json').params;
    expect(params.map((p: { key: string }) => p.key)).toEqual(['a', 'sky', 'b']);
    expect(params[0].value).toBe(5);
    expect(params[2].value).toBe(9);
    expect(await addMissingParams(game, template)).toBe(false);
  });

  it('gives an older game the visibleWhen rule of the template (GB-132), values untouched', async () => {
    const template = tmp();
    const game = tmp();
    const rule = { key: 'worldLayout', in: ['island'] };
    write(template, 'game.config.json', {
      params: [{ key: 'waterColor', value: '#2f8fd8', visibleWhen: rule }],
    });
    write(game, 'game.config.json', { params: [{ key: 'waterColor', value: '#ff0000' }] });
    expect(await addMissingParams(game, template)).toBe(true);
    expect(read(game, 'game.config.json').params).toEqual([
      { key: 'waterColor', value: '#ff0000', visibleWhen: rule },
    ]);
    expect(await addMissingParams(game, template)).toBe(false);
  });
});

describe('migrateTreeSlot (GB-133)', () => {
  const explore = { params: [{ key: 'heroMode' }] };

  it('moves tree to landmark in an explore-3d game', async () => {
    const game = tmp();
    write(game, 'game.config.json', explore);
    write(game, 'assets.json', { schemaVersion: 1, slots: { tree: { url: 'x.glb' } } });
    expect(await migrateTreeSlot(game)).toBe(true);
    expect(read(game, 'assets.json').slots).toEqual({ landmark: { url: 'x.glb' } });
    expect(await migrateTreeSlot(game)).toBe(false);
  });

  it('keeps an existing landmark and drops the old tree', async () => {
    const game = tmp();
    write(game, 'game.config.json', explore);
    write(game, 'assets.json', { slots: { tree: { url: 'old' }, landmark: { url: 'new' } } });
    await migrateTreeSlot(game);
    expect(read(game, 'assets.json').slots).toEqual({ landmark: { url: 'new' } });
  });

  it('leaves other templates alone', async () => {
    const game = tmp();
    mkdirSync(join(game, 'src'));
    write(game, 'game.config.json', { params: [{ key: 'gravity' }] });
    write(game, 'assets.json', { slots: { tree: { url: 'x' } } });
    expect(await migrateTreeSlot(game)).toBe(false);
  });
});
