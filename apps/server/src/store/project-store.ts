import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  AssetSlotsFileSchema,
  GameConfigSchema,
  ProjectIdSchema,
  ProjectSchema,
  UPLOAD_MAX_BYTES,
  humanizeAssetName,
  WIZARD_STEP_IDS,
  applyValues,
  assetUrl,
  dimensionOfView,
  heroFitsProject,
  viewOf,
  viewsFor,
  withDerivedDimension,
  computeThemeValues,
  computeWizardValues,
  getWizardStep,
  isValidAnswer,
  resolveTemplateId,
  answerIds,
  readCustomRules,
  CUSTOM_BASE_TEMPLATE,
  IDEA_KEYS,
  INVENTED_THEME_ID,
  skyChoices,
  skyUrl,
  DEFAULT_LOCALE,
  type ProjectBuild,
  type AssetSlotsFile,
  type CodeEditRequest,
  type CodeEditResponse,
  type CodeViewResponse,
  type FileContentResponse,
  type FilesResponse,
  type StepDiffResponse,
  type CreateProjectRequest,
  type GameConfig,
  type GameConfigValues,
  type Locale,
  type Project,
  type SetSlotRequest,
  type Step,
  type TemplateMeta,
  type StepKind,
  type StepTitle,
  type UpdateProjectRequest,
  type WizardAnswerRequest,
  type WizardAnswers,
  type WizardStepId,
  type Dimension,
  type GameView,
  heroName,
  heroSlotValue,
  assetPathFromUrl,
  type Credit,
} from '@game-builder/shared';
import { validateGame, type ValidationResult } from '../agent/validate-game';
import type { AnimationIndex } from '../assets/animation-index';
import type { AssetIndex } from '../assets/asset-index';
import type { PackIndexStore } from '../assets/pack-index';
import type { ThemeCatalog } from '../assets/theme-catalog';
import { pickTagSlots } from '../assets/tag-slots';
import { pickGroundSlot } from '../assets/ground-tiles';
import { pickSkySlot } from '../assets/sky-slots';
import { CompositeIndex } from '../assets/composite-index';
import { pickThemeSlots } from '../assets/theme-slots';
import { modelOnlyTheme, pickThemeModelSlots } from '../assets/theme-models';
import { HeroIndex } from '../assets/hero-index';
import { buildCodeView, buildStepDiff, listGameFiles, readGameFile } from '../code/code-view';
import { applyEdit, planCodeEdit, revertEdit } from '../code/code-edit';
import { HttpError, conflict, invalid, notFound, notGenerated } from '../errors';
import { hasKey, t } from '../i18n';
import type { TemplateRegistry } from '../templates/template-registry';
import { isInside, readJson, writeJson } from '../util/fs';
import { cleanSize, sniffImage } from '../util/image';
import { KeyedMutex } from '../util/keyed-mutex';
import { newProjectId, sanitizeFileBase } from '../util/names';
import { addMissingParams, migrateTreeSlot, refreshGameFiles } from './game-refresh';
import { GitRepo } from './git-repo';

export interface ProjectStoreOptions {
  projectsDir: string;
  templates: TemplateRegistry;
  assets: AssetIndex;
  /** Hero index (defaults to the one of data/assets). */
  heroes?: HeroIndex;
  /** Themes of the asset packs (GB-022): without them any theme id is accepted and no slot is filled. */
  themes?: Pick<ThemeCatalog, 'isAvailable' | 'availability'>;
  packs?: Pick<PackIndexStore, 'index'>;
  animations?: Pick<AnimationIndex, 'animations'>;
  /** Composed elements of the packs (GB-100); defaults to the index of data/assets. */
  composites?: Pick<CompositeIndex, 'extraRoleItems'>;
  now?: () => Date;
  /** Load check run after a code edit (defaults to `validateGame`). */
  validate?: (gameDir: string) => Promise<ValidationResult>;
}

/** Per-project upload budget (the data volume is shared by every project). */
const UPLOAD_MAX_FILES = 50;
const UPLOAD_MAX_TOTAL_BYTES = 50 * 1024 * 1024;

/** Project wizard keys used to remember asset slots chosen before the game exists. */
const PENDING_SLOT_PREFIX = 'slot.';
const CUSTOM_TEXT_SUFFIX = '.customText';

export interface UploadResult {
  path: string;
  width?: number;
  height?: number;
  step: Step;
}

/**
 * Projects on disk: data/projects/<id>/ is a git repository holding project.json and game/.
 * Every change the child can see in the timeline is one commit (a "step"); restoring a step
 * creates a new step and never rewrites history. All mutations of a project are serialised.
 */
export class ProjectStore {
  readonly projectsDir: string;
  private readonly templates: TemplateRegistry;
  private readonly assets: AssetIndex;
  private readonly heroes: HeroIndex;
  private readonly composites: Pick<CompositeIndex, 'extraRoleItems'>;
  private readonly themes: ProjectStoreOptions['themes'];
  private readonly packs: ProjectStoreOptions['packs'];
  private readonly animations: ProjectStoreOptions['animations'];
  private readonly now: () => Date;
  private readonly validate: (gameDir: string) => Promise<ValidationResult>;
  private readonly mutex = new KeyedMutex();

  constructor(options: ProjectStoreOptions) {
    this.projectsDir = options.projectsDir;
    this.templates = options.templates;
    this.assets = options.assets;
    this.heroes = options.heroes ?? new HeroIndex(options.assets.assetsDir);
    this.composites = options.composites ?? new CompositeIndex(options.assets.assetsDir);
    this.themes = options.themes;
    this.packs = options.packs;
    this.animations = options.animations;
    this.now = options.now ?? (() => new Date());
    this.validate = options.validate ?? validateGame;
  }

  // -------------------------------------------------------------------------------------------
  // Paths
  // -------------------------------------------------------------------------------------------

  /** Validate a project id (slug) and return it; refuses anything path-like. */
  checkId(id: string): string {
    if (!ProjectIdSchema.safeParse(id).success) throw notFound(`invalid project id`);
    return id;
  }

  projectDir(id: string): string {
    return join(this.projectsDir, this.checkId(id));
  }

  gameDir(id: string): string {
    return join(this.projectDir(id), 'game');
  }

  private repo(id: string): GitRepo {
    return new GitRepo(this.projectDir(id));
  }

