import {
  API,
  ApiErrorSchema,
  AssetSearchResponseSchema,
  ChatEventSchema,
  ChatTurnResponseSchema,
  CreditsResponseSchema,
  HeroSearchResponseSchema,
  OnlineDownloadResponseSchema,
  OnlineSearchResponseSchema,
  CodeEditResponseSchema,
  CodeViewResponseSchema,
  AddNoticeResponseSchema,
  ConversationResponseSchema,
  FileContentResponseSchema,
  FilesResponseSchema,
  SetConversationModeResponseSchema,
  StepDiffResponseSchema,
  ConfigResponseSchema,
  GenerateResponseSchema,
  HistoryResponseSchema,
  IdeaQuestionsResponseSchema,
  IdeaRulesResponseSchema,
  IdeaThemeResponseSchema,
  ThemeListResponseSchema,
  PatchConfigResponseSchema,
  ProjectListResponseSchema,
  ProjectResponseSchema,
  QuotaStatusSchema,
  TemplateListResponseSchema,
  RestoreResponseSchema,
  type RestoreRequest,
  SaveThumbnailResponseSchema,
  SetSlotResponseSchema,
  UploadResponseSchema,
  WizardAnswerResponseSchema,
  type AssetKind,
  type ChatEvent,
  type ChatRequest,
  type CodeEditRequest,
  type CreateProjectRequest,
  type GameConfigValues,
  type HeroSearchQuery,
  type IdeaRequest,
  type OnlineDownloadRequest,
  type OnlineSearchQuery,
  type SaveThumbnailRequest,
  type SetSlotRequest,
  type ThemeListQuery,
  type UpdateProjectRequest,
  type WizardAnswerRequest,
} from '@game-builder/shared';
import type { z } from 'zod';
import { ApiClientError, StreamCutError } from './errors';
import { SseParser } from './sse';

type Schema = z.ZodType;

interface RequestOptions {
  body?: unknown;
  formData?: FormData;
  signal?: AbortSignal;
}

/** Turn a non-2xx response into an ApiClientError, using the documented error envelope. */
async function toError(res: Response): Promise<ApiClientError> {
  try {
    const parsed = ApiErrorSchema.safeParse(await res.json());
    if (parsed.success) {
      const { code, messageKey, detail } = parsed.data.error;
      return new ApiClientError(code, messageKey, res.status, detail);
    }
  } catch {
    // Not JSON: fall through to the generic error.
  }
  return new ApiClientError('internal', 'errors:internal', res.status);
}

async function send(method: string, path: string, opts: RequestOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  let body: BodyInit | undefined;
  if (opts.formData) {
    body = opts.formData;
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(path, { method, headers, body, signal: opts.signal });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiClientError('internal', 'errors:network');
  }
  if (!res.ok) throw await toError(res);
  return res;
}

async function request<S extends Schema>(
  method: string,
  path: string,
  schema: S,
  opts: RequestOptions = {},
): Promise<z.infer<S>> {
  const res = await send(method, path, opts);
  const json: unknown = await res.json();
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    console.error(`Unexpected response shape from ${method} ${path}`, parsed.error);
    throw new ApiClientError('internal', 'errors:internal', res.status, 'response shape mismatch');
  }
  return parsed.data;
}

async function requestNoContent(method: string, path: string): Promise<void> {
  await send(method, path);
}

export interface AssetSearchParams {
  q?: string;
  kind?: AssetKind;
  library?: string;
  tag?: string[];
  limit?: number;
  offset?: number;
}

