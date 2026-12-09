import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { QuotaGuard } from '@game-builder/quota';
import {
  AnimationSearchQuerySchema,
  AssetSearchQuerySchema,
  LocaleSchema,
  HeroSearchQuerySchema,
  PackIndexQuerySchema,
  ThemeListQuerySchema,
  type ThemeListResponse,
  type IdeaThemeResponse,
  OnlineDownloadRequestSchema,
  OnlineSearchQuerySchema,
  type AnimationSearchResponse,
  type CreditsResponse,
  type HeroSearchResponse,
  type PackIndexResponse,
  type OnlineDownloadResponse,
  type OnlineSearchResponse,
  CodeEditRequestSchema,
  FileContentQuerySchema,
  SetConversationModeRequestSchema,
  StepDiffQuerySchema,
  AddNoticeRequestSchema,
  type AddNoticeResponse,
  ChatRequestSchema,
  ChatStreamQuerySchema,
  type ChatTurnResponse,
  IdeaRequestSchema,
  type IdeaQuestionsResponse,
  type IdeaRulesResponse,
  CreateProjectRequestSchema,
  PatchConfigRequestSchema,
  SaveThumbnailRequestSchema,
  SetSlotRequestSchema,
  UpdateProjectRequestSchema,
  UPLOAD_MAX_BYTES,
  WizardAnswerRequestSchema,
  type CodeEditResponse,
  type CodeViewResponse,
  type ConversationResponse,
  type FileContentResponse,
  type FilesResponse,
  type SetConversationModeResponse,
  type StepDiffResponse,
  type ConfigResponse,
  type GenerateResponse,
  type HealthResponse,
  type HistoryResponse,
  type PatchConfigResponse,
  type ProjectListResponse,
  type ProjectResponse,
  type QuotaStatus,
  RestoreRequestSchema,
  type RestoreResponse,
  type SaveThumbnailResponse,
  type SetSlotResponse,
  type TemplateListResponse,
  type UploadResponse,
  type WizardAnswerResponse,
} from '@game-builder/shared';
import type { AnimationIndex } from '../assets/animation-index';
import type { AssetIndex } from '../assets/asset-index';
import { heroFitFor } from '../assets/hero-fit';
import type { HeroIndex } from '../assets/hero-index';
import type { PackIndexStore } from '../assets/pack-index';
import type { ThemeCatalog } from '../assets/theme-catalog';
import type { OnlineAssets } from '../assets/online-source';
import type { SessionStore } from '../agent/session-store';
import type { ChatService } from '../chat/chat-service';
import type { ConversationStore } from '../chat/conversation-store';
import type { ThumbnailStore } from '../store/thumbnail-store';
import type { IdeaService } from '../idea/idea-service';
import { t } from '../i18n';
import { HttpError, invalid } from '../errors';
import type { ProjectStore } from '../store/project-store';
import type { TemplateRegistry } from '../templates/template-registry';
import { openSse, type SseStream } from './sse';

export interface ApiDeps {
  version: string;
  store: ProjectStore;
  templates: TemplateRegistry;
  assets: AssetIndex;
  heroes: HeroIndex;
  packs: PackIndexStore;
  themes: ThemeCatalog;
  animations: AnimationIndex;
  online: OnlineAssets;
  guard: QuotaGuard;
  chat: ChatService;
  ideas: IdeaService;
  sessions: SessionStore;
  conversations: ConversationStore;
  thumbnails: ThumbnailStore;
}

const CreditsQuerySchema = z.object({ locale: LocaleSchema.optional() });

function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw invalid(
      result.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
    );
  }
  return result.data;
}

type IdParams = { Params: { id: string } };

