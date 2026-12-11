#!/usr/bin/env node
// Index the installed packs into data/assets/manifest.json (AssetManifest schema).
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { assetsDir, REPO_ROOT, TOOLS_DIR } from './lib/paths.mjs';
import { imageSize, audioDuration } from './lib/media.mjs';
import { deriveTags, slugify } from './lib/tags.mjs';
import { buildHeroes } from './lib/heroes.mjs';
import { loadSources } from './lib/sources.mjs';
import { scanPack } from './lib/pack-scan.mjs';
import { classifyByNames } from './lib/pack-names.mjs';
import { isAtlasFile, readAtlases } from './lib/atlas.mjs';
import { relinkGltfTextures } from './lib/gltf-textures.mjs';
import {
  assemblePack,
  COMPOSED_DIR,
  loadCompositeDescriptions,
  loadRecipeFiles,
} from './lib/composites.mjs';

const { values: opts } = parseArgs({
  options: {
    'no-thumbs': { type: 'boolean', default: false },
    'thumb-size': { type: 'string', default: '128' },
    'no-validate': { type: 'boolean', default: false },
    'purge-orphans': { type: 'boolean', default: false },
    sources: { type: 'string' },
    composites: { type: 'string' },
    recipes: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
if (opts.help) {
  console.log(
    'Usage: node assets-tools/src/index.mjs [--no-thumbs] [--thumb-size 128] [--no-validate] [--purge-orphans] [--sources file] [--composites dir] [--recipes dir]',
  );
  process.exit(0);
}

const root = assetsDir();
const THUMB_MAX = Number(opts['thumb-size']) || 128;
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const MODEL_EXT = ['.glb', '.gltf', '.fbx', '.obj', '.dae']; // by preference
const AUDIO_EXT = new Set(['.ogg', '.wav', '.mp3', '.opus']);
const FONT_EXT = new Set(['.ttf', '.otf', '.woff', '.woff2']);
const SKIP_DIR =
  /^(preview|previews|sample|samples|vector|vectors|psd|screenshots?|__macosx|\.[^/]*)$/i;
const SKIP_FILE = /^(preview|sample|overview|screenshot|license|thumbnail|cover)[-_ 0-9]*\./i;

let sharp = null;
if (!opts['no-thumbs']) {
  try {
    sharp = (await import('sharp')).default;
  } catch {
    console.warn(
      'sharp is not installed: thumbnails skipped (npm install --prefix assets-tools sharp).',
    );
  }
}

function* walk(dir, rel = []) {
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.isSymbolicLink()) continue;
    if (d.isDirectory()) {
      if (SKIP_DIR.test(d.name)) continue;
      yield* walk(path.join(dir, d.name), [...rel, d.name]);
    } else if (d.isFile()) {
      yield { abs: path.join(dir, d.name), rel: [...rel, d.name] };
    }
  }
}

const sources = loadSources(opts.sources ? path.resolve(opts.sources) : undefined);
const curated = new Map(sources.map((p) => [p.id, p]));

// Installed packs (folders with a _pack.json marker). Only the packs declared in sources.json are
// indexed (GB-063): a folder left behind after a pack was removed from sources.json is skipped
// with a warning, and deleted only with --purge-orphans.
const installed = fs
  .readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && !d.name.endsWith('.tmp'))
  .map((d) => d.name)
  .filter((n) => fs.existsSync(path.join(root, n, '_pack.json')))
  .sort();
const orphans = installed.filter((n) => !curated.has(n));
const libs = installed.filter((n) => curated.has(n));
for (const id of orphans) {
  if (opts['purge-orphans']) {
    fs.rmSync(path.join(root, id), { recursive: true, force: true });
    fs.rmSync(path.join(root, '_thumbs', id), { recursive: true, force: true });
    console.log(`Purged orphan pack ${id} (not in sources.json)`);
  } else {
    console.warn(
      `Orphan pack ${id}: not in sources.json, skipped (delete the folder or run with --purge-orphans)`,
    );
  }
}

// Animation grouping (GB-022 step C): shared pure module, loaded with plain Node.
const anim = await import(path.join(REPO_ROOT, 'packages/shared/src/animations.ts'));
/** Sprite sheet cutter of the server (pngjs only), loaded the first time a sheet is analysed. */
let sheetCutter;
const loadSheetCutter = async () => {
  if (sheetCutter === undefined) {
    try {
      sheetCutter = (await import(path.join(REPO_ROOT, 'apps/server/src/assets/sprite-sheet.ts')))
        .sheetFrameRects;
    } catch (e) {
      console.warn(`Sprite sheets are not analysed (${e.message})`);
      sheetCutter = null;
    }
  }
  return sheetCutter;
};