function assetQueryString(params: AssetSearchParams): string {
  const query = new URLSearchParams();
  if (params.q) query.set('q', params.q);
  if (params.kind) query.set('kind', params.kind);
  if (params.library) query.set('library', params.library);
  for (const tag of params.tag ?? []) query.append('tag', tag);
  if (params.limit !== undefined) query.set('limit', String(params.limit));
  if (params.offset !== undefined) query.set('offset', String(params.offset));
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  listProjects: async () =>
    (await request('GET', API.projects, ProjectListResponseSchema)).projects,

  createProject: async (body: CreateProjectRequest) =>
    (await request('POST', API.projects, ProjectResponseSchema, { body })).project,

  getProject: async (id: string) =>
    (await request('GET', API.project(id), ProjectResponseSchema)).project,

  updateProject: async (id: string, body: UpdateProjectRequest) =>
    (await request('PATCH', API.project(id), ProjectResponseSchema, { body })).project,

  deleteProject: (id: string) => requestNoContent('DELETE', API.project(id)),

  saveThumbnail: (id: string, body: SaveThumbnailRequest) =>
    request('PUT', API.thumbnail(id), SaveThumbnailResponseSchema, { body }),

  answerWizard: (id: string, body: WizardAnswerRequest) =>
    request('POST', API.wizard(id), WizardAnswerResponseSchema, { body }),

  generate: (id: string) => request('POST', API.generate(id), GenerateResponseSchema),
  ideaQuestions: (id: string, body: IdeaRequest) =>
    request('POST', API.ideaQuestions(id), IdeaQuestionsResponseSchema, { body }),
  ideaRules: (id: string, body: IdeaRequest) =>
    request('POST', API.ideaRules(id), IdeaRulesResponseSchema, { body }),

  ideaTheme: (id: string, body: IdeaRequest) =>
    request('POST', API.ideaTheme(id), IdeaThemeResponseSchema, { body }),

  /** Themes of the project's dimension / style, with the data of their live scenes. */
  themes: (params: ThemeListQuery, signal?: AbortSignal) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') query.set(key, String(value));
    }
    const qs = query.toString();
    return request('GET', `${API.themes}${qs ? `?${qs}` : ''}`, ThemeListResponseSchema, {
      signal,
    });
  },

  history: async (id: string) =>
    (await request('GET', API.history(id), HistoryResponseSchema)).steps,

  restore: (id: string, stepId: string, body?: RestoreRequest) =>
    request('POST', API.restore(id, stepId), RestoreResponseSchema, body ? { body } : {}),

  getConfig: async (id: string) =>
    (await request('GET', API.config(id), ConfigResponseSchema)).config,

  patchConfig: (id: string, values: GameConfigValues, commit = true) =>
    request('PATCH', API.config(id), PatchConfigResponseSchema, { body: { values, commit } }),

  setSlot: (id: string, slot: string, body: SetSlotRequest) =>
    request('PUT', API.slot(id, slot), SetSlotResponseSchema, { body }),

  upload: (id: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request('POST', API.uploads(id), UploadResponseSchema, { formData });
  },

  searchAssets: (params: AssetSearchParams, signal?: AbortSignal) =>
    request('GET', `${API.assets}${assetQueryString(params)}`, AssetSearchResponseSchema, {
      signal,
    }),

  heroes: (params: Partial<Omit<HeroSearchQuery, 'offset'>>, signal?: AbortSignal) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') query.set(key, String(value));
    }
    const qs = query.toString();
    return request('GET', `${API.heroes}${qs ? `?${qs}` : ''}`, HeroSearchResponseSchema, {
      signal,
    });
  },

  searchOnline: (params: OnlineSearchQuery, signal?: AbortSignal) =>
    request(
      'GET',
      `${API.onlineSearch}?${new URLSearchParams({ q: params.q, dimension: params.dimension })}`,
      OnlineSearchResponseSchema,
      { signal },
    ),

  downloadOnline: (body: OnlineDownloadRequest) =>
    request('POST', API.onlineDownload, OnlineDownloadResponseSchema, { body }),

  credits: (id: string) => request('GET', API.credits(id), CreditsResponseSchema),

  codeView: (id: string) => request('GET', API.code(id), CodeViewResponseSchema),

  editCode: (id: string, body: CodeEditRequest) =>
    request('POST', API.codeEdit(id), CodeEditResponseSchema, { body }),

  conversation: (id: string) => request('GET', API.conversation(id), ConversationResponseSchema),

  /** Record a companion notice in the conversation (GB-125). */
  addNotice: async (id: string, text: string) =>
    (
      await request('POST', API.conversationNotice(id), AddNoticeResponseSchema, {
        body: { text },
      })
    ).message,

  setConversationMode: async (id: string, advanced: boolean) =>
    (
      await request('PUT', API.conversationMode(id), SetConversationModeResponseSchema, {
        body: { advanced },
      })
    ).advanced,

  /** What changed between two steps (`from` absent: the step before `to`). */
  stepDiff: (id: string, to: string, from?: string) => {
    const query = new URLSearchParams({ to });
    if (from) query.set('from', from);
    return request('GET', `${API.diff(id)}?${query}`, StepDiffResponseSchema);
  },

  files: async (id: string) => (await request('GET', API.files(id), FilesResponseSchema)).files,

  fileContent: (id: string, path: string) =>
    request(
      'GET',
      `${API.fileContent(id)}?${new URLSearchParams({ path })}`,
      FileContentResponseSchema,
    ),

  templates: async () =>
    (await request('GET', API.templates, TemplateListResponseSchema)).templates,

  getQuota: () => request('GET', API.quota, QuotaStatusSchema),

  cancelChat: (id: string) => requestNoContent('POST', API.chatCancel(id)),
  chatTurn: (id: string) => request('GET', API.chatTurn(id), ChatTurnResponseSchema),
};

/**
 * Read an SSE response to its end, passing each valid chat event on. `onBytes` is called for every
 * chunk, pings included (the caller's watchdog). A read error (connection lost, device asleep)
 * becomes a StreamCutError; an abort stays an AbortError.
 */
export async function readSseBody(
  res: Response,
  onEvent: (event: ChatEvent) => void,
  onBytes?: () => void,
): Promise<void> {
  if (!res.body) throw new ApiClientError('internal', 'errors:internal', res.status);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  const dispatch = (chunk: string) => {
    for (const frame of parser.push(chunk)) {
      try {
        const parsed = ChatEventSchema.safeParse(JSON.parse(frame.data));
        if (parsed.success) onEvent(parsed.data);
      } catch {
        // Ignore malformed frames: the stream keeps going.
      }
    }
  };
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      throw new StreamCutError(e);
    }
    if (chunk.done) break;
    onBytes?.();
    dispatch(decoder.decode(chunk.value, { stream: true }));
  }
  dispatch(decoder.decode());
}

async function openStream(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiClientError('internal', 'errors:network');
  }
  if (!res.ok) throw await toError(res);
  return res;
}

/** POST /chat: ask the companion and read its turn. The turn goes on if this stream breaks. */
export async function streamChat(
  id: string,
  body: ChatRequest,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
  onBytes?: () => void,
): Promise<void> {
  const res = await openStream(API.chat(id), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal,
  });
  await readSseBody(res, onEvent, onBytes);
}

/** GET /chat/stream: attach to the current or last turn (replay, then live events). */
export async function attachChat(
  id: string,
  turnId: string | undefined,
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
  onBytes?: () => void,
): Promise<void> {
  const query = turnId ? `?turnId=${encodeURIComponent(turnId)}` : '';
  const res = await openStream(`${API.chatStream(id)}${query}`, {
    headers: { Accept: 'text/event-stream' },
    signal,
  });
  await readSseBody(res, onEvent, onBytes);
}
