import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CodeViewResponseSchema } from '@game-builder/shared';
import { DEFAULT_QUOTA_CONFIG, QuotaGuard } from '@game-builder/quota';
import { annotateLine, parseAiNotes } from '../src/code/annotate';
import { parseUnifiedDiff } from '../src/code/code-view';
import { findLiterals, normalizeLiteral } from '../src/code/literals';
import { buildApp, type AppContext } from '../src/app';
import { buildSystemPrompt } from '../src/agent/system-prompt';
import { ProjectStore } from '../src/store/project-store';
import { TemplateRegistry } from '../src/templates/template-registry';
import { AssetIndex } from '../src/assets/asset-index';
import type { AgentRunner } from '../src/agent/types';
import { makeTempRoot, writeManifest } from './helpers';

describe('findLiterals', () => {
  const kinds = (line: string, lang: 'js' | 'json' = 'js') =>
    findLiterals(line, lang).map((l) => [l.raw, l.kind, l.column]);

  it('finds numbers, booleans and colours with their column', () => {
    expect(kinds('const BAT_SPEED = 150;')).toEqual([['150', 'number', 18]]);
    expect(kinds('sprite.speed = -2.5; // not 99')).toEqual([['-2.5', 'number', 15]]);
    expect(kinds("const enabled = true, tint = '#ff8800';")).toEqual([
      ['true', 'boolean', 16],
      ['#ff8800', 'color', 30],
    ]);
    expect(kinds('scene.background = 0x88ccff;')).toEqual([['0x88ccff', 'color', 19]]);
  });

  it('skips strings, comments, identifiers and subtractions', () => {
    expect(kinds("const label = 'Level 3'; // 4")).toEqual([]);
    expect(kinds('const x2 = y3 + enemy.count1;')).toEqual([]);
    expect(kinds('const gap = width - 20;')).toEqual([['20', 'number', 20]]);
    expect(kinds('const t = a.b.5 + 1e3 + 0xff;')).toEqual([]);
    expect(kinds('/* 5 */ const a = 6;')).toEqual([['6', 'number', 18]]);
    expect(kinds('obj.true = 1;')).toEqual([['1', 'number', 11]]);
  });

  it('reads JSON lines', () => {
    expect(kinds('      "value": 800,', 'json')).toEqual([['800', 'number', 15]]);
    expect(kinds('      "key": "gravity2",', 'json')).toEqual([]);
    expect(kinds('      "default": false,', 'json')).toEqual([['false', 'boolean', 17]]);
  });
});

describe('normalizeLiteral', () => {
  it('accepts valid values and normalises colours to the old notation', () => {
    expect(normalizeLiteral('number', '1', ' 25.5 ')).toBe('25.5');
    expect(normalizeLiteral('boolean', 'true', 'false')).toBe('false');
    expect(normalizeLiteral('color', '#112233', '#FFAA00')).toBe('#ffaa00');
    expect(normalizeLiteral('color', '0x112233', '#FFAA00')).toBe('0xffaa00');
  });
  it('refuses anything else', () => {
    expect(normalizeLiteral('number', '1', 'abc')).toBeNull();
    expect(normalizeLiteral('number', '1', '1e999')).toBeNull();
    expect(normalizeLiteral('number', '1', '99999999999')).toBeNull();
    expect(normalizeLiteral('number', '1', '2; alert(1)')).toBeNull();
    expect(normalizeLiteral('boolean', 'true', 'maybe')).toBeNull();
    expect(normalizeLiteral('color', '#112233', 'red')).toBeNull();
  });
});

