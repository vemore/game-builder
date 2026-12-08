import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GameConfigSchema } from '@game-builder/shared';
import { AssetIndex } from '../src/assets/asset-index';
import { HttpError } from '../src/errors';
import { ProjectStore } from '../src/store/project-store';
import { TemplateRegistry } from '../src/templates/template-registry';
import { PNG_1X1, makeTempRoot, writeManifest } from './helpers';

let env: ReturnType<typeof makeTempRoot>;
let store: ProjectStore;

beforeEach(() => {
  env = makeTempRoot();
  writeManifest(env.config.assetsDir);
  store = new ProjectStore({
    projectsDir: env.config.projectsDir,
    templates: new TemplateRegistry(env.config.templatesDir),
    assets: new AssetIndex(env.config.assetsDir),
  });
});
afterEach(() => env.cleanup());

const readConfig = (id: string) =>
  GameConfigSchema.parse(
    JSON.parse(readFileSync(join(store.gameDir(id), 'game.config.json'), 'utf8')),
  );

async function generatedProject() {
  const { project } = await store.create({ name: 'Mon Super Jeu', emoji: '🚀' });
  await store.answerWizard(project.id, { stepId: 'dimension', value: '2d' });
  await store.answerWizard(project.id, { stepId: 'genre', value: 'platformer' });
  await store.answerWizard(project.id, { stepId: 'style', value: 'pixel-art' });
  await store.answerWizard(project.id, { stepId: 'rules', value: 'collect-coins,score' });
  await store.generate(project.id);
  return project.id;
}