  /** Run `fn` with exclusive access to the project (used by the AI turn too). */
  withLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
    return this.mutex.run(this.checkId(id), fn);
  }

  // -------------------------------------------------------------------------------------------
  // Projects
  // -------------------------------------------------------------------------------------------

  async list(): Promise<Project[]> {
    if (!existsSync(this.projectsDir)) return [];
    const dirs = await readdir(this.projectsDir, { withFileTypes: true });
    const projects: Project[] = [];
    for (const d of dirs) {
      if (!d.isDirectory() || !ProjectIdSchema.safeParse(d.name).success) continue;
      const p = await this.readProject(d.name).catch(() => null);
      if (p) projects.push(p);
    }
    return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async get(id: string): Promise<Project> {
    const project = await this.readProject(this.checkId(id)).catch(() => null);
    if (!project) throw notFound(`project ${id}`);
    return project;
  }

  async create(req: CreateProjectRequest): Promise<{ project: Project; step: Step }> {
    await mkdir(this.projectsDir, { recursive: true });
    let id = newProjectId(req.name);
    for (let i = 0; existsSync(join(this.projectsDir, id)); i++) {
      if (i > 20) throw new HttpError('internal', 'could not allocate a project id');
      id = newProjectId(req.name);
    }
    return this.mutex.run(id, async () => {
      const now = this.now().toISOString();
      const project = ProjectSchema.parse({
        id,
        name: req.name,
        emoji: req.emoji,
        dimension: null,
        genre: null,
        style: null,
        theme: null,
        templateId: null,
        wizard: {},
        locale: req.locale ?? DEFAULT_LOCALE,
        createdAt: now,
        updatedAt: now,
      });
      const repo = this.repo(id);
      await repo.init();
      await this.writeProject(project);
      const step = await repo.commit({
        kind: 'wizard',
        title: this.title(project.locale, 'projects:step.created'),
      });
      return { project, step };
    });
  }

  async update(id: string, patch: UpdateProjectRequest): Promise<Project> {
    return this.withLock(id, async () => {
      const project = await this.get(id);
      const next = ProjectSchema.parse({ ...project, ...patch, updatedAt: this.stamp() });
      await this.writeProject(next);
      return next;
    });
  }

  async delete(id: string): Promise<void> {
    await this.withLock(id, async () => {
      await this.get(id);
      await rm(this.projectDir(id), { recursive: true, force: true });
    });
  }

  /** True once the template has been copied into game/. */
  isGenerated(id: string): boolean {
    return existsSync(join(this.gameDir(id), 'index.html'));
  }

  // -------------------------------------------------------------------------------------------
  // Wizard and generation
  // -------------------------------------------------------------------------------------------

  async answerWizard(
    id: string,
    req: WizardAnswerRequest,
  ): Promise<{ project: Project; step: Step | null }> {
    return this.withLock(id, () => this.answerWizardLocked(id, req, { commit: true }));
  }

  /**
   * Change the theme of a generated game from inside a companion turn (GB-098). Same rules and
   * same repaint as the wizard answer, but nothing is committed: the end of the turn commits
   * `project.json` and `game/` as one step, and a cancelled or failed turn discards them.
   * Only call it from an AI turn: the project lock is already held by `ChatService.attempt`
   * (the lock is not re-entrant, taking it again would block).
   */
  async applyThemeInTurn(
    id: string,
    req: { themeId: string; customText?: string },
  ): Promise<Project> {
    const { project } = await this.answerWizardLocked(
      id,
      {
        stepId: 'theme',
        value: req.themeId,
        ...(req.customText ? { customText: req.customText } : {}),
      },
      { commit: false },
    );
    return project;
  }

  /** Body of {@link answerWizard}; the caller holds the project lock. */
  private async answerWizardLocked(
    id: string,
    req: WizardAnswerRequest,
    opts: { commit: boolean },
  ): Promise<{ project: Project; step: Step | null }> {
    const project = await this.get(id);
    if (!(WIZARD_STEP_IDS as readonly string[]).includes(req.stepId)) {
      throw invalid(`unknown wizard step ${req.stepId}`);
    }
    const stepId = req.stepId as WizardStepId;
    const wizardStep = getWizardStep(stepId);
    // GB-110: the record the rules read, with `dimension` following `view` and the view of an
    // older project deduced from its genre (written back with this answer only).
    const answers: Record<string, string | undefined> = withDerivedDimension({
      ...project.wizard,
    } as Record<string, string | undefined>);
    const deduced = viewOf(project.wizard);
    if (!answers.view && deduced) answers.view = deduced;
    const value = wizardStep.kind === 'multi' ? normaliseMulti(req.value) : req.value;
    if (!isValidAnswer(wizardStep, value, answers)) {
      throw invalid(`invalid answer "${req.value}" for step ${stepId}`);
    }
    if (wizardStep.kind === 'questions' && !req.ideaAnswers?.length) {
      throw invalid('ideaAnswers expected for the idea step');
    }
    const viewsBefore = viewsFor(
      answers.genre,
      answers.dimension as Dimension | undefined,
      viewOf(answers),
    );
    // A pack theme must exist for the style and the view (the invented theme always does).
    if (stepId === 'theme' && value !== INVENTED_THEME_ID && this.themes) {
      const style = project.wizard.style;
      const found = style ? await this.themes.availability(style, value, viewsBefore) : 'no_style';
      if (found !== 'ok') {
        throw new HttpError('invalid_request', `theme "${value}" is not available`, {
          messageKey:
            found === 'wrong_view' ? 'errors:theme_view_mismatch' : 'errors:theme_unavailable',
        });
      }
    }

    const generated = this.isGenerated(id);
    if (generated && stepId === 'genre' && answers.genre !== value) {
      throw conflict('dimension and genre cannot change once the game is generated');
    }
    if (generated && stepId === 'view') {
      const current = viewOf(answers);
      const changes = current
        ? current !== value
        : dimensionOfView(value as GameView) !== project.dimension;
      if (changes) throw conflict('the view cannot change once the game is generated');
    }

    // New answers; later answers that became invalid are dropped (e.g. 2D -> 3D resets genre).
    const wizard: Record<string, string> = {
      ...project.wizard,
      ...(answers.view ? { view: answers.view } : {}),
      [stepId]: value,
    };
    if (stepId === 'view') wizard.dimension = dimensionOfView(value as GameView);
    const customKey = `${stepId}${CUSTOM_TEXT_SUFFIX}`;
    const previousText = project.wizard[customKey];
    const customValue = wizardStep.customValue ?? 'custom';
    if (wizardStep.allowCustomText && value === customValue && req.customText?.trim()) {
      wizard[customKey] = req.customText.trim();
    } else if (wizardStep.allowCustomText && value !== customValue) {
      delete wizard[customKey];
    }
    // "The companion draws my hero": no picture chosen from the library or online.
    if (stepId === 'hero' && value === 'generate') delete wizard[`${PENDING_SLOT_PREFIX}hero`];
    // A new or different idea: the AI's questions, the answers and the custom rules are stale.
    if (stepId === 'genre' && (answers.genre !== value || wizard[customKey] !== previousText)) {
      for (const k of Object.values(IDEA_KEYS)) delete wizard[k];
      delete wizard.idea;
      if (answers.genre === 'custom' || value === 'custom') delete wizard.rules;
    }
    if (stepId === 'idea' && req.ideaAnswers) {
      const before = wizard[IDEA_KEYS.answers];
      wizard[IDEA_KEYS.answers] = JSON.stringify(req.ideaAnswers);
      // Other answers: the custom rules (and the theme proposed for the idea) are stale.
      if (before !== wizard[IDEA_KEYS.answers]) {
        delete wizard[IDEA_KEYS.rules];
        delete wizard[IDEA_KEYS.theme];
        delete wizard.rules;
      }
    }
    // The theme belongs to a (view, style): another one makes it stale (the hero stays).
    if (
      (stepId === 'view' || stepId === 'style') &&
      answers[stepId] !== undefined &&
      answers[stepId] !== value
    ) {
      delete wizard.theme;
      delete wizard[`theme${CUSTOM_TEXT_SUFFIX}`];
      delete wizard[IDEA_KEYS.theme];
    }
    const order = WIZARD_STEP_IDS.indexOf(stepId);
    for (const later of WIZARD_STEP_IDS.slice(order + 1)) {
      const current = wizard[later];
      if (current === undefined) continue;
      const valid = isValidAnswer(getWizardStep(later), current, wizard);
      if (!valid) delete wizard[later];
    }
    // A genre change on an older project can change the views the theme and the hero must have.
    const viewsAfter = viewsFor(
      wizard.genre,
      wizard.dimension as Dimension | undefined,
      viewOf(wizard),
    );
    if (viewsBefore.join() !== viewsAfter.join()) {
      if (wizard.theme && wizard.theme !== INVENTED_THEME_ID && this.themes) {
        const found = await this.themes.availability(wizard.style, wizard.theme, viewsAfter);
        if (found !== 'ok') {
          delete wizard.theme;
          delete wizard[`theme${CUSTOM_TEXT_SUFFIX}`];
          delete wizard[IDEA_KEYS.theme];
        }
      }
      // A hero picked for another view (waiting for the game to exist) no longer fits.
      const pending = wizard[`${PENDING_SLOT_PREFIX}hero`];
      if (pending && !generated) {
        const heroId = parseHeroId(pending);
        const hero = heroId ? await this.heroes.get(heroId) : undefined;
        if (
          hero &&
          !heroFitsProject(
            hero,
            wizard.genre,
            wizard.dimension as Dimension | undefined,
            viewOf(wizard),
          )
        ) {
          delete wizard[`${PENDING_SLOT_PREFIX}hero`];
          delete wizard.hero;
        }
      }
    }

    const next = ProjectSchema.parse({
      ...project,
      ...this.derive(wizard as WizardAnswers, project),
      wizard,
      updatedAt: this.stamp(),
    });
    await this.writeProject(next);

    // After generation, style / rules answers are applied to the live config right away.
    if (generated && next.templateId && next.templateId !== CUSTOM_BASE_TEMPLATE) {
      const meta = await this.templates.get(next.templateId);
      if (meta) {
        // No template rule reads the theme: answering it must not reset what the child moved.
        if (stepId !== 'theme') {
          const config = await this.readConfig(id);
          const values = computeWizardValues(meta, wizard as WizardAnswers);
          if (Object.keys(values).length) {
            await this.writeConfig(id, applyLenient(config, values));
          }
        }
        // A theme that changed (chosen, replaced, or dropped with the style) repaints the game.
        if (project.wizard.theme !== wizard.theme) {
          await this.reapplyTheme(id, meta, project.wizard, wizard);
        }
      }
    }

    if (!opts.commit) return { project: next, step: null };
    const step = await this.repo(id).commit(
      { kind: 'wizard', title: this.wizardTitle(next, stepId, value) },
      { allowEmpty: true },
    );
    return { project: next, step };
  }

  async generate(id: string): Promise<{ project: Project; step: Step; config: GameConfig }> {
    return this.withLock(id, async () => {
      let project = await this.get(id);
      if (this.isGenerated(id)) throw conflict('game already generated');
      // An older project may hold a theme of another view (GB-110): drop it rather than ship it.
      const held = project.wizard.theme;
      if (held && held !== INVENTED_THEME_ID && this.themes) {
        const a = project.wizard as WizardAnswers;
        const found = await this.themes.availability(
          a.style,
          held,
          viewsFor(a.genre, a.dimension as Dimension | undefined, viewOf(a)),
        );
        if (found !== 'ok') {
          const wizard = { ...project.wizard };
          delete wizard.theme;
          delete wizard[`theme${CUSTOM_TEXT_SUFFIX}`];
          delete wizard[IDEA_KEYS.theme];
          project = { ...project, wizard };
        }
      }
      const answers = this.answersOf(project);
      const templateId = project.templateId ?? resolveTemplateId(answers);
      if (!templateId) throw conflict('choose a genre first');
      // "Autre idée": the neutral base, no genre template (GB-003). The AI builds the game next.
      const custom = templateId === CUSTOM_BASE_TEMPLATE;
      const meta = custom ? null : await this.templates.get(templateId);
      if (!custom && !meta) throw notFound(`template ${templateId}`);
      const source = this.templates.gameDir(templateId);
      if (!existsSync(join(source, 'index.html')))
        throw notFound(`template ${templateId} has no game`);

      const gameDir = this.gameDir(id);
      await mkdir(gameDir, { recursive: true });
      // Merge-copy: uploads made during the wizard (game/uploads/) are kept.
      await cp(source, gameDir, { recursive: true, force: true, errorOnExist: false });

      const config = meta
        ? applyLenient(await this.readConfig(id), {
            // The palette of the theme first: a wizard rule may still override a colour.
            ...computeThemeValues(meta, answers.theme),
            ...computeWizardValues(meta, answers),
          })
        : await this.readConfig(id);
      await this.writeConfig(id, config);

      // Asset slots chosen before the game existed.
      const pending = Object.entries(project.wizard).filter(([k]) =>
        k.startsWith(PENDING_SLOT_PREFIX),
      );
      if (pending.length) {
        const slots = await this.readSlots(id);
        for (const [k, raw] of pending) {
          try {
            slots.slots[k.slice(PENDING_SLOT_PREFIX.length)] = JSON.parse(
              raw,
            ) as AssetSlotsFile['slots'][string];
          } catch {
            // ignore a malformed pending slot
          }
        }
        await writeJson(join(gameDir, 'assets.json'), AssetSlotsFileSchema.parse(slots));
      }

      // Theme (GB-022 step E): the non-hero slots come from the packs of the theme, and games with
      // a theme no longer look pictures up in the global manifest (any style).
      if (!custom && meta && answers.theme) {
        await this.fillThemeSlots(id, gameDir, project, meta.assetSlots?.map((s) => s.key) ?? []);
      } else if (!custom && meta) {
        // No theme (GB-025): the games no longer search the manifest themselves, the enemy / item
        // slots are resolved here from the tags.
        await this.fillTaggedSlots(id, gameDir, meta.assetSlots?.map((s) => s.key) ?? []);
      }

      const next = ProjectSchema.parse({
        ...project,
        ...this.derive(answers, project),
        templateId,
        ...(custom && { build: { status: 'pending' } satisfies ProjectBuild }),
        updatedAt: this.stamp(),
      });
      await this.writeProject(next);
      const title = meta
        ? this.title(next.locale, 'server:step.generated', {
            template: t(next.locale, meta.nameKey, {}, templateId),
          })
        : this.title(next.locale, 'server:step.baseReady');
      const step = await this.repo(id).commit({ kind: 'wizard', title }, { allowEmpty: true });
      return { project: next, step, config };
    });
  }

  // -------------------------------------------------------------------------------------------
  // History
  // -------------------------------------------------------------------------------------------

  /**
   * Bring the template files of every generated project up to date (see `refreshGameFiles`), one
   * step per project that changed. Run when the server starts; returns the ids that were fixed.
   */
  async refreshGames(): Promise<string[]> {
    const fixed: string[] = [];
    for (const project of await this.list()) {
      if (!this.isGenerated(project.id)) continue;
      await this.withLock(project.id, async () => {
        const repo = this.repo(project.id);
        // Leftover settings of the child are not mine to mix into the fix.
        if (await repo.hasChanges()) return;
        const files = await this.refreshOne(project);
        if (!files.length) return;
        await repo.commit({
          kind: 'code',
          title: this.title(project.locale, 'server:step.refreshed'),
        });
        fixed.push(project.id);
      });
    }
    return fixed;
  }

  /**
   * Refresh one generated project: literal file fixes, template params added since the game was
   * made (GB-122) and the old explore-3d `tree` slot moved to `landmark` (GB-133).
   */
  private async refreshOne(project: Project): Promise<string[]> {
    const gameDir = this.gameDir(project.id);
    const files = await refreshGameFiles(gameDir);
    if (project.templateId) {
      const source = this.templates.gameDir(project.templateId);
      if (await addMissingParams(gameDir, source)) files.push('game.config.json');
    }
    if (await migrateTreeSlot(gameDir)) files.push('assets.json');
    return files;
  }

  async history(id: string): Promise<Step[]> {
    await this.get(id);
    return this.repo(id).steps();
  }

  async restore(
    id: string,
    stepId: string,
  ): Promise<{ project: Project; step: Step; config: GameConfig | null }> {
    return this.withLock(id, async () => {
      const current = await this.get(id);
      const repo = this.repo(id);
      const target = await repo.resolveStep(stepId);
      if (!target) throw notFound(`step ${stepId}`);
      const steps = await repo.steps();
      const restored = steps.find((s) => s.id === target);
      if (!restored) throw notFound(`step ${stepId}`);

      await repo.checkoutTree(target);
      // Keep identity fields (name, icon, language) of the current project: only the game and
      // the wizard choices travel back in time.
      const old = await this.readProject(id).catch(() => current);
      const next = ProjectSchema.parse({
        ...old,
        id: current.id,
        name: current.name,
        emoji: current.emoji,
        locale: current.locale,
        createdAt: current.createdAt,
        updatedAt: this.stamp(),
      });
      await this.writeProject(next);
      // An old step brings back the old copy of the template files: fix them again (GB-073).
      if (this.isGenerated(id)) await this.refreshOne(next);
      const step = await repo.commit(
        {
          kind: 'restore',
          title: this.title(next.locale, 'projects:step.restore', { index: restored.index }),
          restoredFromId: target,
        },
        { allowEmpty: true },
      );
      const config = this.isGenerated(id) ? await this.readConfig(id).catch(() => null) : null;
      return { project: next, step, config };
    });
  }

  // -------------------------------------------------------------------------------------------
  // Config (sliders)
  // -------------------------------------------------------------------------------------------

  async getConfig(id: string): Promise<GameConfig> {
    await this.get(id);
    if (!this.isGenerated(id)) throw notGenerated();
    return this.readConfig(id);
  }

  async patchConfig(
    id: string,
    values: GameConfigValues,
    commit = true,
  ): Promise<{ config: GameConfig; step: Step | null }> {
    return this.withLock(id, async () => {
      const project = await this.get(id);
      if (!this.isGenerated(id)) throw notGenerated();
      const config = await this.readConfig(id);
      let next: GameConfig;
      try {
        next = applyValues(config, values);
      } catch (err) {
        throw invalid((err as Error).message);
      }
      await this.writeConfig(id, next);
      if (!commit) return { config: next, step: null };
      const repo = this.repo(id);
      if (!(await repo.hasChanges())) return { config: next, step: null };
      const changed = next.params.filter((p) => p.key in values);
      const labels = changed.map((p) => t(project.locale, p.labelKey, {}, p.key));
      const step = await repo.commit({
        kind: 'slider',
        title: this.title(project.locale, 'projects:step.slider', {
          param: labels.join(', ') || '-',
        }),
      });
      await this.touch(project);
      return { config: next, step };
    });
  }

  // -------------------------------------------------------------------------------------------
  // Code, explained
  // -------------------------------------------------------------------------------------------

  /** The code changed by the last AI step, with explanations (empty before the first AI step). */
  async codeView(id: string): Promise<CodeViewResponse> {
    await this.get(id);
    if (!this.isGenerated(id)) throw notGenerated();
    return buildCodeView(this.repo(id));
  }

  /** What changed between two steps (`from` absent: the step before `to`). Advanced mode. */
  async stepDiff(id: string, toId: string, fromId?: string): Promise<StepDiffResponse> {
    await this.get(id);
    const repo = this.repo(id);
    const steps = await repo.steps();
    const find = async (raw: string): Promise<Step> => {
      const full = await repo.resolveStep(raw);
      const step = steps.find((s) => s.id === full);
      if (!step) throw notFound(`step ${raw}`);
      return step;
    };
    const to = await find(toId);
    // Steps are newest first: the one just before `to` in time is the next in the list.
    const from = fromId ? await find(fromId) : (steps[steps.indexOf(to) + 1] ?? null);
    const files = await buildStepDiff(repo, from?.id ?? null, to.id);
    return { from, to, files };
  }

  /** The code files of the game, read only (advanced mode). */
  async listFiles(id: string): Promise<FilesResponse> {
    await this.get(id);
    if (!this.isGenerated(id)) throw notGenerated();
    return { files: await listGameFiles(this.gameDir(id)) };
  }

  async readFile(id: string, path: string): Promise<FileContentResponse> {
    await this.get(id);
    if (!this.isGenerated(id)) throw notGenerated();
    const file = await readGameFile(this.gameDir(id), path);
    if (!file) throw notFound(`file ${path}`);
    return file;
  }

  /**
   * The child changes one value of the code. Written, checked (the game must still load, else the
   * file is put back) and recorded as a step of kind 'code' that the history can restore past.
   */
  async editCode(id: string, req: CodeEditRequest): Promise<CodeEditResponse> {
    return this.withLock(id, async () => {
      const project = await this.get(id);
      if (!this.isGenerated(id)) throw notGenerated();
      const gameDir = this.gameDir(id);
      const repo = this.repo(id);
      // Pending slider values (commit:false) become their own step first, so the code step
      // contains only this edit.
      if (await repo.hasChanges()) {
        await repo.commit({
          kind: 'slider',
          title: this.title(project.locale, 'server:step.pending'),
        });
      }
      const edit = await planCodeEdit(gameDir, req);
      await applyEdit(gameDir, edit);
      const check = await this.validate(gameDir);
      if (!check.ok) {
        await revertEdit(gameDir, edit);
        throw new HttpError('invalid_request', check.problems.join('\n').slice(0, 1000), {
          messageKey: 'errors:code_invalid',
        });
      }
      await this.touch(project);
      const step = await repo.commit({
        kind: 'code',
        title: this.title(project.locale, 'projects:step.code', {
          file: edit.file,
          line: edit.line,
        }),
      });
      return { step, value: edit.newValue };
    });
  }

  // -------------------------------------------------------------------------------------------
  // Asset slots and uploads
  // -------------------------------------------------------------------------------------------

  async setSlot(id: string, slot: string, req: SetSlotRequest): Promise<Step> {
    return this.withLock(id, async () => {
      const project = await this.get(id);
      if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(slot)) throw invalid('invalid slot name');
      const meta = project.templateId ? await this.templates.get(project.templateId) : null;
      if (meta && meta.assetSlots.length && !meta.assetSlots.some((s) => s.key === slot)) {
        throw invalid(`unknown slot ${slot}`);
      }

      let value: AssetSlotsFile['slots'][string];
      let kind: StepKind;
      let choice: string;
      if (req.heroId !== undefined) {
        const hero = await this.heroes.get(req.heroId);
        if (!hero) throw notFound(`hero ${req.heroId}`);
        if (
          slot === 'hero' &&
          !heroFitsProject(
            hero,
            project.wizard.genre,
            project.wizard.dimension as Dimension | undefined,
            viewOf(project.wizard),
          )
        ) {
          throw new HttpError('invalid_request', `hero ${hero.id} does not fit the game view`, {
            messageKey: 'errors:hero_wrong_view',
          });
        }
        const slotMeta = meta?.assetSlots.find((s) => s.key === slot);
        const heroKind = hero.dimension === '3d' ? 'model' : 'sprite';
        if (slotMeta && slotMeta.kinds.length && !slotMeta.kinds.includes(heroKind)) {
          throw invalid(`hero ${hero.id} (${heroKind}) not accepted by slot ${slot}`);
        }
        value = heroSlotValue(hero) as AssetSlotsFile['slots'][string];
        kind = 'wizard';
        choice = heroName(hero, project.locale);
      } else if (req.assetId !== undefined) {
        const entry = await this.assets.get(req.assetId);
        if (!entry) throw notFound(`asset ${req.assetId}`);
        const slotMeta = meta?.assetSlots.find((s) => s.key === slot);
        if (slotMeta && slotMeta.kinds.length && !slotMeta.kinds.includes(entry.kind)) {
          throw invalid(`asset kind ${entry.kind} not accepted by slot ${slot}`);
        }
        value = {
          url: assetUrl(entry),
          assetId: entry.id,
          credit: { source: entry.source, ...(entry.author ? { author: entry.author } : {}) },
        };
        kind = 'wizard';
        choice = humanizeAssetName(entry.id, project.locale);
      } else {
        const uploadPath = (req.uploadPath ?? '').replace(/^\.\//, '');
        const abs = join(this.gameDir(id), uploadPath);
        if (
          !uploadPath.startsWith('uploads/') ||
          !isInside(join(this.gameDir(id), 'uploads'), abs) ||
          !existsSync(abs)
        ) {
          throw invalid('uploadPath must be an existing file under uploads/');
        }
        value = { url: uploadPath };
        kind = 'upload';
        choice = uploadPath.slice('uploads/'.length);
      }

      let nextProject: Project;
      if (this.isGenerated(id)) {
        const slots = await this.readSlots(id);
        slots.slots[slot] = value;
        // GB-156: a hero picked after generation may be a picture the theme put in the scenery.
        if (slot === 'hero') await this.repickThemeSlotsTakenByHero(project, slots);
        await writeJson(join(this.gameDir(id), 'assets.json'), AssetSlotsFileSchema.parse(slots));
        nextProject = { ...project, updatedAt: this.stamp() };
      } else {
        nextProject = {
          ...project,
          wizard: { ...project.wizard, [`${PENDING_SLOT_PREFIX}${slot}`]: JSON.stringify(value) },
          updatedAt: this.stamp(),
        };
      }
      await this.writeProject(nextProject);
      const slotMeta = meta?.assetSlots.find((s) => s.key === slot);
      const slotLabelKey = slotMeta?.labelKey ?? `server:slot.${slot}`;
      const slotLabel = hasKey(project.locale, slotLabelKey)
        ? t(project.locale, slotLabelKey)
        : slot;
      return this.repo(id).commit(
        {
          kind,
          title:
            kind === 'upload'
              ? this.title(project.locale, 'projects:step.upload')
              : this.title(project.locale, 'projects:step.wizard', {
                  choice: `${slotLabel} : ${choice}`,
                }),
        },
        { allowEmpty: true },
      );
    });
  }

  /** Where the pictures of the game come from (see CreditsResponse). */
  async credits(id: string, locale?: Locale): Promise<Credit[]> {
    const project = await this.get(id);
    const lng = locale ?? project.locale;
    const slots = this.isGenerated(id)
      ? (await this.readSlots(id)).slots
      : Object.fromEntries(
          Object.entries(project.wizard)
            .filter(([k]) => k.startsWith(PENDING_SLOT_PREFIX))
            .flatMap(([k, raw]) => {
              try {
                return [[k.slice(PENDING_SLOT_PREFIX.length), JSON.parse(raw ?? '')]];
              } catch {
                return [];
              }
            }),
        );
    const out: Credit[] = [];
    for (const [slot, value] of Object.entries(slots) as [
      string,
      AssetSlotsFile['slots'][string],
    ][]) {
      if (!value?.credit) continue;
      out.push({
        slot,
        name: value.name?.[lng] ?? (value.assetId ? humanizeAssetName(value.assetId, lng) : slot),
        source: value.credit.source,
        ...(value.credit.author ? { author: value.credit.author } : {}),
      });
    }
    return out;
  }

  /** Store an uploaded image in game/uploads/ (type sniffed from the bytes, name sanitised). */
  async saveUpload(id: string, originalName: string, data: Buffer): Promise<UploadResult> {
    if (data.length > UPLOAD_MAX_BYTES) {
      throw new HttpError('upload_rejected', 'file too large', {
        status: 413,
        messageKey: 'errors:upload_rejected',
      });
    }
    const info = sniffImage(data);
    if (!info) {
      throw new HttpError('upload_rejected', 'unsupported file type', { status: 415 });
    }
    return this.withLock(id, async () => {
      const project = await this.get(id);
      const dir = join(this.gameDir(id), 'uploads');
      await mkdir(dir, { recursive: true });
      const existing = await readdir(dir, { withFileTypes: true });
      let total = 0;
      for (const f of existing) if (f.isFile()) total += (await stat(join(dir, f.name))).size;
      if (existing.length >= UPLOAD_MAX_FILES || total + data.length > UPLOAD_MAX_TOTAL_BYTES) {
        throw new HttpError('upload_rejected', 'too many uploads in this project', {
          status: 413,
          messageKey: 'errors:upload_rejected',
        });
      }
      const base = sanitizeFileBase(originalName);
      let name = `${base}.${info.ext}`;
      for (let i = 2; existsSync(join(dir, name)); i++) name = `${base}-${i}.${info.ext}`;
      await writeFile(join(dir, name), data, { flag: 'wx' });
      await this.touch(project);
      const step = await this.repo(id).commit({
        kind: 'upload',
        title: this.title(project.locale, 'projects:step.upload'),
      });
      return { path: `uploads/${name}`, ...cleanSize(info), step };
    });
  }

  // -------------------------------------------------------------------------------------------
  // Hooks used by the AI turn (call inside withLock)
  // -------------------------------------------------------------------------------------------

  /** Commit leftovers (e.g. slider values saved with commit:false) before an AI turn. */
  async commitPending(id: string, locale: Locale): Promise<Step | null> {
    const repo = this.repo(id);
    if (!(await repo.hasChanges())) return null;
    return repo.commit({ kind: 'slider', title: this.title(locale, 'server:step.pending') });
  }

  async hasChanges(id: string): Promise<boolean> {
    return this.repo(id).hasChanges();
  }

  /** Throw away uncommitted changes (failed or cancelled AI turn). */
  async discardChanges(id: string): Promise<void> {
    await this.repo(id).discardChanges();
  }

  /**
   * Store data the AI wrote about a custom idea (questions, custom rules) in project.wizard, without
   * a step: it is not a choice of the child. The next step records it.
   */
  async setIdeaData(
    id: string,
    key:
      (typeof IDEA_KEYS)['questions'] | (typeof IDEA_KEYS)['rules'] | (typeof IDEA_KEYS)['theme'],
    value: unknown,
    expectText: string | undefined,
  ): Promise<Project> {
    return this.withLock(id, async () => {
      const project = await this.get(id);
      // The idea changed while the AI was thinking: drop this stale result.
      if (project.wizard[`genre${CUSTOM_TEXT_SUFFIX}`] !== expectText) {
        throw conflict('the idea changed meanwhile');
      }
      const next = ProjectSchema.parse({
        ...project,
        wizard: { ...project.wizard, [key]: JSON.stringify(value) },
        updatedAt: this.stamp(),
      });
      await this.writeProject(next);
      return next;
    });
  }

  /** A custom game was built by the AI: remember it and the technology it chose (call inside withLock). */
  async markBuilt(id: string, build: Omit<ProjectBuild, 'status'>): Promise<Project> {
    const project = await this.get(id);
    const next = ProjectSchema.parse({
      ...project,
      build: { ...build, status: 'built' },
      updatedAt: this.stamp(),
    });
    await this.writeProject(next);
    return next;
  }

  /** Commit the AI's work with a child-readable title (written by the AI, used verbatim). */
  async commitAiStep(
    id: string,
    text: string,
    locale: Locale,
    fallbackKey = 'server:step.ai',
    full?: string,
  ): Promise<Step | null> {
    const repo = this.repo(id);
    if (!(await repo.hasChanges())) return null;
    const project = await this.get(id);
    await this.touch(project);
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 200);
    const fullClean = full?.replace(/\s+/g, ' ').trim() ?? '';
    const title: StepTitle = clean
      ? { text: clean, ...(fullClean.length > clean.length && { full: fullClean.slice(0, 1000) }) }
      : this.title(locale, fallbackKey);
    return repo.commit({ kind: 'ai', title });
  }

  // -------------------------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------------------------

  /** Title of a wizard step, never empty (custom idea, custom rules, no choice at all). */
  private wizardTitle(project: Project, stepId: WizardStepId, value: string): StepTitle {
    const locale = project.locale;
    if (stepId === 'genre' && value === 'custom' && project.wizard[`genre${CUSTOM_TEXT_SUFFIX}`]) {
      const idea = project.wizard[`genre${CUSTOM_TEXT_SUFFIX}`] ?? '';
      return this.title(locale, 'projects:step.customIdea', {
        idea: idea.length > 80 ? `${idea.slice(0, 79)}…` : idea,
      });
    }
    if (stepId === 'idea') return this.title(locale, 'projects:step.ideaAnswered');
    const custom = stepId === 'rules' && project.wizard.genre === 'custom';
    const customRules = custom ? readCustomRules(project.wizard) : [];
    const labels = answerIds(value)
      .map((c) =>
        custom
          ? customRules.find((r) => r.id === c)?.label
          : t(locale, `wizard:${stepId}.choices.${c}.label`, {}, c),
      )
      .filter((l): l is string => Boolean(l?.trim()));
    return labels.length
      ? this.title(locale, 'projects:step.wizard', { choice: labels.join(', ') })
      : this.title(locale, 'projects:step.wizardNone');
  }

  /**
   * What a wizard writes into game/assets.json for its non-hero slots (`wanted`): the pictures of
   * the theme (with the ground tile of a top-down game, the sky of a 3D one), nothing for the invented theme, and the
   * tagged library pictures when there is no theme (GB-025). Pure with respect to the project.
   */
  private async slotPicks(
    wizard: Readonly<Record<string, string>>,
    wanted: readonly string[],
    taken: readonly string[] = [],
  ): Promise<AssetSlotsFile['slots']> {
    // GB-108: mark what the wizard fills, so a later theme change knows it was not a choice.
    const picks = await this.rawSlotPicks(wizard, wanted, taken);
    return Object.fromEntries(Object.entries(picks).map(([k, v]) => [k, { ...v, from: 'theme' }]));
  }

  private async rawSlotPicks(
    wizard: Readonly<Record<string, string>>,
    wanted: readonly string[],
    taken: readonly string[],
  ): Promise<AssetSlotsFile['slots']> {
    if (wanted.length === 0) return {};
    const themeId = wizard.theme;
    if (!themeId) return pickTagSlots(await this.assets.entries(), wanted);
    const picks: AssetSlotsFile['slots'] = {};
    // 3D games get the sky picture of the theme (GB-062); it needs the files only, not the index.
    if (wanted.includes('sky')) {
      const sky = pickSkySlot(themeId, this.assets.assetsDir);
      if (sky) picks.sky = sky;
    }
    if (themeId === INVENTED_THEME_ID || !this.packs || !this.animations) return picks;
    const index = await this.packs.index();
    const theme =
      index.themes.find((t) => t.id === themeId && t.style === wizard.style) ??
      modelOnlyTheme(themeId, wizard.style ?? null, wanted);
    if (!theme) return picks;
    const source = {
      style: wizard.style ?? null,
      theme,
      packs: new Map(index.packs.map((p) => [p.id, p])),
      entries: await this.assets.entries(),
      animations: await this.animations.animations(),
      views: viewsFor(wizard.genre, '2d', viewOf(wizard)),
      extraRoleItems: await this.composites.extraRoleItems(),
      taken,
    };
    // 3D games get the scenery of the theme from its glTF models (GB-117).
    if (theme.dimension === '3d') {
      Object.assign(picks, pickThemeModelSlots({ ...source, animations: [] }, wanted));
      return picks;
    }
    Object.assign(picks, pickThemeSlots(source, wanted));
    // Top-down games walk on the ground tile of the theme (GB-057), when the template has one.
    if (wanted.includes('ground')) {
      const ground = pickGroundSlot({ ...source, animations: [] });
      if (ground) picks.ground = ground;
    }
    return picks;
  }

  /**
   * GB-156: the hero of a generated game changed, so a slot the theme filled (`from: 'theme'`)
   * with one of the hero's pictures is drawn again, without any picture the other slots already
   * use. What the child chose is never touched. Mutates `file`.
   */
  private async repickThemeSlotsTakenByHero(project: Project, file: AssetSlotsFile): Promise<void> {
    const hero = new Set(takenPaths(file));
    if (hero.size === 0) return;
    const clash = Object.entries(file.slots)
      .filter(
        ([key, v]) =>
          key !== 'hero' &&
          v.from === 'theme' &&
          v.url.startsWith('/assets/') &&
          hero.has(assetPathFromUrl(v.url)),
      )
      .map(([key]) => key);
    if (clash.length === 0) return;
    const others = Object.entries(file.slots)
      .filter(([key, v]) => !clash.includes(key) && key !== 'hero' && v.url.startsWith('/assets/'))
      .map(([, v]) => assetPathFromUrl(v.url));
    const now = await this.slotPicks(project.wizard, clash, [...hero, ...others]);
    for (const key of clash) {
      const pick = now[key];
      if (pick) file.slots[key] = pick;
      else delete file.slots[key];
    }
  }

  /** Write the theme and the slots it fills (keeping what the child chose) into game/assets.json. */
  private async fillThemeSlots(
    id: string,
    gameDir: string,
    project: Project,
    slotKeys: readonly string[],
  ): Promise<void> {
    const themeId = project.wizard.theme;
    if (!themeId) return;
    const file = await this.readSlots(id);
    file.theme = themeId;
    Object.assign(
      file.slots,
      await this.slotPicks(
        project.wizard,
        slotKeys.filter((k) => !file.slots[k]),
        takenPaths(file),
      ),
    );
    await writeJson(join(gameDir, 'assets.json'), AssetSlotsFileSchema.parse(file));
  }

  /** Fill the tagged art slots (enemy, coin, gem) a game without theme leaves empty (GB-025). */
  private async fillTaggedSlots(
    id: string,
    gameDir: string,
    slotKeys: readonly string[],
  ): Promise<void> {
    const file = await this.readSlots(id);
    const picked = await this.slotPicks(
      {},
      slotKeys.filter((k) => !file.slots[k]),
    );
    if (Object.keys(picked).length === 0) return;
    Object.assign(file.slots, picked);
    await writeJson(join(gameDir, 'assets.json'), AssetSlotsFileSchema.parse(file));
  }

  /**
   * GB-070: the theme of a generated catalogue game changed, so its colours, ground, enemies and
   * items follow. What the old theme would have written (`before`) is recomputed and compared with
   * the game: only values and slots still equal to it are replaced, so what the child (or the
   * companion) changed is kept. "Autre idée" games never come here: the AI wrote their files.
   */
  private async reapplyTheme(
    id: string,
    meta: TemplateMeta,
    before: Readonly<Record<string, string>>,
    after: Readonly<Record<string, string>>,
  ): Promise<void> {
    // Colours: a parameter still at the old palette (or at the template's own colour when there
    // was no palette) takes the new palette (or goes back to the template's colour).
    const config = await this.readConfig(id);
    const oldColours = computeThemeValues(meta, before.theme);
    const newColours = computeThemeValues(meta, after.theme);
    const ruled = computeWizardValues(meta, after as WizardAnswers);
    const colours: GameConfigValues = {};
    for (const key of new Set([...Object.keys(oldColours), ...Object.keys(newColours)])) {
      const param = config.params.find((p) => p.key === key);
      if (!param || key in ruled) continue; // a template rule decides this one
      const expected = oldColours[key] ?? param.default;
      if (String(param.value).toLowerCase() !== String(expected).toLowerCase()) continue;
      colours[key] = newColours[key] ?? param.default;
    }
    if (Object.keys(colours).length) {
      await this.writeConfig(id, applyLenient(config, colours));
    }

    // Slots: enemy, items, scenery, ground and sky.
    const slotKeys = meta.assetSlots.map((s) => s.key);
    const file = await this.readSlots(id);
    const taken = takenPaths(file);
    const was = await this.slotPicks(before, slotKeys, taken);
    const replaceable = slotKeys.filter((k) => {
      const current = file.slots[k];
      // GB-108: a slot marked by the wizard is the theme's; older games fall back to comparing
      // with what the old theme would write today.
      if (!current || current.from === 'theme') return true;
      if (was[k] !== undefined && sameSlot(current, was[k])) return true;
      // The best sky of a theme depends on the packs installed when the game was made (GB-062):
      // any sky of the old theme was put there by the wizard.
      return k === 'sky' && skyChoices(before.theme).some((c) => skyUrl(c) === current.url);
    });
    const now = await this.slotPicks(after, replaceable, taken);
    const next: AssetSlotsFile = { ...file, slots: { ...file.slots } };
    for (const key of replaceable) {
      const pick = now[key];
      if (pick) next.slots[key] = pick;
      else delete next.slots[key];
    }
    if (after.theme) next.theme = after.theme;
    else delete next.theme;
    if (JSON.stringify(next) !== JSON.stringify(file)) {
      await writeJson(join(this.gameDir(id), 'assets.json'), AssetSlotsFileSchema.parse(next));
    }
  }

  private answersOf(project: Project): WizardAnswers {
    return project.wizard as WizardAnswers;
  }

  private derive(answers: WizardAnswers, project: Project): Partial<Project> {
    const generated = this.isGenerated(project.id);
    const dimension =
      (withDerivedDimension({ ...answers }).dimension as Dimension | undefined) ?? null;
    return {
      dimension,
      genre: answers.genre ?? null,
      style: answers.style ?? null,
      theme: answers.theme ?? null,
      // The template is frozen once the game exists.
      templateId: generated ? project.templateId : resolveTemplateId(answers),
    };
  }

  private title(locale: Locale, key: string, params?: Record<string, string | number>): StepTitle {
    const text = t(locale, key, params ?? {}).slice(0, 200) || key;
    // Only keys the web app knows are exposed (server:* titles stay text-only).
    return key.startsWith('server:') ? { text } : { text, key, ...(params && { params }) };
  }

  private stamp(): string {
    return this.now().toISOString();
  }

  private async touch(project: Project): Promise<void> {
    await this.writeProject({ ...project, updatedAt: this.stamp() });
  }

  private async readProject(id: string): Promise<Project> {
    return ProjectSchema.parse(await readJson(join(this.projectsDir, id, 'project.json')));
  }

  private async writeProject(project: Project): Promise<void> {
    await writeJson(join(this.projectsDir, project.id, 'project.json'), project);
  }

  private async readConfig(id: string): Promise<GameConfig> {
    try {
      return GameConfigSchema.parse(await readJson(join(this.gameDir(id), 'game.config.json')));
    } catch (err) {
      throw new HttpError('internal', `game.config.json unreadable: ${(err as Error).message}`);
    }
  }

  private async writeConfig(id: string, config: GameConfig): Promise<void> {
    await writeJson(join(this.gameDir(id), 'game.config.json'), config);
  }

  private async readSlots(id: string): Promise<AssetSlotsFile> {
    try {
      return AssetSlotsFileSchema.parse(await readJson(join(this.gameDir(id), 'assets.json')));
    } catch {
      return { schemaVersion: 1, slots: {} };
    }
  }
}