describe('annotateLine and AI notes', () => {
  it('explains the common shapes of lines, skips braces and comments', () => {
    expect(annotateLine('const speed = 150;', 'js')).toEqual({
      key: 'learn:code.note.variableValue',
      params: { name: 'speed', value: '150' },
    });
    expect(annotateLine('if (hero.hp <= 0) {', 'js')?.key).toBe('learn:code.note.condition');
    expect(annotateLine('for (const bat of bats) {', 'js')?.key).toBe('learn:code.note.loop');
    expect(annotateLine('update(time, delta) {', 'js')?.key).toBe(
      'learn:code.note.gameLoopFunction',
    );
    expect(annotateLine('  }', 'js')).toBeUndefined();
    expect(annotateLine('// a comment', 'js')).toBeUndefined();
    expect(annotateLine('"value": 800,', 'json')).toEqual({
      key: 'learn:code.note.jsonValue',
      params: { value: '800' },
    });
  });

  it('parses the notes file tolerantly', () => {
    const notes = parseAiNotes(
      JSON.stringify({
        notes: [
          { file: 'game/src/bat.js', line: 3, fr: 'Une chauve-souris', en: 'A bat' },
          { file: './src/bat.js', line: 4, en: 'Only English' },
          { file: 'src/bat.js', line: 'x', fr: 'bad line' },
          { line: 5, fr: 'no file' },
          { file: 'src/bat.js', line: 6 },
        ],
      }),
    );
    expect([...(notes.get('src/bat.js')?.entries() ?? [])]).toEqual([
      [3, { fr: 'Une chauve-souris', en: 'A bat' }],
      [4, { en: 'Only English' }],
    ]);
    expect(parseAiNotes('not json').size).toBe(0);
    expect(parseAiNotes(null).size).toBe(0);
  });
});

describe('parseUnifiedDiff', () => {
  it('numbers added and context lines of the new file and flags new files', () => {
    const diff = [
      'diff --git a/game/src/a.js b/game/src/a.js',
      'index 111..222 100644',
      '--- a/game/src/a.js',
      '+++ b/game/src/a.js',
      '@@ -10,3 +10,4 @@ ctx',
      ' keep',
      '-old',
      '+new one',
      '+new two',
      ' tail',
      'diff --git a/game/src/b.js b/game/src/b.js',
      'new file mode 100644',
      '--- /dev/null',
      '+++ b/game/src/b.js',
      '@@ -0,0 +1,2 @@',
      '+-- not a header',
      '+x',
      '\\ No newline at end of file',
    ].join('\n');
    const files = parseUnifiedDiff(diff);
    expect(files.map((f) => [f.path, f.status])).toEqual([
      ['src/a.js', 'modified'],
      ['src/b.js', 'added'],
    ]);
    expect(files[0]?.hunks[0]?.lines).toEqual([
      { type: 'context', text: 'keep', no: 10 },
      { type: 'del', text: 'old', no: null },
      { type: 'add', text: 'new one', no: 11 },
      { type: 'add', text: 'new two', no: 12 },
      { type: 'context', text: 'tail', no: 13 },
    ]);
    expect(files[1]?.hunks[0]?.lines.map((l) => l.text)).toEqual(['-- not a header', 'x']);
  });
});

