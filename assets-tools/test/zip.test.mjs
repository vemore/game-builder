import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { extractZip, safeEntryPath } from '../src/lib/zip.mjs';

/** Build a minimal zip (deflate) in memory. */
function buildZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data, method = 8, mode = 0 } of files) {
    const nameBuf = Buffer.from(name);
    const raw = Buffer.from(data);
    const comp = method === 8 ? zlib.deflateRawSync(raw) : raw;
    const crc = zlib.crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x800, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x800, 8);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE((mode << 16) >>> 0, 38);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'gb-zip-'));
}

test('safeEntryPath rejects traversal and absolute paths', () => {
  assert.throws(() => safeEntryPath('../evil.txt'));
  assert.throws(() => safeEntryPath('a/../../evil.txt'));
  assert.throws(() => safeEntryPath('/etc/passwd'));
  assert.throws(() => safeEntryPath('C:\\x'));
  assert.throws(() => safeEntryPath('a\\..\\..\\x'));
  assert.equal(safeEntryPath('a//b/./c.png'), 'a/b/c.png');
});

test('extracts files and verifies content', async () => {
  const dir = tmp();
  const zip = path.join(dir, 'ok.zip');
  fs.writeFileSync(
    zip,
    buildZip([
      { name: 'pack/a.txt', data: 'hello' },
      { name: 'pack/sub/b.txt', data: 'world', method: 0 },
    ]),
  );
  const out = path.join(dir, 'out');
  const r = await extractZip(zip, out, { stripSingleRoot: true });
  assert.equal(r.files, 2);
  assert.equal(fs.readFileSync(path.join(out, 'a.txt'), 'utf8'), 'hello');
  assert.equal(fs.readFileSync(path.join(out, 'sub/b.txt'), 'utf8'), 'world');
});

test('rejects path traversal archives and writes nothing outside', async () => {
  const dir = tmp();
  const zip = path.join(dir, 'evil.zip');
  fs.writeFileSync(zip, buildZip([{ name: '../escape.txt', data: 'x' }]));
  await assert.rejects(extractZip(zip, path.join(dir, 'out')), /path traversal/);
  assert.equal(fs.existsSync(path.join(dir, 'escape.txt')), false);
});

test('rejects symlink entries', async () => {
  const dir = tmp();
  const zip = path.join(dir, 'link.zip');
  fs.writeFileSync(zip, buildZip([{ name: 'l', data: '/etc/passwd', mode: 0o120777 }]));
  await assert.rejects(extractZip(zip, path.join(dir, 'out')), /Symlink/);
});

test('skips executables and detects CRC corruption', async () => {
  const dir = tmp();
  const zip = path.join(dir, 's.zip');
  fs.writeFileSync(
    zip,
    buildZip([
      { name: 'run.sh', data: 'rm -rf /' },
      { name: 'ok.txt', data: 'ok' },
    ]),
  );
  const r = await extractZip(zip, path.join(dir, 'out'));
  assert.deepEqual(r.skipped, ['run.sh']);
  assert.equal(r.files, 1);

  const bad = buildZip([{ name: 'x.txt', data: 'abcdef', method: 0 }]);
  bad[30 + 5] ^= 0xff; // corrupt first data byte
  const badZip = path.join(dir, 'bad.zip');
  fs.writeFileSync(badZip, bad);
  await assert.rejects(extractZip(badZip, path.join(dir, 'out2')), /CRC/);
});
