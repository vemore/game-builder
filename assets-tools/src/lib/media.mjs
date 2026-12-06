import fs from 'node:fs';

/** Read exactly `len` bytes at `pos` (fewer at EOF). */
function readAt(fd, pos, len) {
  const buf = Buffer.alloc(len);
  const n = fs.readSync(fd, buf, 0, len, pos);
  return buf.subarray(0, n);
}

/** Pixel size of a PNG / JPEG / GIF / WebP file, or null. */
export function imageSize(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const head = readAt(fd, 0, 32);
    if (head.length >= 24 && head.readUInt32BE(0) === 0x89504e47) {
      return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
    }
    if (head.length >= 10 && head.toString('latin1', 0, 3) === 'GIF') {
      return { width: head.readUInt16LE(6), height: head.readUInt16LE(8) };
    }
    if (
      head.length >= 30 &&
      head.toString('latin1', 0, 4) === 'RIFF' &&
      head.toString('latin1', 8, 12) === 'WEBP'
    ) {
      const fmt = head.toString('latin1', 12, 16);
      if (fmt === 'VP8X')
        return { width: 1 + head.readUIntLE(24, 3), height: 1 + head.readUIntLE(27, 3) };
      return null;
    }
    if (head[0] === 0xff && head[1] === 0xd8) {
      const buf = fs.readFileSync(file);
      let p = 2;
      while (p + 9 < buf.length) {
        if (buf[p] !== 0xff) {
          p++;
          continue;
        }
        const marker = buf[p + 1];
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { height: buf.readUInt16BE(p + 5), width: buf.readUInt16BE(p + 7) };
        }
        p += 2 + buf.readUInt16BE(p + 2);
      }
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

/** Duration in seconds of an Ogg (Vorbis/Opus) or WAV file, or null. */
export function audioDuration(file) {
  const ext = file.slice(file.lastIndexOf('.')).toLowerCase();
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    if (ext === '.wav') {
      const buf = readAt(fd, 0, Math.min(size, 4096));
      if (buf.toString('latin1', 0, 4) !== 'RIFF') return null;
      let byteRate = 0;
      let p = 12;
      while (p + 8 <= buf.length) {
        const id = buf.toString('latin1', p, p + 4);
        const len = buf.readUInt32LE(p + 4);
        if (id === 'fmt ') byteRate = buf.readUInt32LE(p + 16);
        if (id === 'data') return byteRate ? Math.min(len, size - p - 8) / byteRate : null;
        p += 8 + len + (len % 2);
      }
      return null;
    }
    if (ext === '.ogg' || ext === '.opus') {
      const first = readAt(fd, 0, 128);
      if (first.toString('latin1', 0, 4) !== 'OggS') return null;
      let rate = 0;
      const vi = first.indexOf('\x01vorbis', 0, 'latin1');
      if (vi >= 0) rate = first.readUInt32LE(vi + 7 + 5);
      else if (first.indexOf('OpusHead', 0, 'latin1') >= 0) rate = 48000;
      if (!rate) return null;
      const tailLen = Math.min(size, 65536);
      const tail = readAt(fd, size - tailLen, tailLen);
      const idx = tail.lastIndexOf('OggS', tail.length, 'latin1');
      if (idx < 0 || idx + 14 > tail.length) return null;
      const granule = Number(tail.readBigInt64LE(idx + 6));
      return granule > 0 ? granule / rate : null;
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}
