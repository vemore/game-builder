import fs from 'node:fs';
import path from 'node:path';

/**
 * The indexer only reads the packs that sources.json declares (GB-063). Tests that fabricate packs
 * under <data>/assets write a matching sources file (one entry per pack marker) and give it to the
 * indexer with `--sources`. Returns the file path.
 */
export function fakeSources(data, extra = {}) {
  const root = path.join(data, 'assets');
  const packs = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(root, d.name, '_pack.json')))
    .map((d) => {
      const m = JSON.parse(fs.readFileSync(path.join(root, d.name, '_pack.json'), 'utf8'));
      return {
        id: d.name,
        name: m.name ?? d.name,
        page: m.page,
        license: 'CC0',
        kind: m.kind ?? 'sprite',
        tags: m.tags ?? [],
        approxSizeMB: 1,
        profile: 'starter',
        ...extra[d.name],
      };
    });
  const file = path.join(data, 'fake-sources.json');
  fs.writeFileSync(file, JSON.stringify({ packs }));
  return file;
}
