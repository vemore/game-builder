import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openLock } from '../src/lib/lock.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gb-lock-'));
const A = { sha256: 'a'.repeat(64), size: 10 };
const B = { sha256: 'b'.repeat(64), size: 20 };

test('writable repo: new hashes go to the committed lock, sorted', () => {
  const dir = tmp();
  const committedFile = path.join(dir, 'checksums.lock.json');
  fs.writeFileSync(committedFile, JSON.stringify({ 'https://x/z.zip': A }));
  const lock = openLock({
    committedFile,
    localFile: path.join(dir, 'data', 'local.json'),
    mode: '',
  });
  assert.equal(lock.target, 'repo');
  lock.set('https://x/a.zip', B);
  lock.set('https://x/z.zip', A); // unchanged: not rewritten
  assert.equal(lock.save(), committedFile);
  const written = JSON.parse(fs.readFileSync(committedFile, 'utf8'));
  assert.deepEqual(Object.keys(written), ['https://x/a.zip', 'https://x/z.zip']);
  assert.equal(fs.existsSync(path.join(dir, 'data', 'local.json')), false);
});

test('GB_ASSETS_LOCK=data: new hashes go to the data lock, the committed lock is untouched', () => {
  const dir = tmp();
  const committedFile = path.join(dir, 'checksums.lock.json');
  fs.writeFileSync(committedFile, JSON.stringify({ 'https://x/z.zip': A }));
  const localFile = path.join(dir, 'data', '_downloads', 'checksums.local.json');
  const lock = openLock({ committedFile, localFile, mode: 'data' });
  assert.equal(lock.target, 'data');
  lock.set('https://x/new.zip', B);
  assert.equal(lock.save(), localFile);
  assert.deepEqual(JSON.parse(fs.readFileSync(localFile, 'utf8')), { 'https://x/new.zip': B });
  assert.deepEqual(JSON.parse(fs.readFileSync(committedFile, 'utf8')), { 'https://x/z.zip': A });
  // A second run reads both locks.
  const again = openLock({ committedFile, localFile, mode: 'data' });
  assert.deepEqual(again.get('https://x/new.zip'), B);
  assert.deepEqual(again.get('https://x/z.zip'), A);
});

test('read-only repo lock falls back to the data lock', { skip: process.getuid?.() === 0 }, () => {
  const dir = tmp();
  const repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  const committedFile = path.join(repo, 'checksums.lock.json');
  fs.writeFileSync(committedFile, JSON.stringify({ 'https://x/z.zip': A }));
  fs.chmodSync(committedFile, 0o444);
  fs.chmodSync(repo, 0o555);
  try {
    const localFile = path.join(dir, 'local.json');
    const lock = openLock({ committedFile, localFile, mode: '' });
    assert.equal(lock.target, 'data');
    lock.set('https://x/new.zip', B);
    assert.equal(lock.save(), localFile);
  } finally {
    fs.chmodSync(repo, 0o755);
  }
});

test('a hash that contradicts the committed lock is visible to the caller (refused unless --update-lock)', () => {
  const dir = tmp();
  const committedFile = path.join(dir, 'checksums.lock.json');
  fs.writeFileSync(committedFile, JSON.stringify({ 'https://x/z.zip': A }));
  const lock = openLock({ committedFile, localFile: path.join(dir, 'l.json'), mode: 'data' });
  assert.notEqual(lock.get('https://x/z.zip').sha256, B.sha256);
  // download.mjs refuses; with --update-lock the new value is recorded locally and wins.
  lock.set('https://x/z.zip', B);
  lock.save();
  const again = openLock({ committedFile, localFile: path.join(dir, 'l.json'), mode: 'data' });
  assert.equal(again.get('https://x/z.zip').sha256, B.sha256);
  assert.equal(
    JSON.parse(fs.readFileSync(committedFile, 'utf8'))['https://x/z.zip'].sha256,
    A.sha256,
  );
});

test('nothing new: nothing is written', () => {
  const dir = tmp();
  const committedFile = path.join(dir, 'c.json');
  fs.writeFileSync(committedFile, JSON.stringify({ 'https://x/z.zip': A }));
  const lock = openLock({ committedFile, localFile: path.join(dir, 'l.json'), mode: 'data' });
  lock.set('https://x/z.zip', A);
  assert.equal(lock.save(), null);
});