export async function registerApiRoutes(app: FastifyInstance, deps: ApiDeps): Promise<void> {
  const {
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
  } = deps;
  /** Long-lived quota streams, closed when the server shuts down. */
  const openStreams = new Set<() => void>();
  app.addHook('preClose', async () => {
    // Turns first: their clients get `error server_restarted` before the sockets close (GB-116).
    chat.cancelAll();
    await chat.drain(5_000);
    for (const stop of [...openStreams]) stop();
  });

  /**
   * Send a turn to a client: the replay, then the live events, until the turn ends or the client
   * leaves. The turn itself never depends on the client (GB-116).
   */
  const pipeTurn = (
    sse: SseStream,
    feed: NonNullable<ReturnType<ChatService['findFeed']>>,
    log: FastifyBaseLogger,
    projectId: string,
  ): Promise<void> =>
    new Promise<void>((resolve) => {
      let stopped = false;
      let unsubscribe: (left?: boolean) => void = () => {};
      // `left`: the client went away (counted in the turn log). Otherwise the turn is over and
      // the feed drops its listeners itself, so `watchersAtEnd` still counts this client.
      const stop = (left = false) => {
        if (stopped) return;
        stopped = true;
        if (left) unsubscribe(true);
        openStreams.delete(stop);
        sse.close();
        resolve();
      };
      const sub = feed.subscribe((event) => {
        sse.send(event.type, event);
        if (event.type === 'done' || event.type === 'error') stop();
      }, stop);
      unsubscribe = sub.unsubscribe;
      for (const event of sub.replay) sse.send(event.type, event);
      const last = sub.replay[sub.replay.length - 1];
      if (sub.ended || last?.type === 'done' || last?.type === 'error') {
        unsubscribe(false);
        return stop();
      }
      const clientLeft = () => {
        log.info(
          { event: 'chat_client_left', projectId, turnId: feed.turnId },
          'chat stream closed by the client, the turn goes on',
        );
        stop(true);
      };
      // The client may already be gone (disconnected during the replay): `close` has fired.
      if (sse.closed) return clientLeft();
      openStreams.add(stop);
      sse.onClientClose(clientLeft);
    });

  /** Validate the id, check the project exists and refuse while the AI edits it. */
  const mutable = async (id: string) => {
    store.checkId(id);
    chat.assertNotRunning(id);
  };

  app.get('/api/health', async (): Promise<HealthResponse> => ({
    ok: true,
    version: deps.version,
    agentReady: chat.isAgentAvailable(),
  }));

  // ----- Projects -----
  app.get('/api/projects', async (): Promise<ProjectListResponse> => ({
    projects: await store.list(),
  }));

  app.post('/api/projects', async (req, reply): Promise<ProjectResponse> => {
    const body = parse(CreateProjectRequestSchema, req.body);
    const { project } = await store.create(body);
    reply.code(201);
    return { project };
  });

  app.get<IdParams>('/api/projects/:id', async (req): Promise<ProjectResponse> => ({
    project: await store.get(req.params.id),
  }));

  app.patch<IdParams>('/api/projects/:id', async (req): Promise<ProjectResponse> => {
    await mutable(req.params.id);
    const body = parse(UpdateProjectRequestSchema, req.body ?? {});
    return { project: await store.update(req.params.id, body) };
  });

  app.delete<IdParams>('/api/projects/:id', async (req, reply) => {
    store.checkId(req.params.id);
    // Let a running turn end (it writes the conversation and the project files) before deleting.
    chat.cancel(req.params.id, 'deleted');
    await chat.settle(req.params.id, 10_000);
    await store.delete(req.params.id);
    await sessions.reset(req.params.id);
    await conversations.delete(req.params.id);
    await thumbnails.delete(req.params.id);
    chat.forget(req.params.id);
    return reply.code(204).send();
  });

  // ----- Wizard and generation -----
  app.post<IdParams>('/api/projects/:id/wizard', async (req): Promise<WizardAnswerResponse> => {
    await mutable(req.params.id);
    const body = parse(WizardAnswerRequestSchema, req.body);
    return store.answerWizard(req.params.id, body);
  });

  // "Autre idée" (GB-003): questions about the idea, then custom rules (one short AI call each).
  app.post<IdParams>(
    '/api/projects/:id/idea/questions',
    async (req): Promise<IdeaQuestionsResponse> => {
      await mutable(req.params.id);
      const body = parse(IdeaRequestSchema, req.body);
      return ideas.questions(req.params.id, body.locale, body.refresh);
    },
  );

  app.post<IdParams>('/api/projects/:id/idea/rules', async (req): Promise<IdeaRulesResponse> => {
    await mutable(req.params.id);
    const body = parse(IdeaRequestSchema, req.body);
    return ideas.rules(req.params.id, body.locale, body.refresh);
  });

  app.post<IdParams>('/api/projects/:id/idea/theme', async (req): Promise<IdeaThemeResponse> => {
    await mutable(req.params.id);
    const body = parse(IdeaRequestSchema, req.body);
    const { project, suggestion } = await ideas.theme(req.params.id, body.locale, body.refresh);
    return {
      project,
      themeId: suggestion.themeId,
      ...(suggestion.customText ? { customText: suggestion.customText } : {}),
      reason: suggestion.reason,
    };
  });

  app.post<IdParams>('/api/projects/:id/generate', async (req): Promise<GenerateResponse> => {
    await mutable(req.params.id);
    return store.generate(req.params.id);
  });

  // ----- History -----
  app.get<IdParams>('/api/projects/:id/history', async (req): Promise<HistoryResponse> => ({
    steps: await store.history(req.params.id),
  }));

  app.post<{ Params: { id: string; stepId: string } }>(
    '/api/projects/:id/history/:stepId/restore',
    async (req): Promise<RestoreResponse> => {
      await mutable(req.params.id);
      const { undoStepId } = parse(RestoreRequestSchema, req.body ?? {});
      const undone = undoStepId
        ? (await store.history(req.params.id)).find((s) => s.id.startsWith(undoStepId))
        : undefined;
      const { project, step, config } = await store.restore(req.params.id, req.params.stepId);
      await sessions.reset(req.params.id);
      let undoNotice: string | undefined;
      if (undone) {
        // The conversation stays; the companion learns that the step was taken back (GB-009).
        undoNotice = t(project.locale, 'server:conversation.undone', {
          title: undone.title.full ?? undone.title.text,
        });
        const advanced = (await conversations.get(project.id)).advanced;
        await conversations.append(project.id, {
          role: 'assistant',
          text: undoNotice,
          mode: advanced ? 'advanced' : 'guided',
          notice: true,
        });
      }
      // Restoring a step from before the generation leaves no game: empty parameter list.
      return {
        project,
        step,
        config: config ?? { schemaVersion: 1, params: [] },
        ...(undoNotice && { undoNotice }),
      };
    },
  );

  // ----- Config (sliders): no AI, no quota -----
  app.get<IdParams>('/api/projects/:id/config', async (req): Promise<ConfigResponse> => ({
    config: await store.getConfig(req.params.id),
  }));

  app.patch<IdParams>('/api/projects/:id/config', async (req): Promise<PatchConfigResponse> => {
    await mutable(req.params.id);
    const body = parse(PatchConfigRequestSchema, req.body);
    return store.patchConfig(req.params.id, body.values, body.commit);
  });

  // ----- Code, explained: no AI, no quota -----
  app.get<IdParams>('/api/projects/:id/code', async (req): Promise<CodeViewResponse> =>
    store.codeView(req.params.id),
  );

  app.post<IdParams>('/api/projects/:id/code/edit', async (req): Promise<CodeEditResponse> => {
    await mutable(req.params.id);
    return store.editCode(req.params.id, parse(CodeEditRequestSchema, req.body));
  });

  // ----- Files and differences between steps (advanced mode): no AI, no quota -----
  app.get<IdParams>('/api/projects/:id/diff', async (req): Promise<StepDiffResponse> => {
    const query = parse(StepDiffQuerySchema, req.query);
    return store.stepDiff(req.params.id, query.to, query.from);
  });

  app.get<IdParams>('/api/projects/:id/files', async (req): Promise<FilesResponse> =>
    store.listFiles(req.params.id),
  );

  app.get<IdParams>('/api/projects/:id/files/content', async (req): Promise<FileContentResponse> =>
    store.readFile(req.params.id, parse(FileContentQuerySchema, req.query).path),
  );

  // ----- Conversation: recorded per project, shown again on reopening -----
  app.get<IdParams>(
    '/api/projects/:id/conversation',
    async (req): Promise<ConversationResponse> => {
      await store.get(req.params.id);
      return conversations.get(req.params.id);
    },
  );

  // A companion notice written by the web (auto-fix started, step restored), kept with the
  // conversation so that it survives a reload (GB-125).
  app.post<IdParams>(
    '/api/projects/:id/conversation/notice',
    async (req): Promise<AddNoticeResponse> => {
      await store.get(req.params.id);
      const { text } = parse(AddNoticeRequestSchema, req.body);
      const advanced = (await conversations.get(req.params.id)).advanced;
      const message = await conversations.append(req.params.id, {
        role: 'assistant',
        text,
        mode: advanced ? 'advanced' : 'guided',
        notice: true,
      });
      return { message };
    },
  );

  app.put<IdParams>(
    '/api/projects/:id/conversation/mode',
    async (req): Promise<SetConversationModeResponse> => {
      await store.get(req.params.id);
      const { advanced } = parse(SetConversationModeRequestSchema, req.body);
      await conversations.setAdvanced(req.params.id, advanced);
      return { advanced };
    },
  );

  // ----- Asset slots and uploads -----
  app.put<{ Params: { id: string; slot: string } }>(
    '/api/projects/:id/slots/:slot',
    async (req): Promise<SetSlotResponse> => {
      await mutable(req.params.id);
      const body = parse(SetSlotRequestSchema, req.body);
      return { step: await store.setSlot(req.params.id, req.params.slot, body) };
    },
  );

  app.get<IdParams>('/api/projects/:id/credits', async (req): Promise<CreditsResponse> => {
    store.checkId(req.params.id);
    const { locale } = parse(CreditsQuerySchema, req.query);
    return { credits: await store.credits(req.params.id, locale) };
  });

  app.post<IdParams>('/api/projects/:id/uploads', async (req): Promise<UploadResponse> => {
    await mutable(req.params.id);
    await store.get(req.params.id);
    if (!req.isMultipart())
      throw new HttpError('upload_rejected', 'multipart/form-data expected', { status: 415 });
    const file = await req.file({ limits: { fileSize: UPLOAD_MAX_BYTES, files: 1 } });
    if (!file || file.fieldname !== 'file')
      throw new HttpError('upload_rejected', 'field "file" expected');
    let data: Buffer;
    try {
      data = await file.toBuffer();
    } catch {
      throw new HttpError('upload_rejected', 'file too large', { status: 413 });
    }
    if (file.file.truncated)
      throw new HttpError('upload_rejected', 'file too large', { status: 413 });
    const { step, ...upload } = await store.saveUpload(req.params.id, file.filename, data);
    return { upload, step };
  });

  // ----- Home thumbnail: a picture of the running game, no AI, no step -----
  app.put<IdParams>('/api/projects/:id/thumbnail', async (req): Promise<SaveThumbnailResponse> => {
    await store.get(req.params.id);
    const body = parse(SaveThumbnailRequestSchema, req.body);
    return { ok: true, bytes: await thumbnails.save(req.params.id, body.dataUrl) };
  });

  app.get<IdParams>('/api/projects/:id/thumbnail', async (req, reply) => {
    await store.get(req.params.id);
    if (!thumbnails.has(req.params.id)) throw new HttpError('not_found', 'no thumbnail yet');
    return reply
      .header('Cache-Control', 'no-cache')
      .type('image/jpeg')
      .sendFile(thumbnails.fileName(req.params.id), thumbnails.dir, { cacheControl: false });
  });

  // ----- Chat (AI) : POST -> SSE -----
  app.post<IdParams>('/api/projects/:id/chat', async (req, reply) => {
    const id = req.params.id;
    const body = parse(ChatRequestSchema, req.body);
    await store.get(id);
    const feed = chat.start(id, body); // 409 busy before the stream opens
    const sse = openSse(reply);
    await pipeTurn(sse, feed, req.log, id);
  });

  // Reattach to the current (or last, kept 10 min) turn after a lost connection or a reload.
  app.get<IdParams>('/api/projects/:id/chat/turn', async (req): Promise<ChatTurnResponse> => {
    await store.get(req.params.id);
    return { turn: chat.turnInfo(req.params.id) };
  });

  app.get<IdParams>('/api/projects/:id/chat/stream', async (req, reply) => {
    const id = req.params.id;
    const query = parse(ChatStreamQuerySchema, req.query ?? {});
    await store.get(id);
    const feed = chat.findFeed(id, query.turnId);
    if (!feed) {
      throw new HttpError('not_found', 'no such turn', { messageKey: 'errors:turn_not_found' });
    }
    const sse = openSse(reply);
    await pipeTurn(sse, feed, req.log, id);
  });

  app.post<IdParams>('/api/projects/:id/chat/cancel', async (req, reply) => {
    store.checkId(req.params.id);
    chat.cancel(req.params.id);
    return reply.code(204).send();
  });

  // ----- Templates and assets -----
  app.get('/api/templates', async (): Promise<TemplateListResponse> => ({
    templates: await templates.list(),
  }));

  app.get('/api/assets', async (req) =>
    assets.search(parse(AssetSearchQuerySchema, req.query ?? {})),
  );

  // Playable characters (GB-002), filtered for the project's dimension and genre.
  app.get('/api/heroes', async (req): Promise<HeroSearchResponse> => {
    const query = parse(HeroSearchQuerySchema, req.query ?? {});
    // With a theme, the heroes of its packs come first, then those of compatible packs.
    const fit =
      query.theme && query.style
        ? heroFitFor(await packs.index(), { theme: query.theme, style: query.style })
        : undefined;
    return heroes.search(query, fit);
  });

  // Themes of the wizard theme step (GB-022 step E), with the data of their live scene.
  app.get('/api/themes', async (req): Promise<ThemeListResponse> => ({
    themes: await themeCatalog.list(parse(ThemeListQuerySchema, req.query ?? {})),
  }));

  // Animations of the asset packs (GB-022 step C).
  app.get('/api/animations', async (req): Promise<AnimationSearchResponse> =>
    animations.search(parse(AnimationSearchQuerySchema, req.query ?? {})),
  );

  // Asset packs and themes (GB-022): classification, compatibilities, bootstrap status.
  app.get('/api/packs', async (req): Promise<PackIndexResponse> => {
    const query = parse(PackIndexQuerySchema, req.query ?? {});
    return packs.response(query.uncertain);
  });

  // Online CC0 source (GB-002): searched and downloaded by the server only.
  app.get('/api/online-assets/search', async (req): Promise<OnlineSearchResponse> => {
    const query = parse(OnlineSearchQuerySchema, req.query ?? {});
    return online.search(query.q, query.dimension);
  });
  app.post('/api/online-assets/download', async (req): Promise<OnlineDownloadResponse> => {
    const body = parse(OnlineDownloadRequestSchema, req.body ?? {});
    return online.download(body.id, body.dimension);
  });

  // ----- Quota -----
  app.get('/api/quota', async (): Promise<QuotaStatus> => guard.getStatus());

  app.get('/api/quota/stream', async (_req, reply) => {
    const sse = openSse(reply);
    const status = guard.getStatus();
    if (!status.available) sse.send('quota_paused', status);
    const offPaused = guard.on('paused', () => sse.send('quota_paused', guard.getStatus()));
    const offResumed = guard.on('resumed', () => sse.send('quota_resumed', guard.getStatus()));
    await new Promise<void>((resolve) => {
      const stop = () => {
        openStreams.delete(stop);
        sse.close();
        resolve();
      };
      openStreams.add(stop);
      sse.onClientClose(stop);
    });
    offPaused();
    offResumed();
  });
}
