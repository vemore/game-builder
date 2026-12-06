import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

export const LIMITS = {
  maxEntries: 200_000,
  maxEntryBytes: 512 * 1024 * 1024,
  maxTotalBytes: 4 * 1024 * 1024 * 1024,
};

const SKIPPED_EXT = new Set([
  '.exe',
  '.dll',
  '.bat',
  '.cmd',
  '.sh',
  '.com',
  '.scr',
  '.msi',
  '.js',
  '.html',
  '.htm',
]);

/**
 * Validate and normalize an archive entry name. Returns the safe relative
 * POSIX path, or throws when the name could escape the destination.
 */
export function safeEntryPath(name) {
  if (name.includes('\0')) throw new Error(`Unsafe zip entry (NUL): ${JSON.stringify(name)}`);
  const norm = name.replace(/\\/g, '/');
  if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm))
    throw new Error(`Unsafe zip entry (absolute): ${name}`);
  const parts = norm.split('/').filter((p) => p !== '' && p !== '.');
  if (parts.includes('..')) throw new Error(`Unsafe zip entry (path traversal): ${name}`);
  return parts.join('/');
}

/** Read the central directory of a zip file. Zip64 and encryption are rejected. */
export function readEntries(fd) {
  const size = fs.fstatSync(fd).size;
  if (size < 22) throw new Error('Not a zip file (too small)');
  const tailLen = Math.min(size, 22 + 0xffff);
  const tail = Buffer.alloc(tailLen);
  fs.readSync(fd, tail, 0, tailLen, size - tailLen);
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip file (no end-of-central-directory)');
  const total = tail.readUInt16LE(eocd + 10);
  const cdSize = tail.readUInt32LE(eocd + 12);
  const cdOffset = tail.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff)
    throw new Error('Zip64 archives are not supported');
  if (total > LIMITS.maxEntries) throw new Error('Too many entries in archive');
  const cd = Buffer.alloc(cdSize);
  fs.readSync(fd, cd, 0, cdSize, cdOffset);
  const entries = [];
  let p = 0;
  for (let i = 0; i < total; i++) {
    if (cd.readUInt32LE(p) !== CEN_SIG) throw new Error('Corrupt central directory');
    const flags = cd.readUInt16LE(p + 8);
    const method = cd.readUInt16LE(p + 10);
    const crc = cd.readUInt32LE(p + 16);
    const compressedSize = cd.readUInt32LE(p + 20);
    const uncompressedSize = cd.readUInt32LE(p + 24);
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    const externalAttrs = cd.readUInt32LE(p + 38);
    const localOffset = cd.readUInt32LE(p + 42);
    const rawName = cd.subarray(p + 46, p + 46 + nameLen);
    const name = rawName.toString(flags & 0x800 ? 'utf8' : 'latin1');
    const unixMode = externalAttrs >>> 16;
    entries.push({
      name,
      flags,
      method,
      crc,
      compressedSize,
      uncompressedSize,
      localOffset,
      isDirectory: name.endsWith('/'),
      isSymlink: (unixMode & 0o170000) === 0o120000,
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function crcChecker(expected, onBytes) {
  let crc = 0;
  let bytes = 0;
  return {
    stream: new Transform({
      transform(chunk, _enc, cb) {
        crc = zlib.crc32(chunk, crc);
        bytes += chunk.length;
        if (bytes > LIMITS.maxEntryBytes) return cb(new Error('Entry too large'));
        try {
          onBytes?.(chunk.length);
        } catch (err) {
          return cb(err);
        }
        cb(null, chunk);
      },
      flush(cb) {
        if (crc >>> 0 !== expected) return cb(new Error('CRC mismatch'));
        cb();
      },
    }),
    get bytes() {
      return bytes;
    },
  };
}

/**
 * Safely extract `zipFile` into `destDir`.
 * Rejects path traversal, absolute paths, symlinks, encrypted entries and
 * oversized archives; verifies CRC32; skips executable/script files.
 * Returns { files, bytes, skipped }.
 */
export async function extractZip(zipFile, destDir, { stripSingleRoot = false, prune = null } = {}) {
  const fd = fs.openSync(zipFile, 'r');
  try {
    const entries = readEntries(fd);
    const dest = path.resolve(destDir);
    fs.mkdirSync(dest, { recursive: true });

    let declared = 0;
    const planned = [];
    for (const e of entries) {
      const rel = safeEntryPath(e.name);
      if (rel === '' || rel.startsWith('__MACOSX/') || rel.endsWith('.DS_Store')) continue;
      if (e.flags & 1) throw new Error(`Encrypted entry not supported: ${e.name}`);
      if (e.isSymlink) throw new Error(`Symlink entries are rejected: ${e.name}`);
      if (!e.isDirectory) {
        if (e.uncompressedSize > LIMITS.maxEntryBytes)
          throw new Error(`Entry too large: ${e.name}`);
        declared += e.uncompressedSize;
        if (declared > LIMITS.maxTotalBytes) throw new Error('Archive too large when extracted');
      }
      planned.push({ e, rel });
    }

    // Optionally drop one shared top-level folder ("kenney_pack/...").
    let prefix = '';
    if (stripSingleRoot) {
      const roots = new Set(planned.map((x) => x.rel.split('/')[0]));
      const allNested = planned.every((x) => x.rel.includes('/') || x.e.isDirectory);
      if (roots.size === 1 && allNested) prefix = `${[...roots][0]}/`;
    }

    // Optional pruning of redundant files (e.g. duplicate model formats).
    const pruned = prune ? prune(planned.map((x) => x.rel)) : new Set();

    let files = 0;
    let bytes = 0;
    let streamed = 0; // bytes really written, whatever the headers declare
    const skipped = [];
    for (const { e, rel: full } of planned) {
      const rel = prefix && full.startsWith(prefix) ? full.slice(prefix.length) : full;
      if (rel === '' || rel === prefix.replace(/\/$/, '')) continue;
      const target = path.resolve(dest, rel);
      if (target !== dest && !target.startsWith(dest + path.sep))
        throw new Error(`Unsafe zip entry (escapes destination): ${e.name}`);
      if (e.isDirectory) {
        fs.mkdirSync(target, { recursive: true });
        continue;
      }
      if (SKIPPED_EXT.has(path.extname(rel).toLowerCase()) || pruned.has(full)) {
        skipped.push(rel);
        continue;
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const head = Buffer.alloc(30);
      fs.readSync(fd, head, 0, 30, e.localOffset);
      if (head.readUInt32LE(0) !== LOC_SIG) throw new Error(`Corrupt local header: ${e.name}`);
      const dataStart = e.localOffset + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      const raw = fs.createReadStream(zipFile, {
        start: dataStart,
        end: dataStart + e.compressedSize - 1,
      });
      const chk = crcChecker(e.crc, (n) => {
        streamed += n;
        if (streamed > LIMITS.maxTotalBytes) throw new Error('Archive too large when extracted');
      });
      const streams =
        e.method === 0
          ? [raw, chk.stream, fs.createWriteStream(target, { flags: 'w' })]
          : e.method === 8
            ? [
                raw,
                zlib.createInflateRaw(),
                chk.stream,
                fs.createWriteStream(target, { flags: 'w' }),
              ]
            : null;
      if (!streams) throw new Error(`Unsupported compression method ${e.method}: ${e.name}`);
      if (e.compressedSize === 0 && e.uncompressedSize === 0) {
        fs.writeFileSync(target, '');
      } else {
        try {
          await pipeline(streams);
        } catch (err) {
          fs.rmSync(target, { force: true });
          throw new Error(`${e.name}: ${err.message}`, { cause: err });
        }
        if (chk.bytes !== e.uncompressedSize) {
          fs.rmSync(target, { force: true });
          throw new Error(`${e.name}: size mismatch`);
        }
      }
      files++;
      bytes += e.uncompressedSize;
    }
    return { files, bytes, skipped };
  } finally {
    fs.closeSync(fd);
  }
}