/** Pixel work of the composed elements (server's compose-image.ts, pngjs only), loaded once. */
let composeModule;
const loadComposeModule = async () => {
  if (composeModule === undefined) {
    try {
      composeModule = await import(path.join(REPO_ROOT, 'apps/server/src/assets/compose-image.ts'));
    } catch (e) {
      console.warn(`Composed elements are not assembled (${e.message})`);
      composeModule = null;
    }
  }
  return composeModule;
};

// Composed elements (GB-100): reviewed descriptions (assets-tools/composites/) win over the
// agent's (<assets>/_composites/). The checksum of a pack is the one written in packs.json.
const packChecksum = (marker) =>
  crypto
    .createHash('sha256')
    .update(
      (marker.sources ?? [])
        .map((x) => x.sha256)
        .sort()
        .join('\n'),
    )
    .digest('hex');
const compositeDescriptions = loadCompositeDescriptions({
  root,
  curatedDir: opts.composites ? path.resolve(opts.composites) : path.join(TOOLS_DIR, 'composites'),
  packs: new Map(
    libs.map((lib) => [
      lib,
      {
        checksum: packChecksum(
          JSON.parse(fs.readFileSync(path.join(root, lib, '_pack.json'), 'utf8')),
        ),
      },
    ]),
  ),
});
// Recipes (GB-136, GB-137): characters made of loose parts and buildings made of tiles.
const recipeFiles = loadRecipeFiles({
  root,
  recipesDir: opts.recipes ? path.resolve(opts.recipes) : path.join(TOOLS_DIR, 'recipes'),
  packs: libs,
});
/** Assembled elements, by pack: what `composites.json` and the composed heroes are made of. */
const composedByPack = new Map();

const entries = [];
const animations = [];
let sheetsRead = 0;
const packSummaries = [];
const usedIds = new Set();
let thumbs = 0;

async function findAnimations({ lib, pack, cls, atlasCandidates, looseFiles, curatedAnimations }) {
  const parsers = anim;
  const { atlases, images: atlasImages } = readAtlases(root, lib, atlasCandidates, parsers);
  const ui = cls.role === 'ui' || pack.kind === 'ui';
  const prefix = cls.preferredPrefix ? `${lib}/${cls.preferredPrefix}/` : null;
  // Sheets without atlas: only pictures that look like one, with a transparent background.
  const sheets = [];
  const candidates = looseFiles.filter(
    (f) =>
      f.path.toLowerCase().endsWith('.png') &&
      (!prefix || f.path.startsWith(prefix)) &&
      anim.isSheetCandidate(f, { packKind: pack.kind, hasAtlas: atlasImages.has(f.path) }),
  );
  if (candidates.length && !ui && (cls.dimension ?? '2d') === '2d') {
    const cut = await loadSheetCutter();
    for (const f of cut ? candidates : []) {
      sheetsRead++;
      const result = cut(fs.readFileSync(path.join(root, f.path)));
      if (result?.rows.length) sheets.push({ path: f.path, rows: result.rows });
    }
  }
  return anim.groupAnimations(looseFiles, atlases, {
    library: lib,
    kind: ['sprite', 'tileset', 'ui'].includes(pack.kind) ? pack.kind : 'sprite',
    source: pack.page,
    ...(pack.author ? { author: pack.author } : {}),
    packTags: pack.tags ?? [],
    ...(cls.preferredPrefix ? { preferredPrefix: cls.preferredPrefix } : {}),
    interfacePack: ui,
    sheets,
    ...(curatedAnimations?.length ? { curated: curatedAnimations } : {}),
  });
}