/** Same picture or animation (what a theme picks is identified by its first picture). */
function sameSlot(a: AssetSlotsFile['slots'][string], b: AssetSlotsFile['slots'][string]): boolean {
  return a.url === b.url && a.animation?.id === b.animation?.id;
}

/** Library paths of the pictures the hero of a game uses (GB-139): no other slot takes them. */
function takenPaths(file: AssetSlotsFile): string[] {
  const hero = file.slots.hero;
  if (!hero) return [];
  const urls = [hero.url, ...Object.values(hero.frames ?? {}).flat()];
  return urls.filter((u) => u.startsWith('/assets/')).map(assetPathFromUrl);
}

/** Hero id of a pending slot value (`slot.hero` in the wizard record), if it has one. */
function parseHeroId(raw: string): string | undefined {
  try {
    const id = (JSON.parse(raw) as { heroId?: unknown }).heroId;
    return typeof id === 'string' ? id : undefined;
  } catch {
    return undefined;
  }
}

function normaliseMulti(value: string): string {
  return [...new Set(answerIds(value))].join(',');
}

/**
 * Apply wizard-derived values one by one, skipping keys the config does not have or values of the
 * wrong type (a wizard rule must never break generation).
 */
function applyLenient(config: GameConfig, values: GameConfigValues): GameConfig {
  let next = config;
  for (const [key, value] of Object.entries(values)) {
    try {
      next = applyValues(next, { [key]: value });
    } catch {
      // unknown key or invalid value: ignored
    }
  }
  return next;
}
