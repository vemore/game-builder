import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import fastifyMultipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { createQuotaGuard, type QuotaGuard } from '@game-builder/quota';
import { UPLOAD_MAX_BYTES } from '@game-builder/shared';
import { AssetIndex } from './assets/asset-index';
import { HeroIndex } from './assets/hero-index';
import { AnimationIndex } from './assets/animation-index';
import { PackIndexStore } from './assets/pack-index';
import { ThemeCatalog } from './assets/theme-catalog';
import { PackVisionJob } from './assets/pack-vision';
import { PackComposeJob } from './assets/pack-compose';
import { CompositeIndex } from './assets/composite-index';
import { OnlineAssets, type OnlineHttp } from './assets/online-source';
import { createPoseLabeller } from './assets/sheet-poses';
import { ClaudeAgentRunner } from './agent/claude-agent-runner';
import { SessionStore } from './agent/session-store';
import type { AgentRunner } from './agent/types';
import { ChatService } from './chat/chat-service';
import { ConversationStore } from './chat/conversation-store';
import { ThumbnailStore } from './store/thumbnail-store';
import { IdeaService } from './idea/idea-service';
import type { ServerConfig } from './config';
import { HttpError } from './errors';
import { QuotaMonitor } from './quota/quota-monitor';
import { registerApiRoutes } from './routes/api';
import { registerStaticRoutes } from './routes/static';
import { registerRequestLog } from './request-log';
import { registerSecurity } from './security';
import { ProjectStore } from './store/project-store';
import { TemplateRegistry } from './templates/template-registry';

export const SERVER_VERSION = '0.1.0';

export interface BuildAppOptions {
  config: ServerConfig;
  /** Injected in tests; defaults to createQuotaGuard (config/quota.json + data/state). */
  guard?: QuotaGuard;
  /** Injected in tests; defaults to the Claude Agent SDK runner. */
  runner?: AgentRunner;
  /** Injected in tests; defaults to the real network (OpenGameArt only). */
  onlineHttp?: OnlineHttp;
  /** Start the background quota monitor (off in tests). */
  monitorQuota?: boolean;
  /** Start the vision classification of asset packs in the background (off in tests). */
  packVision?: boolean;
  /** Start the composed-elements pass of asset packs in the background (off in tests). */
  packCompose?: boolean;
  logger?: FastifyServerOptions['logger'];
}

export interface AppContext {
  app: FastifyInstance;
  store: ProjectStore;
  chat: ChatService;
  guard: QuotaGuard;
  sessions: SessionStore;
  conversations: ConversationStore;
  packs: PackIndexStore;
  animations: AnimationIndex;
  visionJob: PackVisionJob;
  composeJob: PackComposeJob;
  composites: CompositeIndex;
}