for (const lib of libs) {
  const marker = JSON.parse(fs.readFileSync(path.join(root, lib, '_pack.json'), 'utf8'));
  // The marker is a snapshot taken at download time: the curated kind/tags of sources.json win,
  // so a correction there applies without re-downloading the pack.
  const cur = curated.get(lib);
  const pack = { ...marker, kind: cur.kind, tags: cur.tags ?? marker.tags };
  // glTF models whose textures sit in another folder of the pack get a URI that resolves (GB-129).
  if (pack.kind === 'model') {
    const r = relinkGltfTextures(path.join(root, lib));
    if (r.rewritten || r.unresolved)
      console.log(
        `glTF textures of ${lib}: ${r.rewritten}/${r.gltf} models relinked, ${r.unresolved} unresolved`,
      );
  }
  // Assemble the composed elements before the walk: their pictures are indexed like the others.
  const description = compositeDescriptions.get(lib);
  const recipes = recipeFiles.get(lib);
  const compose = description || recipes ? await loadComposeModule() : null;
  const composed = compose ? assemblePack({ root, pack: lib, description, recipes, compose }) : [];
  if (!description && !recipes && fs.existsSync(path.join(root, lib, COMPOSED_DIR))) {
    fs.rmSync(path.join(root, lib, COMPOSED_DIR), { recursive: true, force: true });
  }
  const composedByPath = new Map(composed.map((c) => [c.path, c]));
  if (composed.length) composedByPack.set(lib, { description, recipes, composed });

  const files = [...walk(path.join(root, lib))].filter(
    (f) => f.rel[f.rel.length - 1] !== '_pack.json',
  );

  // One model format per pack: glb/gltf first, then fbx, obj, dae.
  const modelFiles = files.filter((f) => MODEL_EXT.includes(path.extname(f.abs).toLowerCase()));
  const modelExt = MODEL_EXT.find((e) =>
    modelFiles.some((f) => path.extname(f.abs).toLowerCase() === e),
  );
  // glTF can be .glb or .gltf: accept both when they are the preferred tier.
  const modelOk = (ext) =>
    modelExt === '.glb' || modelExt === '.gltf'
      ? ext === '.glb' || ext === '.gltf'
      : ext === modelExt;

  let count = 0;
  /** Atlas candidates (xml / txt / json) and the pack's pictures, input of the animation pass. */
  const atlasCandidates = [];
  const looseFiles = [];
  /** Pictures of the pack with their size (input of the name-based classification). */
  const images = [];
  for (const f of files) {
    const ext = path.extname(f.abs).toLowerCase();
    const name = f.rel[f.rel.length - 1];
    if (SKIP_FILE.test(name)) continue;
    if (isAtlasFile(name)) atlasCandidates.push(f.rel.join('/'));
    let kind;
    if (IMAGE_EXT.has(ext)) {
      // Textures of 3D packs are referenced by the models, not indexed on their own.
      if (pack.kind === 'model') continue;
      kind = ['sprite', 'tileset', 'ui'].includes(pack.kind) ? pack.kind : 'sprite';
    } else if (MODEL_EXT.includes(ext)) {
      if (!modelOk(ext)) continue;
      kind = 'model';
    } else if (AUDIO_EXT.has(ext)) {
      kind = pack.kind === 'music' ? 'music' : 'sound';
    } else if (FONT_EXT.has(ext)) {
      kind = 'font';
    } else continue;

    const relPath = `${lib}/${f.rel.join('/')}`;
    // Assembled pictures are indexed only when an element describes them (stale files are not).
    const made = f.rel[0] === COMPOSED_DIR ? composedByPath.get(relPath) : undefined;
    if (f.rel[0] === COMPOSED_DIR && !made) continue;
    const baseNoExt = f.rel.join('/').slice(0, -ext.length);
    let id = `${lib}/${slugify(baseNoExt)}`;
    if (usedIds.has(id)) id = `${id}.${ext.slice(1)}`;
    for (let n = 2; usedIds.has(id); n++) id = `${id}-${n}`;
    usedIds.add(id);

    const entry = {
      id,
      library: lib,
      path: relPath,
      kind,
      tags: deriveTags({
        packTags: pack.tags ?? [],
        library: lib,
        relDirs: f.rel.slice(0, -1),
        baseName: name.slice(0, -ext.length),
        extra: kind === 'font' ? ['font'] : [],
      }),
      license: 'CC0',
      source: pack.page,
      ...(pack.author ? { author: pack.author } : {}),
    };
    if (made) {
      // An assembled element is a lone sprite, whatever the kind of the pack.
      entry.kind = 'sprite';
      entry.tags = [...new Set(['composed', ...made.element.tags, ...entry.tags])].slice(0, 24);
    }

    if (IMAGE_EXT.has(ext)) {
      const size = imageSize(f.abs);
      if (size && size.width > 0 && size.height > 0) {
        entry.width = size.width;
        entry.height = size.height;
        // An assembled picture is not a file of the pack: it must not change its resolution, its
        // classification by names or its animations.
        if (!made) {
          images.push({ rel: f.rel.join('/'), w: size.width, h: size.height });
          looseFiles.push({ path: relPath, width: size.width, height: size.height });
        }
        if (sharp && Math.max(size.width, size.height) > THUMB_MAX && ext !== '.gif') {
          const thumb = path.join(root, '_thumbs', `${relPath}.png`);
          const stale =
            !fs.existsSync(thumb) || fs.statSync(thumb).mtimeMs < fs.statSync(f.abs).mtimeMs;
          if (stale) {
            fs.mkdirSync(path.dirname(thumb), { recursive: true });
            try {
              await sharp(f.abs, { limitInputPixels: 100_000_000 })
                .resize(THUMB_MAX, THUMB_MAX, {
                  fit: 'inside',
                  kernel: (pack.tags ?? []).includes('pixel-art') ? 'nearest' : 'lanczos3',
                })
                .png()
                .toFile(thumb);
              thumbs++;
            } catch (e) {
              console.warn(`thumbnail failed for ${relPath}: ${e.message}`);
            }
          }
        }
      }
    } else if (AUDIO_EXT.has(ext)) {
      const dur = audioDuration(f.abs);
      if (dur && dur > 0) {
        entry.durationSec = Math.round(dur * 1000) / 1000;
        // Long tracks in mixed packs are music.
        if (entry.kind === 'sound' && dur >= 30) entry.kind = 'music';
      }
    }
    entries.push(entry);
    if (!made) count++;
  }
  const scan = scanPack(path.join(root, lib));
  const cls = classifyByNames(
    {
      id: lib,
      name: pack.name,
      kind: pack.kind,
      tags: pack.tags,
      classify: curated.get(lib)?.classify,
    },
    { ...scan, images },
  );
  // Animations: numbered / letter frames, pairs, atlases and sheets without atlas.
  const packAnimations = await findAnimations({
    lib,
    pack,
    cls,
    atlasCandidates,
    looseFiles,
    curatedAnimations: curated.get(lib)?.classify?.animations,
  });
  animations.push(...packAnimations);
  packSummaries.push({
    id: lib,
    name: pack.name,
    ...(pack.author ? { author: pack.author } : {}),
    page: pack.page,
    kind: pack.kind,
    entries: count,
    animations: packAnimations.length,
    checksum: packChecksum(pack),
    ...cls,
    compatible: [],
  });
}

