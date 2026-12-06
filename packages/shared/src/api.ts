import { z } from 'zod';
import { AssetKindSchema, AssetManifestEntrySchema } from './assets';
import { GameConfigSchema, GameConfigValuesSchema } from './game-config';
import {
  CreateProjectRequestSchema,
  LocaleSchema,
  ProjectSchema,
  UpdateProjectRequestSchema,
} from './project';
import { StepSchema } from './step';
import { TemplateMetaSchema } from './template';

/**
 * REST + SSE contract between apps/web and apps/server. See docs/CONTRACTS.md, section A.
 * Every JSON payload below has a zod schema (runtime validation on the server, parsing on the
 * web) and an inferred TypeScript type.
 */

/** Route builders. Paths are relative to the server origin (the web dev server proxies /api). */
export const API = {
  health: '/api/health',
  projects: '/api/projects',
  project: (id: string) => `/api/projects/${id}`,
  wizard: (id: string) => `/api/projects/${id}/wizard`,
  generate: (id: string) => `/api/projects/${id}/generate`,
  history: (id: string) => `/api/projects/${id}/history`,
  restore: (id: string, stepId: string) => `/api/projects/${id}/history/${stepId}/restore`,
  config: (id: string) => `/api/projects/${id}/config`,
  code: (id: string) => `/api/projects/${id}/code`,
  codeEdit: (id: string) => `/api/projects/${id}/code/edit`,
  chat: (id: string) => `/api/projects/${id}/chat`,
  chatCancel: (id: string) => `/api/projects/${id}/chat/cancel`,
  uploads: (id: string) => `/api/projects/${id}/uploads`,
  slot: (id: string, slot: string) => `/api/projects/${id}/slots/${slot}`,
  templates: '/api/templates',
  assets: '/api/assets',
  quota: '/api/quota',
  quotaStream: '/api/quota/stream',
  /** Game files of a project (working tree), served with CORS for the sandboxed iframe. */
  gameFiles: (id: string) => `/games/${id}/`,
  /** Player mode: SPA route (full-screen game, no editor). */
  play: (id: string) => `/play/${id}`,
} as const;

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

