#!/usr/bin/env node
// Download and extract the curated CC0 asset packs into data/assets/<library>/.
// Idempotent (marker file per pack), resumable (.part + Range), verified
// (Content-Length, CRC32, SHA-256 lock file) and safe (zip path-traversal checks).
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { assetsDir, LOCK_FILE } from './lib/paths.mjs';
import { openLock } from './lib/lock.mjs';
import { loadSources, selectPacks } from './lib/sources.mjs';
import { fetchText, downloadFile, sleep } from './lib/http.mjs';
import { extractZip } from './lib/zip.mjs';
import { relinkGltfTextures } from './lib/gltf-textures.mjs';

const { values: opts } = parseArgs({
  options: {
    profile: { type: 'string', default: 'starter' },
    only: { type: 'string', multiple: true },
    list: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
    'keep-zips': { type: 'boolean', default: false },
    'update-lock': { type: 'boolean', default: false },
    concurrency: { type: 'string', default: '2' },
    report: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (opts.help) {
  console.log(`Usage: node assets-tools/src/download.mjs [--profile starter|full] [--only <pack-id>]...
  --list          list the selected packs and exit
  --dry-run       resolve URLs and sizes without downloading
  --force         re-download and re-extract even when already installed
  --keep-zips     keep downloaded archives in data/assets/_downloads/
  --update-lock   accept new SHA-256 values (an upstream file changed)
  --concurrency N parallel downloads (default 2, be polite to the hosts)
  --report FILE   write a JSON summary (installed, cached, failed) to FILE`);
  process.exit(0);
}

const root = assetsDir();
const dlDir = path.join(root, '_downloads');
// Read-only repository (container): new hashes go to <data>/assets/_downloads/checksums.local.json.
const lock = openLock({
  committedFile: LOCK_FILE,
  localFile: path.join(dlDir, 'checksums.local.json'),
});

let packs = selectPacks(loadSources(), opts.profile);
if (opts.only?.length) {
  packs = loadSources().filter((p) => opts.only.includes(p.id));
  const missing = opts.only.filter((id) => !packs.some((p) => p.id === id));
  if (missing.length) {
    console.error(`Unknown pack id(s): ${missing.join(', ')}`);
    process.exit(2);
  }
}

if (opts.list) {
  let total = 0;
  for (const p of packs) {
    total += p.approxSizeMB;
    console.log(`${p.id.padEnd(48)} ${String(p.approxSizeMB).padStart(7)} MB  ${p.kind}`);
  }
  console.log(`-- ${packs.length} packs, ~${total.toFixed(0)} MB (download size)`);
  process.exit(0);
}

const decodeHtml = (s) => s.replace(/&amp;/g, '&');

/** Resolve the zip URLs of a pack and re-verify the CC0 badge on its page. */
async function resolveUrls(pack) {
  if (pack.urls?.length) return pack.urls;
  const html = await fetchText(pack.page);
  const licenses = [...html.matchAll(/license-name'>([^<]*)</g)].map((m) => m[1].trim());
  if (licenses.length === 0 || licenses.some((l) => l !== 'CC0'))
    throw new Error(`license check failed for ${pack.id}: [${licenses.join(', ')}] (CC0 required)`);
  const urls = [
    ...new Set(
      [...html.matchAll(/https:\/\/opengameart\.org\/sites\/default\/files\/[^"' <>]*\.zip/g)].map(
        (m) => decodeHtml(m[0]),
      ),
    ),
  ];
  if (urls.length === 0) throw new Error(`no zip link found on ${pack.page}`);
  return urls;
}

/**
 * Drop redundant files from 3D packs: authoring sources and duplicate model
 * formats (keep glb/gltf, else fbx, else obj). Only applies to model packs.
 */
function makePruner(pack) {
  if (pack.kind !== 'model') return null;
  const ALWAYS = new Set([
    '.blend',
    '.blend1',
    '.max',
    '.psd',
    '.ai',
    '.skp',
    '.vox',
    '.kra',
    '.xcf',
  ]);
  return (rels) => {
    const ext = (r) => path.extname(r).toLowerCase();
    const has = (e) => rels.some((r) => ext(r) === e);
    const drop = new Set(rels.filter((r) => ALWAYS.has(ext(r))));
    const best =
      has('.glb') || has('.gltf') ? 'gltf' : has('.fbx') ? '.fbx' : has('.obj') ? '.obj' : null;
    const dupes =
      best === 'gltf'
        ? ['.fbx', '.obj', '.mtl', '.dae', '.stl']
        : best === '.fbx'
          ? ['.obj', '.mtl', '.dae', '.stl']
          : [];
    for (const r of rels) if (dupes.includes(ext(r))) drop.add(r);
    return drop;
  };
}

const markerOf = (pack) => path.join(root, pack.id, '_pack.json');

function isInstalled(pack) {
  try {
    return JSON.parse(fs.readFileSync(markerOf(pack), 'utf8')).complete === true;
  } catch {
    return false;
  }
}

async function installPack(pack) {
  if (!opts.force && isInstalled(pack)) return { status: 'cached', files: 0, bytes: 0 };
  const urls = await resolveUrls(pack);
  if (opts['dry-run']) return { status: 'dry-run', files: 0, bytes: 0, urls };
  fs.mkdirSync(dlDir, { recursive: true });
  const tmpDest = path.join(root, `${pack.id}.tmp`);
  const finalDest = path.join(root, pack.id);
  fs.rmSync(tmpDest, { recursive: true, force: true });
  let files = 0;
  let bytes = 0;
  const sources = [];
  for (const [i, url] of urls.entries()) {
    const zipPath = path.join(dlDir, `${pack.id}${urls.length > 1 ? `-${i + 1}` : ''}.zip`);
    // An existing full zip is re-verified against the lock rather than re-downloaded.
    let dl;
    if (fs.existsSync(zipPath) && !opts.force) {
      const { sha256File } = await import('./lib/http.mjs');
      dl = { size: fs.statSync(zipPath).size, sha256: await sha256File(zipPath) };
    } else {
      dl = await downloadFile(url, zipPath);
    }
    const locked = lock.get(url);
    if (locked && locked.sha256 !== dl.sha256 && !opts['update-lock']) {
      fs.rmSync(zipPath, { force: true });
      throw new Error(`checksum changed for ${url} (use --update-lock to accept)`);
    }
    lock.set(url, { sha256: dl.sha256, size: dl.size });
    const r = await extractZip(zipPath, tmpDest, {
      stripSingleRoot: urls.length === 1,
      prune: makePruner(pack),
    });
    files += r.files;
    bytes += r.bytes;
    sources.push({ url, sha256: dl.sha256, size: dl.size });
    if (!opts['keep-zips']) fs.rmSync(zipPath, { force: true });
  }
  if (pack.kind === 'model') relinkGltfTextures(tmpDest); // GB-129
  fs.writeFileSync(
    path.join(tmpDest, '_pack.json'),
    JSON.stringify(
      {
        complete: true,
        id: pack.id,
        name: pack.name,
        author: pack.author,
        license: pack.license,
        page: pack.page,
        kind: pack.kind,
        tags: pack.tags,
        files,
        bytes,
        sources,
        installedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  fs.rmSync(finalDest, { recursive: true, force: true });
  fs.renameSync(tmpDest, finalDest);
  return { status: 'installed', files, bytes };
}

fs.mkdirSync(root, { recursive: true });
const queue = [...packs];
const results = [];
const failures = [];
const workers = Array.from({ length: Math.max(1, Number(opts.concurrency) || 1) }, async () => {
  while (queue.length) {
    const pack = queue.shift();
    try {
      const r = await installPack(pack);
      results.push({ pack, ...r });
      console.log(
        `[${r.status}] ${pack.id}${r.files ? ` (${r.files} files, ${(r.bytes / 1048576).toFixed(1)} MB)` : ''}`,
      );
    } catch (e) {
      failures.push({ pack, error: e.message });
      console.error(`[FAILED] ${pack.id}: ${e.message}`);
    }
    await sleep(300);
  }
});
await Promise.all(workers);
if (!opts['dry-run']) {
  const saved = lock.save();
  if (saved) console.log(`Lock updated: ${saved} (${lock.target})`);
}

const installed = results.filter((r) => r.status === 'installed');
const totalBytes = installed.reduce((n, r) => n + r.bytes, 0);
console.log(
  `\nDone: ${installed.length} installed, ${results.filter((r) => r.status === 'cached').length} already present, ${failures.length} failed` +
    (installed.length ? `; ${(totalBytes / 1048576).toFixed(0)} MB extracted this run` : ''),
);
if (opts.report) {
  fs.mkdirSync(path.dirname(path.resolve(opts.report)), { recursive: true });
  fs.writeFileSync(
    opts.report,
    `${JSON.stringify(
      {
        installed: installed.length,
        cached: results.filter((r) => r.status === 'cached').length,
        failed: failures.map((f) => ({ id: f.pack.id, error: f.error })),
      },
      null,
      2,
    )}\n`,
  );
}
if (failures.length) process.exit(1);
