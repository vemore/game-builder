import { describe, expect, it } from 'vitest';
import { assetPathFromUrl, assetUrl, encodeAssetPath } from './assets';

describe('assetUrl (GB-032)', () => {
  it('leaves plain paths as they were', () => {
    expect(assetUrl({ path: 'kenney-test/knight.png' })).toBe('/assets/kenney-test/knight.png');
  });

  it('escapes each segment, keeping the slashes', () => {
    expect(assetUrl({ path: 'pack/Round (outline)/Walk (1).png' })).toBe(
      '/assets/pack/Round%20(outline)/Walk%20(1).png',
    );
    expect(encodeAssetPath('a/b#c?/d%e.png')).toBe('a/b%23c%3F/d%25e.png');
  });

  it('reads back raw and escaped URLs alike, never decoding twice', () => {
    const path = 'pack/Round (outline)/Walk (1).png';
    expect(assetPathFromUrl(assetUrl({ path }))).toBe(path);
    // Stored before GB-032: raw, with spaces.
    expect(assetPathFromUrl(`/assets/${path}`)).toBe(path);
    // A raw path that is not valid percent-encoding is kept as it is.
    expect(assetPathFromUrl('/assets/pack/100%.png')).toBe('pack/100%.png');
    // Escaped once = decoded once: a literal "%41" in a file name stays "%41".
    expect(assetPathFromUrl(assetUrl({ path: 'pack/%41.png' }))).toBe('pack/%41.png');
  });
});
