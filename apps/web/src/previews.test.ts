// The recorded previews of the wizard cards (GB-001) are committed files: check they are all there,
// well formed and sized for a card. Re-record with `npm run previews:record` when this fails.
import { PREVIEW_ART_IDS, PREVIEW_CLIP_IDS } from '@game-builder/shared';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(__dirname, '..', 'public', 'previews');
const file = (name: string) => join(DIR, name);

/** Width and height of a JPEG, read from its SOF marker. */
function jpegSize(path: string): { width: number; height: number } {
  const data = readFileSync(path);
  let i = 2;
  while (i < data.length) {
    if (data[i] !== 0xff) throw new Error(`${path}: not a JPEG`);
    const marker = data[i + 1]!;
    const length = data.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: data.readUInt16BE(i + 5), width: data.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  throw new Error(`${path}: no frame header`);
}

describe('recorded previews', () => {
  const manifest = JSON.parse(readFileSync(file('manifest.json'), 'utf8')) as {
    clips: Record<string, { template: string; templateHash: string; durationMs: number }>;
  };

  it.each(PREVIEW_CLIP_IDS)('%s: WebM, GIF and 16:9 poster, 3 to 5 seconds, small files', (id) => {
    for (const ext of ['webm', 'gif', 'jpg']) expect(existsSync(file(`${id}.${ext}`))).toBe(true);
    // WebM signature (EBML header) and GIF signature.
    expect(
      readFileSync(file(`${id}.webm`))
        .subarray(0, 4)
        .toString('hex'),
    ).toBe('1a45dfa3');
    expect(
      readFileSync(file(`${id}.gif`))
        .subarray(0, 3)
        .toString('latin1'),
    ).toBe('GIF');
    const { width, height } = jpegSize(file(`${id}.jpg`));
    expect(width / height).toBeCloseTo(16 / 9, 2);
    expect(width).toBeGreaterThanOrEqual(480);
    // A blank poster compresses to almost nothing.
    expect(statSync(file(`${id}.jpg`)).size).toBeGreaterThan(8 * 1024);
    expect(statSync(file(`${id}.webm`)).size).toBeLessThan(400 * 1024);
    expect(statSync(file(`${id}.gif`)).size).toBeLessThan(1024 * 1024);
    const entry = manifest.clips[id];
    expect(entry, `${id} is in manifest.json`).toBeDefined();
    expect(entry!.durationMs).toBeGreaterThanOrEqual(3000);
    expect(entry!.durationMs).toBeLessThanOrEqual(5000);
  });

  it.each(PREVIEW_ART_IDS)('%s: an SVG illustration', (id) => {
    const svg = readFileSync(file(`${id}.svg`), 'utf8');
    expect(svg).toMatch(/^<svg /);
    expect(svg).toContain('viewBox="0 0 640 360"');
  });
});