export async function buildApp(options: BuildAppOptions): Promise<AppContext> {
  const { config } = options;
  for (const dir of [config.projectsDir, config.assetsDir, config.stateDir]) {
    mkdirSync(dir, { recursive: true });
  }

  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 1024 * 1024,
    // The SSE quota stream stays open: do not wait for it on shutdown.
    forceCloseConnections: true,
  });

  const log = app.log;
  const templates = new TemplateRegistry(config.templatesDir, log);
  const assets = new AssetIndex(config.assetsDir, log);
  const heroes = new HeroIndex(config.assetsDir, log);
  const packs = new PackIndexStore(config.assetsDir, log);
  const animations = new AnimationIndex(config.assetsDir, log);
  const composites = new CompositeIndex(config.assetsDir, log);
  const themeCatalog = new ThemeCatalog({ packs, assets, animations, heroes, composites });
  const store = new ProjectStore({
    projectsDir: config.projectsDir,
    templates,
    assets,
    heroes,
    themes: themeCatalog,
    packs,
    animations,
    composites,
  });
  const sessions = new SessionStore(config.stateDir);
  const conversations = new ConversationStore(config.stateDir);
  const thumbnails = new ThumbnailStore(config.stateDir);
  const guard =
    options.guard ??
    createQuotaGuard({
      rootDir: config.rootDir,
      dataDir: config.dataDir,
      logger: { warn: (m) => log.warn(`[quota] ${m}`) },
    });
  const runner =
    options.runner ??
    new ClaudeAgentRunner({
      assets,
      animations,
      packs,
      heroes,
      themes: {
        list: (q) => themeCatalog.list(q),
        availability: (style, id, views) => themeCatalog.availability(style, id, views),
        apply: (id, themeId, customText) =>
          store.applyThemeInTurn(id, { themeId, ...(customText && { customText }) }),
      },
      templates,
      stateDir: config.stateDir,
      model: config.agentModel,
      maxTurns: config.agentMaxTurns,
      logger: log,
    });
  const chat = new ChatService({
    store,
    runner,
    guard,
    sessions,
    conversations,
    packs,
    orphanQuotaWaitMs: config.orphanTurnMaxWaitMinutes * 60_000,
    logger: log,
  });
  const ideas = new IdeaService({ store, runner, guard, themes: themeCatalog, logger: log });
  // Heroes downloaded online: the AI names the jump and hurt rows of a sprite sheet (GB-013).
  const online = new OnlineAssets({
    assetsDir: config.assetsDir,
    stateDir: config.stateDir,
    heroes,
    dailyLimit: config.onlineDailyLimit,
    rootDir: config.rootDir,
    http: options.onlineHttp,
    poseLabeller: createPoseLabeller({
      runner,
      guard,
      busy: () => chat.blocksBackgroundJobs() || ideas.busy(),
      logger: log,
    }),
  });

  const visionJob = new PackVisionJob({
    assetsDir: config.assetsDir,
    stateDir: config.stateDir,
    packs,
    assets,
    runner,
    guard,
    enabled: config.packVision.enabled,
    model: config.packVision.model,
    intervalMs: config.packVision.intervalSeconds * 1000,
    dailyMax: config.packVision.dailyMax,
    busy: () => chat.blocksBackgroundJobs() || ideas.busy(),
    logger: log,
  });

  // Composed elements (GB-100): after the vision pass, with the same politeness. New descriptions
  // are assembled by the indexer, started here unless a download or an indexing is running.
  let indexing: Promise<boolean> | null = null;
  const reindex = async (): Promise<boolean> => {
    if (indexing) return false;
    const status = await packs.status();
    if (status && (status.state === 'downloading' || status.state === 'indexing')) return false;
    indexing = new Promise<boolean>((resolve) => {
      const child = spawn(
        process.execPath,
        [join(config.rootDir, 'assets-tools', 'src', 'index.mjs')],
        {
          env: { ...process.env, DATA_DIR: config.dataDir },
          stdio: 'ignore',
        },
      );
      child.once('error', (err) => {
        log.warn({ err }, 'pack compose: cannot start the indexer');
        resolve(false);
      });
      child.once('exit', (code) => {
        if (code !== 0) log.warn({ code }, 'pack compose: the indexer failed');
        resolve(code === 0);
      });
    }).finally(() => {
      indexing = null;
    });
    return indexing;
  };
  const composeJob = new PackComposeJob({
    assetsDir: config.assetsDir,
    stateDir: config.stateDir,
    packs,
    runner,
    guard,
    enabled: config.packCompose.enabled,
    model: config.packVision.model,
    intervalMs: config.packVision.intervalSeconds * 1000,
    dailyMax: config.packCompose.dailyMax,
    busy: () => chat.blocksBackgroundJobs() || ideas.busy(),
    curatedDir: join(config.rootDir, 'assets-tools', 'composites'),
    reindex,
    logger: log,
  });

  registerSecurity(app, config.allowedHosts);
  if (config.testHook) registerRequestLog(app);

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      if (err.status >= 500) req.log.error({ err }, 'request failed');
      return reply.code(err.status).send(err.toBody());
    }
    const e = err as { statusCode?: number; code?: string; message?: string };
    const status = typeof e.statusCode === 'number' ? e.statusCode : 500;
    if (status === 413 || e.code === 'FST_REQ_FILE_TOO_LARGE' || e.code === 'FST_FILES_LIMIT') {
      const body = new HttpError('upload_rejected', 'payload too large', { status: 413 });
      return reply.code(413).send(body.toBody());
    }
    if (e.code === 'FST_INVALID_MULTIPART_CONTENT_TYPE' || status === 415) {
      return reply
        .code(415)
        .send(
          new HttpError('upload_rejected', 'unsupported content type', { status: 415 }).toBody(),
        );
    }
    if (status >= 400 && status < 500) {
      const code = status === 404 ? 'not_found' : 'invalid_request';
      return reply.code(status).send(new HttpError(code, e.message).toBody());
    }
    req.log.error({ err }, 'unexpected error');
    return reply.code(500).send(new HttpError('internal', 'internal error').toBody());
  });

  await app.register(fastifyMultipart, {
    limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 5, parts: 6 },
  });
  // Only the reply.sendFile decorator is used; routes decide which root each URL maps to.
  await app.register(fastifyStatic, {
    root: existsSync(config.webDistDir) ? config.webDistDir : config.rootDir,
    serve: false,
  });

  await registerApiRoutes(app, {
    version: SERVER_VERSION,
    store,
    templates,
    assets,
    heroes,
    packs,
    themes: themeCatalog,
    animations,
    online,
    guard,
    chat,
    ideas,
    sessions,
    conversations,
    thumbnails,
  });
  await registerStaticRoutes(app, config);

  // Template files copied into old projects get their fixes (GB-073); never block the start.
  app.addHook('onReady', async () => {
    try {
      const fixed = await store.refreshGames();
      if (fixed.length) log.info({ projects: fixed.length }, 'game files refreshed');
    } catch (err) {
      log.warn({ err }, 'game files refresh failed');
    }
  });

  if (options.monitorQuota) {
    const monitor = new QuotaMonitor(
      guard,
      log,
      runner.probeUsage && runner.isAvailable?.() !== false
        ? (signal, onSdkMessage) => runner.probeUsage!({ signal, onSdkMessage })
        : undefined,
    );
    app.addHook('onReady', async () => monitor.start());
    app.addHook('onClose', async () => monitor.stop());
  }

  if (options.packVision) {
    app.addHook('onReady', async () => visionJob.start());
    app.addHook('onClose', async () => visionJob.stop());
  }

  if (options.packCompose) {
    app.addHook('onReady', async () => composeJob.start());
    app.addHook('onClose', async () => composeJob.stop());
  }

  return {
    app,
    store,
    chat,
    guard,
    sessions,
    conversations,
    packs,
    animations,
    visionJob,
    composeJob,
    composites,
  };
}
