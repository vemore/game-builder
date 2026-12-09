import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import type { AgentRunner } from '../src/agent/types';
import { buildApp, type AppContext } from '../src/app';
import { PNG_1X1, makeTempRoot, writeManifest } from './helpers';

let env: ReturnType<typeof makeTempRoot>;
let ctx: AppContext;

const runner: AgentRunner = {
  async run(input) {
    input.onEvent({ type: 'tool', name: 'Write', phase: 'start', path: 'src/enemy.js' });
    writeFileSync(join(input.gameDir, 'src', 'enemy.js'), 'export const enemy = true;\n');
    input.onEvent({ type: 'tool', name: 'Write', phase: 'end', path: 'src/enemy.js' });
    input.onEvent({ type: 'text', delta: "J'ai ajouté un ennemi." });
    return {
      outcome: 'success',
      sessionId: 'abc',
      finalText: "J'ai ajouté un ennemi. Attention à lui !",
    };
  },
};

beforeEach(async () => {
  env = makeTempRoot();
  writeManifest(env.config.assetsDir);
  mkdirSync(env.config.webDistDir, { recursive: true });
  writeFileSync(join(env.config.webDistDir, 'index.html'), '<!doctype html><div id="root"></div>');
  const guard = new QuotaGuard({
    config: DEFAULT_QUOTA_CONFIG,
    providers: [],
    logger: { warn: () => {} },
  });
  ctx = await buildApp({ config: env.config, guard, runner });
});
afterEach(async () => {
  await ctx.app.close();
  env.cleanup();
});

