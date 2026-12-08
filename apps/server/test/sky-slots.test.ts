import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { pickSkySlot } from '../src/assets/sky-slots';

const dirs: string[] = [];
function library(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'gb-sky-'));
  dirs.push(dir);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const MARKER = JSON.stringify({
  page: 'https://opengameart.org/content/skyboxes-1',
  author: 'Kenney',
});

describe('sky slot of the 3D games (GB-062)', () => {
  it('writes the sky of the theme with the credit of its pack', () => {
    const dir = library({
      'kenney-skyboxes-1/_pack.json': MARKER,
      'kenney-skyboxes-1/Skyboxes/skybox-day.png': 'png',
    });
    expect(pickSkySlot('grassland', dir)).toEqual({
      url: '/assets/kenney-skyboxes-1/Skyboxes/skybox-day.png',
      name: { fr: 'Ciel de jour', en: 'Day sky' },
      credit: { source: 'https://opengameart.org/content/skyboxes-1', author: 'Kenney' },
    });
  });

  it('uses the space sky of a space theme when the full profile is installed', () => {
    const dir = library({
      'kenney-skyboxes-1/Skyboxes/skybox-space.png': 'png',
      'kenney-skyboxes-space/Skyboxes/skybox-space-galaxy.png': 'png',
    });
    expect(pickSkySlot('space', dir)?.url).toBe(
      '/assets/kenney-skyboxes-space/Skyboxes/skybox-space-galaxy.png',
    );
  });

  it('falls back to the next sky of the list, then to no sky at all', () => {
    const starter = library({ 'kenney-skyboxes-1/Skyboxes/skybox-space.png': 'png' });
    expect(pickSkySlot('space', starter)?.url).toBe(
      '/assets/kenney-skyboxes-1/Skyboxes/skybox-space.png',
    );
    // The credit has a generic fallback when the pack marker is missing.
    expect(pickSkySlot('space', starter)?.credit?.author).toBe('Kenney');
    expect(pickSkySlot('grassland', starter)).toBeUndefined();
    expect(pickSkySlot('space', library({}))).toBeUndefined();
  });

  it('gives the invented theme and an unknown one no sky', () => {
    const dir = library({ 'kenney-skyboxes-1/Skyboxes/skybox-day.png': 'png' });
    expect(pickSkySlot('invented', dir)).toBeUndefined();
    expect(pickSkySlot(undefined, dir)).toBeUndefined();
  });
});