describe('teacher prompt', () => {
  it.each(['fr', 'en'] as const)('is part of the %s system prompt with the glossary', (locale) => {
    const prompt = buildSystemPrompt(
      {
        id: 'abc-1234',
        name: 'Jeu',
        emoji: '🎮',
        dimension: '2d',
        genre: 'platformer',
        style: 'pixel-art',
        theme: null,
        templateId: 'platformer-2d',
        wizard: {},
        locale,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      { engine: 'phaser' },
      locale,
    );
    expect(prompt).not.toContain('{{');
    expect(prompt).toContain('💡');
    expect(prompt).toContain('code-notes.json');
    // The vocabulary comes from the reviewed glossary of that language.
    expect(prompt).toContain(locale === 'fr' ? 'boucle de jeu' : 'game loop');
    expect(prompt).toContain(locale === 'fr' ? 'collision' : 'collision');
    // Placeholders of the project part are still filled.
    expect(prompt).toContain('platformer-2d');
  });
});

// ---------------------------------------------------------------------------------------------
// HTTP: the code view and the value edit
// ---------------------------------------------------------------------------------------------

const BAT_JS = [
  '// Bats fly in a sine wave.',
  'export const BAT_SPEED = 150;',
  'export const BAT_TINT = "#8844cc";',
  'export const BAT_HUNGRY = true;',
  'export function update(bat, dt) {',
  '  bat.x -= BAT_SPEED * dt;',
  '}',
  '',
].join('\n');

const NOTES = {
  schemaVersion: 1,
  notes: [{ file: 'src/bat.js', line: 2, fr: 'La vitesse des chauves-souris.', en: 'Bat speed.' }],
};

const runner: AgentRunner = {
  async run(input) {
    writeFileSync(join(input.gameDir, 'src', 'bat.js'), BAT_JS);
    writeFileSync(join(input.gameDir, 'code-notes.json'), JSON.stringify(NOTES));
    input.onEvent({ type: 'text', delta: "J'ai ajouté une chauve-souris." });
    return { outcome: 'success', sessionId: 's', finalText: "J'ai ajouté une chauve-souris." };
  },
};

let env: ReturnType<typeof makeTempRoot>;
let ctx: AppContext;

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

async function generated(): Promise<string> {
  const res = await ctx.app.inject({
    method: 'POST',
    url: '/api/projects',
    payload: { name: 'Jeu code', emoji: '🎮' },
  });
  const id = res.json().project.id as string;
  for (const [stepId, value] of [
    ['dimension', '2d'],
    ['genre', 'platformer'],
  ]) {
    await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/wizard`,
      payload: { stepId, value },
    });
  }
  expect(
    (await ctx.app.inject({ method: 'POST', url: `/api/projects/${id}/generate` })).statusCode,
  ).toBe(200);
  return id;
}

async function chatTurn(id: string): Promise<void> {
  const res = await ctx.app.inject({
    method: 'POST',
    url: `/api/projects/${id}/chat`,
    payload: { message: 'Ajoute une chauve-souris', locale: 'fr' },
  });
  expect(res.statusCode).toBe(200);
  expect(res.body).toContain('event: done');
}

const edit = (id: string, body: Record<string, unknown>) =>
  ctx.app.inject({ method: 'POST', url: `/api/projects/${id}/code/edit`, payload: body });

describe('code view and edit API', () => {
  it('has nothing to show before the first AI step', async () => {
    const id = await generated();
    const res = await ctx.app.inject(`/api/projects/${id}/code`);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ step: null, files: [] });
  });

  it('shows the code of the last AI step with notes, annotations and editable values', async () => {
    const id = await generated();
    await chatTurn(id);
    const res = await ctx.app.inject(`/api/projects/${id}/code`);
    expect(res.statusCode).toBe(200);
    const view = CodeViewResponseSchema.parse(res.json());
    expect(view.step?.kind).toBe('ai');
    // The notes file itself is not shown, the bat code is.
    expect(view.files.map((f) => f.path)).toEqual(['src/bat.js']);
    const lines = view.files[0]?.hunks.flatMap((h) => h.lines) ?? [];
    expect(lines.every((l) => l.type === 'add')).toBe(true);
    const speed = lines.find((l) => l.text.includes('BAT_SPEED ='));
    expect(speed).toMatchObject({
      no: 2,
      annotation: { text: { fr: 'La vitesse des chauves-souris.', en: 'Bat speed.' } },
      literals: [{ raw: '150', kind: 'number', column: 25 }],
    });
    // A line the AI did not explain gets a rule-based annotation.
    expect(lines.find((l) => l.text.startsWith('export function update'))?.annotation).toEqual({
      key: 'learn:code.note.function',
      params: { name: 'update' },
    });
    expect(lines.find((l) => l.text.includes('BAT_HUNGRY'))?.literals?.[0]?.kind).toBe('boolean');
    expect(lines.find((l) => l.text.includes('BAT_TINT'))?.literals?.[0]?.kind).toBe('color');
  });

  it('changes a value as a history step that restore can undo', async () => {
    const id = await generated();
    await chatTurn(id);
    const before = (await ctx.app.inject(`/api/projects/${id}/history`)).json().steps;

    const ok = await edit(id, {
      file: 'src/bat.js',
      line: 2,
      column: 25,
      oldValue: '150',
      newValue: '220',
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ value: '220', step: { kind: 'code' } });
    const file = join(ctx.store.gameDir(id), 'src', 'bat.js');
    expect(readFileSync(file, 'utf8')).toContain('BAT_SPEED = 220;');

    const after = (await ctx.app.inject(`/api/projects/${id}/history`)).json().steps;
    expect(after).toHaveLength(before.length + 1);
    expect(after[0]).toMatchObject({
      kind: 'code',
      title: { key: 'projects:step.code', params: { file: 'src/bat.js', line: 2 } },
    });

    // The view shows the edited value now (and still the AI step as the source).
    const view = (await ctx.app.inject(`/api/projects/${id}/code`)).json();
    expect(JSON.stringify(view)).toContain('BAT_SPEED = 220;');

    // Undo = restore the step before the edit.
    const restore = await ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${id}/history/${before[0].id}/restore`,
    });
    expect(restore.statusCode).toBe(200);
    expect(readFileSync(file, 'utf8')).toContain('BAT_SPEED = 150;');
  });

  it('refuses stale, invalid and unsafe edits without touching the files', async () => {
    const id = await generated();
    await chatTurn(id);
    const file = join(ctx.store.gameDir(id), 'src', 'bat.js');
    const base = { file: 'src/bat.js', line: 2, column: 25, oldValue: '150' };

    const stale = await edit(id, { ...base, oldValue: '151', newValue: '10' });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.messageKey).toBe('errors:code_stale');

    const badNumber = await edit(id, { ...base, newValue: '1; alert(1)' });
    expect(badNumber.statusCode).toBe(400);
    expect(badNumber.json().error.messageKey).toBe('errors:code_value_invalid');

    const outside = await edit(id, { ...base, file: '../project.json', newValue: '1' });
    expect(outside.statusCode).toBe(400);
    const hidden = await edit(id, { ...base, file: '.git/config', newValue: '1' });
    expect(hidden.statusCode).toBe(400);
    const notCode = await edit(id, { ...base, file: 'index.html', newValue: '1' });
    expect(notCode.statusCode).toBe(400);
    const unchanged = await edit(id, { ...base, newValue: '150' });
    expect(unchanged.statusCode).toBe(400);

    expect(readFileSync(file, 'utf8')).toBe(BAT_JS);
    const history = (await ctx.app.inject(`/api/projects/${id}/history`)).json().steps;
    expect(history[0].kind).toBe('ai');
  });
});