async function createGenerated(): Promise<string> {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/api/projects',
    payload: { name: 'Jeu test', emoji: '🎮' },
  });
  expect(res.statusCode).toBe(201);
  const id = res.json().project.id as string;
  for (const [stepId, value] of [
    ['view', 'side'],
    ['genre', 'platformer'],
  ]) {
    const r = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/wizard`,
      payload: { stepId, value },
    });
    expect(r.statusCode).toBe(200);
  }
  const gen = await ctx.app.inject({ method: 'POST', url: `/api/projects/${id}/generate` });
  expect(gen.statusCode).toBe(200);
  return id;
}

function multipart(filename: string, content: Buffer, field = 'file') {
  const boundary = '----gbtest';
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\n` +
        'Content-Type: image/png\r\n\r\n',
    ),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return {
    payload: body,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

describe('HTTP API', () => {
  it('answers health, lists templates and searches assets', async () => {
    expect((await ctx.app.inject('/api/health')).json()).toEqual({
      ok: true,
      version: '0.1.0',
      agentReady: true,
    });
    const templates = (await ctx.app.inject('/api/templates')).json();
    expect(templates.templates.map((t: { id: string }) => t.id)).toEqual(['platformer-2d']);
    const assets = (await ctx.app.inject('/api/assets?q=knight&kind=sprite')).json();
    expect(assets).toMatchObject({ total: 1, entries: [{ id: 'kenney-test/knight' }] });
    const tagged = (await ctx.app.inject('/api/assets?tag=coin&tag=pickup')).json();
    expect(tagged.total).toBe(1);
    const quota = (await ctx.app.inject('/api/quota')).json();
    expect(quota.available).toBe(true);
  });

  it('uses the error shape with i18n keys and never leaks stacks', async () => {
    const res = await ctx.app.inject('/api/projects/nope-nope');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({
      error: { code: 'not_found', messageKey: 'errors:not_found' },
    });
    const bad = await ctx.app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { name: '' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('invalid_request');
    expect(JSON.stringify(bad.json())).not.toContain('at ');
    const unknownApi = await ctx.app.inject('/api/unknown');
    expect(unknownApi.statusCode).toBe(404);
    expect(unknownApi.json().error.code).toBe('not_found');
  });

  it('runs the project lifecycle: config, history, restore, upload', async () => {
    const id = await createGenerated();
    const patch = await ctx.app.inject({
      method: 'PATCH',
      url: `/api/projects/${id}/config`,
      payload: { values: { gravity: 1200 } },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().step.kind).toBe('slider');

    const history = (await ctx.app.inject(`/api/projects/${id}/history`)).json().steps;
    expect(history[0].kind).toBe('slider');
    const generated = history[1];
    const restore = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/history/${generated.id}/restore`,
    });
    expect(restore.statusCode).toBe(200);
    expect(
      restore.json().config.params.find((p: { key: string }) => p.key === 'gravity').value,
    ).toBe(800);

    // Undoing a step keeps the conversation and records "Changement annulé : <titre>".
    const undo = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/history/${generated.id}/restore`,
      payload: { undoStepId: history[0].id },
    });
    expect(undo.statusCode).toBe(200);
    expect(undo.json().undoNotice).toContain('Changement annulé : ');
    const convo = (await ctx.app.inject(`/api/projects/${id}/conversation`)).json();
    expect(convo.messages.at(-1)).toMatchObject({
      role: 'assistant',
      text: undo.json().undoNotice,
    });

    expect(convo.messages.at(-1).notice).toBe(true);
    // A notice of the web is recorded too, so that it comes back after a reload (GB-125).
    const noticed = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/conversation/notice`,
      payload: { text: 'Je corrige un petit souci.' },
    });
    expect(noticed.statusCode).toBe(200);
    expect(noticed.json().message).toMatchObject({ role: 'assistant', notice: true });
    const again = (await ctx.app.inject(`/api/projects/${id}/conversation`)).json();
    expect(again.messages.at(-1)).toMatchObject({
      text: 'Je corrige un petit souci.',
      notice: true,
    });
    const emptyNotice = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/conversation/notice`,
      payload: { text: '  ' },
    });
    expect(emptyNotice.statusCode).toBe(400);

    const up = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/uploads`,
      ...multipart('Mon dessin.png', PNG_1X1),
    });
    expect(up.statusCode).toBe(200);
    expect(up.json().upload).toEqual({ path: 'uploads/mon-dessin.png', width: 1, height: 1 });
    const bad = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/uploads`,
      ...multipart('x.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    });
    expect(bad.statusCode).toBe(415);
    expect(bad.json().error.code).toBe('upload_rejected');
    const big = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/uploads`,
      ...multipart('big.png', Buffer.concat([PNG_1X1, Buffer.alloc(5 * 1024 * 1024)])),
    });
    expect(big.statusCode).toBe(413);

    const slot = await ctx.app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/slots/hero`,
      payload: { assetId: 'kenney-test/knight' },
    });
    expect(slot.statusCode).toBe(200);

    const del = await ctx.app.inject({ method: 'DELETE', url: `/api/projects/${id}` });
    expect(del.statusCode).toBe(204);
    expect((await ctx.app.inject('/api/projects')).json().projects).toEqual([]);
  });

  it('streams a chat turn as SSE and commits the result', async () => {
    const id = await createGenerated();
    const res = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/chat`,
      payload: { message: 'Ajoute un ennemi', locale: 'fr' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.headers['x-accel-buffering']).toBe('no');
    const frames = res.body
      .split('\n\n')
      .filter((f) => f.startsWith('event:'))
      .map((f) => {
        const [eventLine, dataLine] = f.split('\n');
        return { event: eventLine!.slice(7), data: JSON.parse(dataLine!.slice(6)) };
      });
    expect(frames.map((f) => f.event)).toEqual([
      'turn',
      'status',
      'status',
      'tool',
      'tool',
      'text',
      'status',
      'status',
      'done',
    ]);
    const done = frames.at(-1)!.data;
    expect(done).toMatchObject({
      type: 'done',
      reloadGame: true,
      step: { kind: 'ai', title: { text: "J'ai ajouté un ennemi." } },
    });

    const invalid = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/chat`,
      payload: { message: '' },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('serves game files with sandbox-friendly headers and refuses traversal', async () => {
    const id = await createGenerated();
    const res = await ctx.app.inject(`/games/${id}/index.html?v=3`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-security-policy']).toContain("connect-src 'self'");
    expect(res.headers['content-security-policy']).toContain(
      'sandbox allow-scripts allow-pointer-lock',
    );
    expect((await ctx.app.inject(`/games/${id}/`)).statusCode).toBe(200);
    expect((await ctx.app.inject(`/games/${id}/game.config.json`)).json().schemaVersion).toBe(1);
    expect((await ctx.app.inject(`/games/${id}/../project.json`)).statusCode).toBe(404);
    expect((await ctx.app.inject(`/games/${id}/%2e%2e/project.json`)).statusCode).toBe(404);
    expect((await ctx.app.inject(`/games/..%2f..%2fetc/passwd`)).statusCode).toBe(404);
  });

  it('serves vendor libraries, assets, template thumbnails and the SPA', async () => {
    const phaser = await ctx.app.inject('/vendor/phaser.js');
    expect(phaser.statusCode).toBe(200);
    expect(phaser.headers['access-control-allow-origin']).toBe('*');
    expect((await ctx.app.inject('/vendor/three.module.js')).statusCode).toBe(200);
    expect((await ctx.app.inject('/vendor/three-addons/loaders/GLTFLoader.js')).statusCode).toBe(
      200,
    );
    expect((await ctx.app.inject('/vendor/gb-bridge.js')).statusCode).toBe(200);
    expect((await ctx.app.inject('/vendor/gb-style.js')).statusCode).toBe(200);
    // Dot segments are normalised before routing: never reaches node_modules.
    const escape = await ctx.app.inject('/vendor/three-addons/%2e%2e/%2e%2e/%2e%2e/package.json');
    expect(escape.body).not.toContain('"version"');
    expect((await ctx.app.inject('/vendor/react.js')).statusCode).toBe(404);

    const asset = await ctx.app.inject('/assets/kenney-test/knight.png');
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['access-control-allow-origin']).toBe('*');
    // GB-032: URLs written by assetUrl() escape spaces and parentheses.
    writeFileSync(join(env.config.assetsDir, 'kenney-test', 'Walk (1).png'), 'x');
    expect((await ctx.app.inject('/assets/kenney-test/Walk%20(1).png')).statusCode).toBe(200);
    expect((await ctx.app.inject('/assets/kenney-test/Walk (1).png')).statusCode).toBe(200);
    expect((await ctx.app.inject('/templates/platformer-2d/preview.png')).statusCode).toBe(200);
    expect((await ctx.app.inject('/templates/platformer-2d/template.json')).statusCode).toBe(404);

    const play = await ctx.app.inject('/play/some-game');
    expect(play.statusCode).toBe(200);
    expect(play.body).toContain('id="root"');
  });

  it('makes the browser revalidate the recorded previews (same file names after a re-recording)', async () => {
    mkdirSync(join(env.config.webDistDir, 'previews'), { recursive: true });
    writeFileSync(join(env.config.webDistDir, 'previews', 'rule-test.webm'), 'clip');
    const res = await ctx.app.inject('/previews/rule-test.webm');
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.headers.etag).toBeTruthy();
  });

  it('refuses unknown Host headers (DNS rebinding) and cross-site mutations', async () => {
    const evil = await ctx.app.inject({
      url: '/api/health',
      headers: { host: 'evil.example' },
    });
    expect(evil.statusCode).toBe(403);
    expect(
      (await ctx.app.inject({ url: '/api/health', headers: { host: '192.168.1.147:8098' } }))
        .statusCode,
    ).toBe(200);
    expect(
      (await ctx.app.inject({ url: '/api/health', headers: { host: 'localhost:8098' } }))
        .statusCode,
    ).toBe(200);

    const post = (headers: Record<string, string>) =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/projects',
        headers: { host: 'localhost:8098', ...headers },
        payload: { name: 'X', emoji: '🎮' },
      });
    expect((await post({ 'sec-fetch-site': 'cross-site' })).statusCode).toBe(403);
    expect((await post({ origin: 'https://evil.example' })).statusCode).toBe(403);
    expect((await post({ origin: 'null' })).statusCode).toBe(403);
    expect(
      (await post({ origin: 'http://localhost:8098', 'sec-fetch-site': 'same-origin' })).statusCode,
    ).toBe(201);
  });

  it('finds assets with French words', async () => {
    const res = await ctx.app.inject('/api/assets?q=chevalier&kind=sprite');
    expect(res.statusCode).toBe(200);
    expect(res.json().entries.map((e: { id: string }) => e.id)).toContain('kenney-test/knight');
  });

  it('sandboxes library files and forbids framing by other sites', async () => {
    const assets = await ctx.app.inject('/vendor/phaser.js');
    expect(assets.headers['content-security-policy']).toContain('sandbox');
    expect(assets.headers['x-content-type-options']).toBe('nosniff');
    const api = await ctx.app.inject('/api/health');
    expect(api.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(api.headers['content-security-policy']).toContain("frame-ancestors 'self'");
  });
});