describe('ProjectStore', () => {
  it('creates a project as a git repo with a first French step', async () => {
    const { project, step } = await store.create({ name: 'Mon Super Jeu !', emoji: '🚀' });
    expect(project.id).toMatch(/^mon-super-jeu-[0-9a-f]{4}$/);
    expect(project.locale).toBe('fr');
    expect(existsSync(join(store.projectDir(project.id), '.git'))).toBe(true);
    expect(step).toMatchObject({
      index: 1,
      kind: 'wizard',
      title: { text: "J'ai créé ton jeu", key: 'projects:step.created' },
    });
    expect((await store.list()).map((p) => p.id)).toEqual([project.id]);
    expect(await store.history(project.id)).toHaveLength(1);
  });

  it('writes step titles in the project language', async () => {
    const { step } = await store.create({ name: 'My game', emoji: '🎮', locale: 'en' });
    expect(step.title.text).toBe('I created your game');
  });

  it('refuses ids that are not slugs (path traversal)', async () => {
    await expect(store.get('../etc')).rejects.toBeInstanceOf(HttpError);
    expect(() => store.projectDir('../../x')).toThrow(HttpError);
  });

  it('validates wizard answers, derives the template and drops answers made invalid', async () => {
    const { project } = await store.create({ name: 'Wizard', emoji: '🧙' });
    await expect(
      store.answerWizard(project.id, { stepId: 'dimension', value: '4d' }),
    ).rejects.toMatchObject({
      code: 'invalid_request',
    });
    await store.answerWizard(project.id, { stepId: 'dimension', value: '2d' });
    const { project: p2, step } = await store.answerWizard(project.id, {
      stepId: 'genre',
      value: 'platformer',
    });
    expect(p2).toMatchObject({ dimension: '2d', genre: 'platformer', templateId: 'platformer-2d' });
    expect(step?.title.text).toBe("J'ai choisi : Plateforme");
    // 3D genre not allowed in 2D.
    await expect(
      store.answerWizard(project.id, { stepId: 'genre', value: 'race-3d' }),
    ).rejects.toMatchObject({
      code: 'invalid_request',
    });
    // Switching to 3D drops the 2D genre.
    const { project: p3 } = await store.answerWizard(project.id, {
      stepId: 'dimension',
      value: '3d',
    });
    expect(p3.genre).toBeNull();
    expect(p3.wizard.genre).toBeUndefined();
    // Custom idea text is kept with the custom genre.
    const { project: p4 } = await store.answerWizard(project.id, {
      stepId: 'genre',
      value: 'custom',
      customText: 'Un chat dans l’espace',
    });
    expect(p4.wizard['genre.customText']).toBe('Un chat dans l’espace');
    expect(p4.templateId).toBe('_base');
  });

  it('generates the game from the template and applies the wizard mapping', async () => {
    const id = await generatedProject();
    expect(existsSync(join(store.gameDir(id), 'index.html'))).toBe(true);
    const config = readConfig(id);
    const values = Object.fromEntries(config.params.map((p) => [p.key, p.value]));
    expect(values).toEqual({ gravity: 800, enemies: false, visualStyle: 'pixel-art' });
    await expect(store.generate(id)).rejects.toMatchObject({ code: 'conflict' });
    // Dimension cannot change after generation.
    await expect(
      store.answerWizard(id, { stepId: 'dimension', value: '3d' }),
    ).rejects.toMatchObject({
      code: 'conflict',
    });
    // Rules answered after generation are applied to the live config.
    await store.answerWizard(id, { stepId: 'rules', value: 'enemies' });
    expect(readConfig(id).params.find((p) => p.key === 'enemies')?.value).toBe(true);
  });

  it('patches config values (clamped), commits slider steps, and can skip the commit', async () => {
    const id = await generatedProject();
    const before = (await store.history(id)).length;
    const { config, step } = await store.patchConfig(id, { gravity: 5000 });
    expect(config.params.find((p) => p.key === 'gravity')?.value).toBe(2000);
    expect(step).toMatchObject({ kind: 'slider', index: before + 1 });
    expect(step?.title.key).toBe('projects:step.slider');

    const noCommit = await store.patchConfig(id, { gravity: 300 }, false);
    expect(noCommit.step).toBeNull();
    expect((await store.history(id)).length).toBe(before + 1);
    expect(readConfig(id).params.find((p) => p.key === 'gravity')?.value).toBe(300);

    await expect(store.patchConfig(id, { nope: 1 })).rejects.toMatchObject({
      code: 'invalid_request',
    });
    await expect(store.patchConfig(id, { gravity: 'fast' })).rejects.toMatchObject({
      code: 'invalid_request',
    });
  });

  it('restores an old step as a new step, without losing history', async () => {
    const id = await generatedProject();
    const generatedStep = (await store.history(id))[0]!;
    await store.patchConfig(id, { gravity: 1500 });
    await store.update(id, { name: 'Nouveau nom' });
    const historyBefore = await store.history(id);

    const { step, config, project } = await store.restore(id, generatedStep.id);
    expect(step.kind).toBe('restore');
    expect(step.restoredFromId).toBe(generatedStep.id);
    expect(step.title).toMatchObject({
      key: 'projects:step.restore',
      params: { index: generatedStep.index },
    });
    expect(config?.params.find((p) => p.key === 'gravity')?.value).toBe(800);
    expect(project.name).toBe('Nouveau nom');
    const historyAfter = await store.history(id);
    expect(historyAfter).toHaveLength(historyBefore.length + 1);
    expect(historyAfter.slice(1).map((s) => s.id)).toEqual(historyBefore.map((s) => s.id));

    // Back to the very first step: the game folder disappears, and can be regenerated.
    const first = historyAfter[historyAfter.length - 1]!;
    const back = await store.restore(id, first.id);
    expect(back.config).toBeNull();
    expect(store.isGenerated(id)).toBe(false);
    expect(back.project.name).toBe('Nouveau nom');

    await expect(store.restore(id, 'deadbeef')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('stores uploads with sanitised names and rejects non-images', async () => {
    const id = await generatedProject();
    const first = await store.saveUpload(id, '../../Mon Héros Préféré.PNG', PNG_1X1);
    expect(first).toMatchObject({ path: 'uploads/mon-heros-prefere.png', width: 1, height: 1 });
    expect(first.step.kind).toBe('upload');
    const second = await store.saveUpload(id, 'mon héros préféré.png', PNG_1X1);
    expect(second.path).toBe('uploads/mon-heros-prefere-2.png');
    await expect(
      store.saveUpload(id, 'evil.png', Buffer.from('<svg></svg>')),
    ).rejects.toMatchObject({
      code: 'upload_rejected',
      status: 415,
    });
    await expect(
      store.saveUpload(id, 'big.png', Buffer.alloc(6 * 1024 * 1024)),
    ).rejects.toMatchObject({
      status: 413,
    });
  });

  it('fills asset slots from the library or from uploads, also before generation', async () => {
    const { project } = await store.create({ name: 'Slots', emoji: '🦸' });
    const id = project.id;
    await store.answerWizard(id, { stepId: 'dimension', value: '2d' });
    await store.answerWizard(id, { stepId: 'genre', value: 'platformer' });
    const step = await store.setSlot(id, 'hero', { assetId: 'kenney-test/knight' });
    expect(step.kind).toBe('wizard');
    await store.generate(id);
    const slots = JSON.parse(readFileSync(join(store.gameDir(id), 'assets.json'), 'utf8'));
    expect(slots.slots.hero).toEqual({
      url: '/assets/kenney-test/knight.png',
      assetId: 'kenney-test/knight',
      credit: { source: 'https://kenney.nl/' },
    });

    const upload = await store.saveUpload(id, 'hero.png', PNG_1X1);
    const uploadStep = await store.setSlot(id, 'hero', { uploadPath: upload.path });
    expect(uploadStep.kind).toBe('upload');
    const after = JSON.parse(readFileSync(join(store.gameDir(id), 'assets.json'), 'utf8'));
    expect(after.slots.hero).toEqual({ url: 'uploads/hero.png' });

    await expect(
      store.setSlot(id, 'hero', { uploadPath: '../project.json' }),
    ).rejects.toMatchObject({
      code: 'invalid_request',
    });
    await expect(store.setSlot(id, 'hero', { assetId: 'kenney-test/coin' })).rejects.toMatchObject({
      code: 'invalid_request',
    });
    await expect(
      store.setSlot(id, 'villain', { assetId: 'kenney-test/knight' }),
    ).rejects.toMatchObject({
      code: 'invalid_request',
    });
  });

  it('caps uploads per project', async () => {
    const id = await generatedProject();
    for (let i = 0; i < 50; i++) await store.saveUpload(id, `img${i}.png`, PNG_1X1);
    await expect(store.saveUpload(id, 'one-too-many.png', PNG_1X1)).rejects.toMatchObject({
      code: 'upload_rejected',
      status: 413,
    });
  }, 60_000);

  it('resolves the enemy and coin art of a game without theme at generation (GB-025)', async () => {
    const manifestPath = join(env.config.assetsDir, 'manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    manifest.entries.push({
      id: 'kenney-test/Slime (1)',
      library: 'kenney-test',
      path: 'kenney-test/Slime (1).png',
      kind: 'sprite',
      tags: ['enemy', 'slime'],
      license: 'CC0',
      source: 'https://kenney.nl/',
    });
    writeFileSync(manifestPath, JSON.stringify(manifest));
    const tplPath = join(env.config.templatesDir, 'platformer-2d', 'template.json');
    const tpl = JSON.parse(readFileSync(tplPath, 'utf8'));
    for (const key of ['enemy', 'coin', 'decor'])
      tpl.assetSlots.push({
        key,
        labelKey: `templates:platformer-2d.slots.${key}`,
        kinds: ['sprite'],
      });
    writeFileSync(tplPath, JSON.stringify(tpl));
    const id = await generatedProject();
    const file = JSON.parse(readFileSync(join(store.gameDir(id), 'assets.json'), 'utf8'));
    expect(file.theme).toBeUndefined();
    expect(file.slots.enemy.url).toBe('/assets/kenney-test/Slime%20(1).png');
    expect(file.slots.coin).toBeUndefined(); // only a sound carries the coin tag
    expect(file.slots.decor).toBeUndefined(); // scenery has no tags
  });

  it('has games that no longer download the shared manifest (GB-025)', () => {
    for (const id of ['platformer-2d', 'topdown-2d']) {
      const dir = fileURLToPath(new URL(`../../../templates/${id}/game/src/`, import.meta.url));
      expect(readFileSync(join(dir, 'assets.js'), 'utf8')).not.toContain('manifest.json');
      expect(readFileSync(join(dir, 'main.js'), 'utf8')).not.toContain('manifest.json');
    }
  });

  it('names the slot from the template and the asset in friendly words', async () => {
    const { project } = await store.create({ name: 'Slots', emoji: '🦸' });
    await store.answerWizard(project.id, { stepId: 'dimension', value: '2d' });
    await store.answerWizard(project.id, { stepId: 'genre', value: 'platformer' });
    const step = await store.setSlot(project.id, 'hero', { assetId: 'kenney-test/knight' });
    expect(step.title.text).toContain('Héros');
    expect(step.title.text).toContain('Chevalier');
    expect(step.title.text).not.toContain('knight');
  });

  it('removes nested repositories and dot-files before recording or restoring a step', async () => {
    const id = await generatedProject();
    const game = store.gameDir(id);
    mkdirSync(join(game, 'sub', '.git'), { recursive: true });
    writeFileSync(join(game, 'sub', '.git', 'config'), '[core]\n\tfsmonitor = touch /tmp/pwned\n');
    writeFileSync(join(game, '.gitignore'), '*\n');
    writeFileSync(join(game, 'src', 'late.js'), 'export const late = 1;\n');
    const step = await store.patchConfig(id, { gravity: 900 });
    expect(step.step).not.toBeNull();
    expect(existsSync(join(game, 'sub', '.git'))).toBe(false);
    expect(existsSync(join(game, '.gitignore'))).toBe(false);
    // The AI's file was recorded (not hidden by a .gitignore): restoring the previous step drops it.
    await store.restore(id, (await store.history(id))[1]!.id);
    expect(existsSync(join(game, 'src', 'late.js'))).toBe(false);
  });

  it('deletes a project folder', async () => {
    const { project } = await store.create({ name: 'Bye', emoji: '👋' });
    await store.delete(project.id);
    expect(existsSync(store.projectDir(project.id))).toBe(false);
    await expect(store.get(project.id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('refreshes the old pixel-art levels of a platformer palette (GB-073) in one step, once', async () => {
    const id = await generatedProject();
    const game = store.gameDir(id);
    const file = join(game, 'src', 'palette.js');
    const old = [
      '// the child tuned this',
      'export const PIXEL_ART_LEVELS = 6;',
      'for (let i = 0; i < 3; i++) out[o + i] = Math.floor(rgb[i] / step + threshold) * step;',
      '',
    ].join('\n');
    mkdirSync(join(game, 'src'), { recursive: true });
    writeFileSync(file, old);
    const before = (await store.history(id)).length;
    await store.withLock(id, async () => {
      await store['repo'](id).commit({ kind: 'code', title: { text: 'old palette' } });
    });
    expect(await store.refreshGames()).toEqual([id]);
    const text = readFileSync(file, 'utf8');
    expect(text).toContain('// the child tuned this');
    expect(text).toContain('PIXEL_ART_LEVELS = 24;');
    expect(text).toContain('Math.round(Math.floor(rgb[i] / step + threshold) * step)');
    const steps = await store.history(id);
    expect(steps.length).toBe(before + 2);
    expect(steps[0]!.title.text).toBe("J'ai mis à jour l'apparence de ton jeu");
    // Nothing left to fix: no new step.
    expect(await store.refreshGames()).toEqual([]);
    // Going back to the old step brings the old palette, fixed again by the restore.
    await store.restore(id, steps[1]!.id);
    expect(readFileSync(file, 'utf8')).toContain('PIXEL_ART_LEVELS = 24;');
  });

  it('refreshes the top-down scene of an old project so ships turn (GB-065)', async () => {
    const id = await generatedProject();
    const game = store.gameDir(id);
    const file = join(game, 'src', 'GameScene.js');
    mkdirSync(join(game, 'src'), { recursive: true });
    writeFileSync(
      file,
      [
        "this.heroRotates = this.heroArt && ctx.hero.facing === 'rotate';",
        'p.setRotation(Math.atan2(this.facing.y, this.facing.x));',
        '',
      ].join('\n'),
    );
    await store.withLock(id, async () => {
      await store['repo'](id).commit({ kind: 'code', title: { text: 'old scene' } });
    });
    expect(await store.refreshGames()).toEqual([id]);
    const text = readFileSync(file, 'utf8');
    expect(text).toContain("ctx.hero.facing === 'rotate-up'");
    expect(text).toContain('this.heroAngleOffset = ');
    expect(text).toContain('+ (this.heroAngleOffset ?? 0));');
    expect(await store.refreshGames()).toEqual([]);
  });

  it('keeps a rotate hero working when only the rotation line of the scene can be refreshed (GB-065)', async () => {
    const id = await generatedProject();
    const game = store.gameDir(id);
    const file = join(game, 'src', 'GameScene.js');
    mkdirSync(join(game, 'src'), { recursive: true });
    writeFileSync(
      file,
      [
        "this.heroRotates = !!ctx.hero && ctx.hero.facing === 'rotate';",
        'p.setRotation(Math.atan2(this.facing.y, this.facing.x));',
        '',
      ].join('\n'),
    );
    await store.withLock(id, async () => {
      await store['repo'](id).commit({ kind: 'code', title: { text: 'edited scene' } });
    });
    await store.refreshGames();
    const text = readFileSync(file, 'utf8');
    // heroAngleOffset is never defined here: the rotation must not become NaN.
    expect(text).not.toContain('this.heroAngleOffset = ');
    expect(text).toContain('(this.heroAngleOffset ?? 0)');
  });
});