describe('ProjectStore.editCode', () => {
  it('puts the file back when the game no longer loads', async () => {
    const store = new ProjectStore({
      projectsDir: env.config.projectsDir,
      templates: new TemplateRegistry(env.config.templatesDir),
      assets: new AssetIndex(env.config.assetsDir),
      validate: async () => ({ ok: false, problems: ['boom'] }),
    });
    const { project } = await store.create({ name: 'Jeu revert', emoji: '🎮' });
    await store.answerWizard(project.id, { stepId: 'dimension', value: '2d' });
    await store.answerWizard(project.id, { stepId: 'genre', value: 'platformer' });
    await store.generate(project.id);
    writeFileSync(join(store.gameDir(project.id), 'src', 'bat.js'), BAT_JS);
    await store.withLock(project.id, () => store.commitAiStep(project.id, 'Bat', 'fr'));

    await expect(
      store.editCode(project.id, {
        file: 'src/bat.js',
        line: 2,
        column: 25,
        oldValue: '150',
        newValue: '300',
      }),
    ).rejects.toMatchObject({ code: 'invalid_request', messageKey: 'errors:code_invalid' });
    expect(readFileSync(join(store.gameDir(project.id), 'src', 'bat.js'), 'utf8')).toBe(BAT_JS);
    expect((await store.history(project.id))[0]?.kind).toBe('ai');
  });
});
