// Encoders of the preview recorder: JPEG frames -> WebM (VP9) through ffmpeg, WebM -> GIF through
// ffmpeg (PNG frames) + gifenc. Only needs the ffmpeg build shipped with Playwright (mjpeg in,
// libvpx-vp9 and png out), no system ffmpeg.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import gifenc from 'gifenc';
import { PNG } from 'pngjs';

/** ffmpeg to use: GB_FFMPEG, the one of Playwright (newest build), else `ffmpeg` from the PATH. */
// gifenc is CommonJS: take its functions from the default export.
const { applyPalette, GIFEncoder, quantize } = gifenc;

export function findFfmpeg() {
  if (process.env.GB_FFMPEG) return process.env.GB_FFMPEG;
  const browsers =
    process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(browsers)) {
    const builds = readdirSync(browsers)
      .filter((name) => name.startsWith('ffmpeg-'))
      .sort((a, b) => Number(b.slice(7)) - Number(a.slice(7)));
    for (const build of builds) {
      const bin = join(browsers, build, 'ffmpeg-linux');
      if (existsSync(bin)) return bin;
    }
  }
  return 'ffmpeg';
}

function run(bin, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr = (stderr + chunk).slice(-4000)));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}\n${stderr}`)),
    );
    child.stdin.on('error', () => undefined);
    if (input) for (const chunk of input) child.stdin.write(chunk);
    child.stdin.end();
  });
}

/** Encode JPEG frames (Buffers, constant `fps`) as a VP9 WebM of `width` x `height`. */
export async function encodeWebm(frames, { fps, width, height, crf, out }) {
  await run(
    findFfmpeg(),
    [
      ...['-hide_banner', '-loglevel', 'error', '-y'],
      ...['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0'],
      ...['-vf', `scale=${width}:${height}:flags=lanczos`],
      ...['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(crf), '-pix_fmt', 'yuv420p'],
      ...['-deadline', 'good', '-cpu-used', '2', '-row-mt', '1', '-an', out],
    ],
    frames,
  );
}

/** Decode a WebM into RGBA frames of `width` x `height` sampled at `fps`. */
async function decodeFrames(webm, { fps, width, height }) {
  const dir = await mkdtemp(join(tmpdir(), 'gb-gif-'));
  try {
    await run(findFfmpeg(), [
      ...['-hide_banner', '-loglevel', 'error', '-y', '-i', webm],
      ...['-vf', `scale=${width}:${height}:flags=lanczos`, '-r', String(fps)],
      join(dir, 'f%03d.png'),
    ]);
    const names = (await readdir(dir)).filter((n) => n.endsWith('.png')).sort();
    const frames = [];
    for (const name of names) frames.push(PNG.sync.read(await readFile(join(dir, name))).data);
    return frames;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** GIF fallback of a clip: one shared palette (small file), looping forever. */
export async function encodeGif(webm, { fps, width, height, colors = 96, out }) {
  const frames = await decodeFrames(webm, { fps, width, height });
  // Palette from a sample of every frame, so colours that appear late are not lost.
  const sample = Buffer.concat(
    frames.map((f) => f.subarray(0, f.length)).filter((_, i) => i % 3 === 0),
  );
  const palette = quantize(sample, colors, { format: 'rgb565' });
  const gif = GIFEncoder();
  const delay = Math.round(1000 / fps);
  frames.forEach((rgba, index) => {
    gif.writeFrame(applyPalette(rgba, palette, 'rgb565'), width, height, {
      palette: index === 0 ? palette : undefined,
      delay,
      repeat: 0,
    });
  });
  gif.finish();
  await writeFile(out, gif.bytes());
}