entries.sort((a, b) => a.id.localeCompare(b.id));
const manifest = { version: 1, generatedAt: new Date().toISOString(), entries };

// Validate against the shared zod schema (packages/shared) when it can be loaded.
if (!opts['no-validate']) {
  try {
    const { AssetManifestSchema } = await import(
      path.join(REPO_ROOT, 'packages/shared/src/assets.ts')
    );
    const r = AssetManifestSchema.safeParse(manifest);
    if (!r.success) {
      console.error('Manifest does not match AssetManifestSchema:', r.error.issues.slice(0, 5));
      process.exit(1);
    }
    console.log('Manifest validated against AssetManifestSchema.');
  } catch (e) {
    if (e?.issues) throw e;
    console.warn(`Schema validation skipped (${e.message})`);
  }
}

// Playable-character index: one entry per hero, grouping frames / models (GB-002).
const composedPacks = [...composedByPack].map(([pack, { description, recipes, composed }]) => {
  const summary = packSummaries.find((p) => p.id === pack);
  // Tiles the elements are cut from: the sheet of the description, the sheets of building recipes.
  const cells = [
    ...(description ? [description.sheet.cell] : []),
    ...(recipes?.recipes ?? []).flatMap((r) => (r.kind !== 'character' ? [r.sheet.cell] : [])),
  ];
  return {
    pack,
    source: description?.source ?? 'curated',
    // Pixel art by its classification, or by the size of the tiles (a sheet of 16 px tiles).
    pixelArt: (summary?.styles ?? []).includes('pixel-art') || cells.some((c) => c <= 32),
    views: summary?.views ?? [],
    elements: composed,
  };
});
const heroes = buildHeroes(entries, (rel) => fs.existsSync(path.join(root, rel)), composedPacks);
const heroIndex = { version: 1, generatedAt: manifest.generatedAt, heroes };
if (!opts['no-validate']) {
  try {
    const { HeroIndexSchema } = await import(path.join(REPO_ROOT, 'packages/shared/src/heroes.ts'));
    const r = HeroIndexSchema.safeParse(heroIndex);
    if (!r.success) {
      console.error('Hero index does not match HeroIndexSchema:', r.error.issues.slice(0, 5));
      process.exit(1);
    }
    console.log('Hero index validated against HeroIndexSchema.');
  } catch (e) {
    if (e?.issues) throw e;
    console.warn(`Hero schema validation skipped (${e.message})`);
  }
}