export const ApiErrorCodeSchema = z.enum([
  'not_found',
  'invalid_request',
  'conflict',
  'busy', // an AI turn is already running for this project
  'quota_paused',
  'upload_rejected',
  'internal',
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

/** Body of every non-2xx JSON response. `messageKey` is an i18n key (namespace "errors"). */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    messageKey: z.string(),
    /** Developer-facing detail in English (never shown to the child). */
    detail: z.string().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

// ---------------------------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------------------------

export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  version: z.string(),
  /** False when the server has no Claude credentials: the chat cannot work (sliders still do). */
  agentReady: z.boolean().optional(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------------------------

export { CreateProjectRequestSchema, UpdateProjectRequestSchema };

/** GET /api/projects */
export const ProjectListResponseSchema = z.object({ projects: z.array(ProjectSchema) });
export type ProjectListResponse = z.infer<typeof ProjectListResponseSchema>;

/** Responses of POST /api/projects (201), GET and PATCH /api/projects/:id. DELETE returns 204. */
export const ProjectResponseSchema = z.object({ project: ProjectSchema });
export type ProjectResponse = z.infer<typeof ProjectResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Wizard
// ---------------------------------------------------------------------------------------------

/** POST /api/projects/:id/wizard : record the answer of one wizard step. */
export const WizardAnswerRequestSchema = z.object({
  stepId: z.string(),
  /** Choice id (single) or ids joined by ',' (multi). */
  value: z.string(),
  /** Free text when the "custom" choice is selected (see WizardStep.allowCustomText). */
  customText: z.string().max(500).optional(),
});
export type WizardAnswerRequest = z.infer<typeof WizardAnswerRequestSchema>;

/** Answer is validated against the catalogue; invalid -> 400 invalid_request. */
export const WizardAnswerResponseSchema = z.object({
  project: ProjectSchema,
  /** Step created in the timeline (kind 'wizard'), if the answer produced a commit. */
  step: StepSchema.nullable(),
});
export type WizardAnswerResponse = z.infer<typeof WizardAnswerResponseSchema>;

/**
 * POST /api/projects/:id/generate (no body): instantiate the template resolved from the wizard
 * answers into data/projects/:id/game/, apply wizard answers (style, rules, hero) to
 * game.config.json, and commit. Idempotent only before the first generation (409 afterwards).
 */
export const GenerateResponseSchema = z.object({
  project: ProjectSchema,
  step: StepSchema,
  config: GameConfigSchema,
});
export type GenerateResponse = z.infer<typeof GenerateResponseSchema>;

// ---------------------------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------------------------

/** GET /api/projects/:id/history : newest first. */
export const HistoryResponseSchema = z.object({ steps: z.array(StepSchema) });
export type HistoryResponse = z.infer<typeof HistoryResponseSchema>;

/**
 * POST /api/projects/:id/history/:stepId/restore (no body): the game folder is set to the
 * content of :stepId and a NEW step (kind 'restore') is committed. Nothing is lost.
 * Also resets the AI conversation context for the project.
 */
export const RestoreResponseSchema = z.object({
  project: ProjectSchema,
  step: StepSchema,
  config: GameConfigSchema,
});
export type RestoreResponse = z.infer<typeof RestoreResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Config (sliders)
// ---------------------------------------------------------------------------------------------

/** GET /api/projects/:id/config */
export const ConfigResponseSchema = z.object({ config: GameConfigSchema });
export type ConfigResponse = z.infer<typeof ConfigResponseSchema>;

/**
 * PATCH /api/projects/:id/config : persist slider values to game/game.config.json.
 * The studio sends live updates to the iframe via postMessage while dragging, and calls PATCH
 * once on release (debounced ~800 ms). Each PATCH with `commit: true` (default) creates a step
 * of kind 'slider'. Values are validated and clamped (applyValues in packages/shared).
 * This route never calls the AI and never touches the quota.
 */
export const PatchConfigRequestSchema = z.object({
  values: GameConfigValuesSchema,
  commit: z.boolean().default(true),
});
export type PatchConfigRequest = z.infer<typeof PatchConfigRequestSchema>;

export const PatchConfigResponseSchema = z.object({
  config: GameConfigSchema,
  step: StepSchema.nullable(),
});
export type PatchConfigResponse = z.infer<typeof PatchConfigResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Code, explained (GB-006)
// ---------------------------------------------------------------------------------------------

/** A value of a code line the child may change: a number, true/false or a #rrggbb / 0xrrggbb colour. */
export const CodeLiteralSchema = z.object({
  /** 0-based offset of the value in the line text. */
  column: z.number().int().min(0),
  /** The value exactly as written in the code (what `oldValue` must echo back). */
  raw: z.string().min(1),
  kind: z.enum(['number', 'boolean', 'color']),
});
export type CodeLiteral = z.infer<typeof CodeLiteralSchema>;

/**
 * Explanation of one line. Either an i18n key (namespace "learn", generated by the server
 * heuristics, rendered in the UI language) or text written by the AI in both languages.
 */
export const CodeAnnotationSchema = z.object({
  key: z.string().optional(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  text: z.object({ fr: z.string().optional(), en: z.string().optional() }).optional(),
});
export type CodeAnnotation = z.infer<typeof CodeAnnotationSchema>;

export const CodeLineSchema = z.object({
  /** Line number in the current file (null for a removed line). */
  no: z.number().int().min(1).nullable(),
  type: z.enum(['add', 'del', 'context']),
  text: z.string(),
  /** Editable values, only on added lines of editable files. */
  literals: z.array(CodeLiteralSchema).optional(),
  annotation: CodeAnnotationSchema.optional(),
});
export type CodeLine = z.infer<typeof CodeLineSchema>;

export const CodeFileViewSchema = z.object({
  /** Path inside game/, e.g. "src/enemy.js". */
  path: z.string(),
  status: z.enum(['added', 'modified']),
  /** Groups of nearby lines; several hunks are separated by "...". */
  hunks: z.array(z.object({ lines: z.array(CodeLineSchema) })),
  /** True when the file was cut because it is long. */
  truncated: z.boolean(),
});
export type CodeFileView = z.infer<typeof CodeFileViewSchema>;

/**
 * GET /api/projects/:id/code : the code changed by the last AI step (files touched by that step,
 * compared with the state before it, in their CURRENT content so the child's own edits show up),
 * with line-by-line annotations. `step` is null when the AI has not changed the game yet.
 */
export const CodeViewResponseSchema = z.object({
  step: StepSchema.nullable(),
  files: z.array(CodeFileViewSchema),
});
export type CodeViewResponse = z.infer<typeof CodeViewResponseSchema>;

/**
 * POST /api/projects/:id/code/edit : the child changes one value in the code. The server checks
 * that `oldValue` is still at that place (409 conflict otherwise), validates `newValue` for the
 * literal kind, checks that the game still loads (400 invalid_request, nothing is written when it
 * does not) and commits a step of kind 'code'. Undo is the ordinary history restore.
 */
export const CodeEditRequestSchema = z.object({
  file: z.string().min(1).max(200),
  /** 1-based line number. */
  line: z.number().int().min(1),
  /** 0-based column of the value in the line (CodeLiteral.column). */
  column: z.number().int().min(0),
  oldValue: z.string().min(1).max(40),
  newValue: z.string().min(1).max(40),
});
export type CodeEditRequest = z.infer<typeof CodeEditRequestSchema>;

export const CodeEditResponseSchema = z.object({ step: StepSchema, value: z.string() });
export type CodeEditResponse = z.infer<typeof CodeEditResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Chat (AI) : POST -> SSE
// ---------------------------------------------------------------------------------------------

/** POST /api/projects/:id/chat */
export const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  /** UI language: the AI answers in this language and the prompts are loaded for it. */
  locale: LocaleSchema,
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const ChatEventTypeSchema = z.enum([
  'text',
  'tool',
  'status',
  'done',
  'error',
  'quota_paused',
  'quota_resumed',
]);
export type ChatEventType = z.infer<typeof ChatEventTypeSchema>;

/** Streamed answer fragment, to be appended to the current assistant bubble. */
export const TextEventSchema = z.object({
  type: z.literal('text'),
  delta: z.string(),
});

/** The AI is using a tool (shown as a friendly "I am editing the player file" line). */
export const ToolEventSchema = z.object({
  type: z.literal('tool'),
  name: z.string(),
  phase: z.enum(['start', 'end']),
  /** Relative file path inside game/ when the tool touches a file. */
  path: z.string().optional(),
});

/** Coarse progress, rendered with an i18n label (namespace "studio", key status.<phase>). */
export const StatusEventSchema = z.object({
  type: z.literal('status'),
  phase: z.enum(['queued', 'thinking', 'writing', 'validating', 'committing']),
});

/** End of the turn. If the AI changed the game, `step` is the new timeline entry. */
export const DoneEventSchema = z.object({
  type: z.literal('done'),
  step: StepSchema.nullable(),
  /** True when the studio must reload the iframe (files changed). */
  reloadGame: z.boolean(),
});

export const ErrorEventSchema = z.object({
  type: z.literal('error'),
  /** i18n key (namespace "errors") shown to the child. */
  messageKey: z.string(),
  /** English detail for logs / devtools. */
  detail: z.string().optional(),
});

/** The quota guard paused AI work; the SSE stream stays open until resumed or cancelled. */
export const QuotaPausedEventSchema = z.object({
  type: z.literal('quota_paused'),
  /** ISO time when the guard expects to resume, null if unknown. */
  resumeAt: z.iso.datetime().nullable(),
  reason: z.string(),
});

export const QuotaResumedEventSchema = z.object({ type: z.literal('quota_resumed') });

export const ChatEventSchema = z.discriminatedUnion('type', [
  TextEventSchema,
  ToolEventSchema,
  StatusEventSchema,
  DoneEventSchema,
  ErrorEventSchema,
  QuotaPausedEventSchema,
  QuotaResumedEventSchema,
]);
export type ChatEvent = z.infer<typeof ChatEventSchema>;

/** POST /api/projects/:id/chat/cancel : abort the running AI turn (204). */

// ---------------------------------------------------------------------------------------------
// Uploads
// ---------------------------------------------------------------------------------------------

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const UPLOAD_ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;

/**
 * POST /api/projects/:id/uploads (multipart/form-data, single field "file").
 * Stored as game/uploads/<sanitized-name>; creates a step of kind 'upload'.
 * 413 / 415 map to code 'upload_rejected'.
 */
export const UploadResponseSchema = z.object({
  upload: z.object({
    /** Path inside game/ (usable from game code as a relative URL), e.g. "uploads/hero.png". */
    path: z.string(),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
  }),
  step: StepSchema,
});
export type UploadResponse = z.infer<typeof UploadResponseSchema>;

/**
 * PUT /api/projects/:id/slots/:slot : fill an asset slot (template.json assetSlots) with a library
 * asset or an uploaded file. Updates game/assets.json and creates a step of kind 'wizard'
 * (hero / world choice) or 'upload'.
 */
export const SetSlotRequestSchema = z
  .object({
    /** Manifest id of a library asset. */
    assetId: z.string().optional(),
    /** Path inside game/ of an uploaded file (from UploadResponse). */
    uploadPath: z.string().optional(),
  })
  .refine((v) => (v.assetId === undefined) !== (v.uploadPath === undefined), {
    message: 'exactly one of assetId or uploadPath',
  });
export type SetSlotRequest = z.infer<typeof SetSlotRequestSchema>;
export const SetSlotResponseSchema = z.object({ step: StepSchema });
export type SetSlotResponse = z.infer<typeof SetSlotResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Templates and assets
// ---------------------------------------------------------------------------------------------

/** GET /api/templates */
export const TemplateListResponseSchema = z.object({ templates: z.array(TemplateMetaSchema) });
export type TemplateListResponse = z.infer<typeof TemplateListResponseSchema>;

/** GET /api/assets?q=&kind=&library=&tag=&limit=&offset= */
export const AssetSearchQuerySchema = z.object({
  /** Free text matched against id, path and tags. */
  q: z.string().optional(),
  kind: AssetKindSchema.optional(),
  library: z.string().optional(),
  /** Repeat the param for several tags (all must match). */
  tag: z.union([z.string(), z.array(z.string())]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type AssetSearchQuery = z.infer<typeof AssetSearchQuerySchema>;

export const AssetSearchResponseSchema = z.object({
  total: z.number().int().min(0),
  entries: z.array(AssetManifestEntrySchema),
});
export type AssetSearchResponse = z.infer<typeof AssetSearchResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Quota
// ---------------------------------------------------------------------------------------------

export const QuotaWindowStatusSchema = z.object({
  /** Percent of the window used, 0-100. */
  utilizationPercent: z.number(),
  /** Pause threshold in percent for this window right now. */
  limitPercent: z.number(),
  resetsAt: z.iso.datetime().nullable(),
});

/** GET /api/quota, and the payload of each frame of GET /api/quota/stream (SSE). */
export const QuotaStatusSchema = z.object({
  /** True when AI features are available. Sliders, game and history work regardless. */
  available: z.boolean(),
  /** ISO time of the expected resume when paused. */
  resumeAt: z.iso.datetime().nullable(),
  reason: z.string().nullable(),
  /** False when no usage source works (guard runs fail-open, see config). */
  known: z.boolean(),
  /** Name of the provider that produced the figures ("sdk", "oauth-usage", ...). */
  source: z.string().nullable(),
  fiveHour: QuotaWindowStatusSchema.nullable(),
  sevenDay: QuotaWindowStatusSchema.nullable(),
  checkedAt: z.iso.datetime(),
});
export type QuotaStatus = z.infer<typeof QuotaStatusSchema>;

/**
 * GET /api/quota/stream (SSE): frames `event: quota_paused|quota_resumed`, data = QuotaStatus.
 * The studio uses it to show the "companion is resting" banner even when no chat is running.
 */
export const QuotaStreamEventTypeSchema = z.enum(['quota_paused', 'quota_resumed']);
export type QuotaStreamEventType = z.infer<typeof QuotaStreamEventTypeSchema>;