// Composed elements index (GB-100): the assembled pictures, read by the server for the theme roles.
const compositeIndex = {
  version: 1,
  generatedAt: manifest.generatedAt,
  packs: Object.fromEntries(
    composedPacks.map(({ pack, source, elements }) => [
      pack,
      {
        source,
        elements: elements.map(({ element, path: file, width, height }) => {
          const { parts: _parts, ...rest } = element;
          return { ...rest, path: file, width, height };
        }),
      },
    ]),
  ),
};
if (!opts['no-validate']) {
  try {
    const { CompositeIndexSchema } = await import(
      path.join(REPO_ROOT, 'packages/shared/src/composites.ts')
    );
    const r = CompositeIndexSchema.safeParse(compositeIndex);
    if (!r.success) {
      console.error(
        'Composites index does not match CompositeIndexSchema:',
        r.error.issues.slice(0, 5),
      );
      process.exit(1);
    }
    console.log('Composites index validated against CompositeIndexSchema.');
  } catch (e) {
    if (e?.issues) throw e;
    console.warn(`Composites schema validation skipped (${e.message})`);
  }
}

// Animation index (GB-022 step C): one entry per animation, frames in play order.
animations.sort((a, b) => a.id.localeCompare(b.id));
const animationIndex = { version: 1, generatedAt: manifest.generatedAt, animations };
{
  const r = anim.AnimationIndexSchema.safeParse(animationIndex);
  if (!r.success) {
    console.error(
      'Animation index does not match AnimationIndexSchema:',
      r.error.issues.slice(0, 5),
    );
    process.exit(1);
  }
  console.log('Animation index validated against AnimationIndexSchema.');
}

const write = (file, text) => {
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
};
write(path.join(root, 'manifest.json'), `${JSON.stringify(manifest)}\n`);
write(path.join(root, 'heroes.json'), `${JSON.stringify(heroIndex)}\n`);
write(path.join(root, 'composites.json'), `${JSON.stringify(compositeIndex)}\n`);
write(path.join(root, 'animations.json'), `${JSON.stringify(animationIndex)}\n`);
// Gzipped copy served to the games (the full-profile manifest is several MB).
{
  const gz = path.join(root, 'manifest.json.gz');
  fs.writeFileSync(`${gz}.tmp`, zlib.gzipSync(`${JSON.stringify(manifest)}\n`, { level: 9 }));
  fs.renameSync(`${gz}.tmp`, gz);
}
// Packs index v2: classification by names, compatibilities and themes (GB-022).
const { buildPackIndex, PackIndexSchema } = await import(
  path.join(REPO_ROOT, 'packages/shared/src/themes.ts')
);
const packIndex = buildPackIndex(packSummaries, manifest.generatedAt);
{
  const r = PackIndexSchema.safeParse(packIndex);
  if (!r.success) {
    console.error('Pack index does not match PackIndexSchema:', r.error.issues.slice(0, 5));
    process.exit(1);
  }
  console.log('Pack index validated against PackIndexSchema.');
}
write(path.join(root, 'packs.json'), `${JSON.stringify(packIndex, null, 2)}\n`);
write(
  path.join(root, 'CREDITS.md'),
  `# Asset credits (all CC0 1.0)\n\n${packSummaries
    .map((p) => `- ${p.name} by ${p.author ?? 'unknown'} - ${p.page}`)
    .join('\n')}\n`,
);

const byKind = {};
for (const e of entries) byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
console.log(
  `Indexed ${entries.length} entries from ${libs.length} packs`,
  byKind,
  `(${thumbs} new thumbnails)`,
);
const uncertain = packIndex.packs.filter((p) => p.classification.uncertain).length;
console.log(
  `Classified ${packIndex.packs.length} packs by names: ${uncertain} uncertain, ${packIndex.themes.length} themes`,
);
const animByOrigin = {};
for (const a of animations) animByOrigin[a.origin] = (animByOrigin[a.origin] ?? 0) + 1;
console.log(
  `Found ${animations.length} animations in ${new Set(animations.map((a) => a.library)).size} packs`,
  animByOrigin,
  `(${sheetsRead} sheets read)`,
);
console.log(
  `Composed ${composedPacks.reduce((n, p) => n + p.elements.length, 0)} elements in ${composedPacks.length} packs`,
);
const heroCount = { '2d': 0, '3d': 0 };
for (const h of heroes) heroCount[h.dimension]++;
console.log(`Indexed ${heroes.length} heroes`, heroCount);
