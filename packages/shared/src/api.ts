import { z } from 'zod';
import { AssetKindSchema, AssetManifestEntrySchema } from './assets';
import { HeroEntrySchema } from './heroes';
import { GameViewSchema } from './views';
import { PackEntrySchema, ThemeChoiceSchema, ThemeEntrySchema } from './themes';
import { GameConfigSchema, GameConfigValuesSchema } from './game-config';
import {
  CreateProjectRequestSchema,
  LocaleSchema,
  ProjectSchema,
  UpdateProjectRequestSchema,
} from './project';
import { StepSchema } from './step';
import { CustomRuleSchema, IDEA_QUESTIONS_MAX, IdeaAnswerSchema, IdeaQuestionSchema } from './idea';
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
  ideaQuestions: (id: string) => `/api/projects/${id}/idea/questions`,
  ideaRules: (id: string) => `/api/projects/${id}/idea/rules`,
  ideaTheme: (id: string) => `/api/projects/${id}/idea/theme`,
  history: (id: string) => `/api/projects/${id}/history`,
  restore: (id: string, stepId: string) => `/api/projects/${id}/history/${stepId}/restore`,
  config: (id: string) => `/api/projects/${id}/config`,
  code: (id: string) => `/api/projects/${id}/code`,
  codeEdit: (id: string) => `/api/projects/${id}/code/edit`,
  chat: (id: string) => `/api/projects/${id}/chat`,
  chatCancel: (id: string) => `/api/projects/${id}/chat/cancel`,
  /** GET: state of the current (or last, kept 10 min) AI turn, GB-116. */
  chatTurn: (id: string) => `/api/projects/${id}/chat/turn`,
  /** GET (SSE): reattach to the current or last AI turn, replay then live events, GB-116. */
  chatStream: (id: string) => `/api/projects/${id}/chat/stream`,
  conversation: (id: string) => `/api/projects/${id}/conversation`,
  conversationMode: (id: string) => `/api/projects/${id}/conversation/mode`,
  /** POST: record a companion notice (not an AI answer) in the conversation, GB-125. */
  conversationNotice: (id: string) => `/api/projects/${id}/conversation/notice`,
  diff: (id: string) => `/api/projects/${id}/diff`,
  files: (id: string) => `/api/projects/${id}/files`,
  fileContent: (id: string) => `/api/projects/${id}/files/content`,
  uploads: (id: string) => `/api/projects/${id}/uploads`,
  /** Home thumbnail of a game: GET (image/jpeg) and PUT (SaveThumbnailRequest), GB-001. */
  thumbnail: (id: string) => `/api/projects/${id}/thumbnail`,
  slot: (id: string, slot: string) => `/api/projects/${id}/slots/${slot}`,
  credits: (id: string) => `/api/projects/${id}/credits`,
  templates: '/api/templates',
  assets: '/api/assets',
  heroes: '/api/heroes',
  packs: '/api/packs',
  themes: '/api/themes',
  animations: '/api/animations',
  onlineSearch: '/api/online-assets/search',
  onlineDownload: '/api/online-assets/download',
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
  'online_unavailable', // no network, or the online source does not answer
  'download_limit', // the daily limit of online downloads is reached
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
  /** Step "idea" (value 'answered'): the child's answers to the AI's questions. */
  ideaAnswers: z.array(IdeaAnswerSchema).min(1).max(IDEA_QUESTIONS_MAX).optional(),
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

/**
 * POST /api/projects/:id/idea/questions and /idea/rules ("Autre idée", GB-003): one short AI call
 * (no tools) that writes questions about the idea, or custom rules once the questions are
 * answered. The result is stored in project.wizard (`idea.*`) and returned again without AI call
 * unless `refresh`. 503 `quota_paused` while the guard pauses the AI (the UI waits and retries),
 * 503 `errors:agent_unavailable` without credentials, 500 `errors:agent_failed` otherwise.
 */
export const IdeaRequestSchema = z.object({
  locale: LocaleSchema,
  refresh: z.boolean().optional(),
});
export type IdeaRequest = z.infer<typeof IdeaRequestSchema>;

export const IdeaQuestionsResponseSchema = z.object({
  project: ProjectSchema,
  questions: z.array(IdeaQuestionSchema).min(1).max(IDEA_QUESTIONS_MAX),
});
export type IdeaQuestionsResponse = z.infer<typeof IdeaQuestionsResponseSchema>;

export const IdeaRulesResponseSchema = z.object({
  project: ProjectSchema,
  rules: z.array(CustomRuleSchema).min(1),
});
export type IdeaRulesResponse = z.infer<typeof IdeaRulesResponseSchema>;

/**
 * POST /api/projects/:id/idea/theme ("Autre idée" and the theme step, GB-022 step E): one short AI
 * call (no tools) that proposes the theme fitting the child's idea among the themes available for
 * the project's dimension / style / views, or an invented one with a description. The suggestion is
 * cached in `project.wizard['idea.theme']` (JSON) and dropped when the idea, the dimension or the
 * style change. Same errors as the other idea calls (503 `quota_paused`, `agent_unavailable`).
 */
export const IdeaThemeResponseSchema = z.object({
  project: ProjectSchema,
  /** A THEME_IDS id the server found available, or `invented`. */
  themeId: z.string(),
  /** Description of the invented theme (`themeId` = `invented`). */
  customText: z.string().optional(),
  /** One sentence, in the project language, on why this theme fits. */
  reason: z.string(),
});
export type IdeaThemeResponse = z.infer<typeof IdeaThemeResponseSchema>;

/**
 * GET /api/themes?dimension=&style=&genre= : the themes of the theme step, for the project's
 * dimension and style, filtered on the views the genre needs (platformer = side, top-down =
 * topdown, arcade = side or topdown, 3D = 3d, custom = all) and sorted by content richness. Each
 * carries the data of its live scene. An empty list leaves only "Thème inventé".
 */
export const ThemeListQuerySchema = z.object({
  dimension: z.enum(['2d', '3d']).optional(),
  style: z.string().optional(),
  genre: z.string().optional(),
  /** View of the game (GB-110): only the themes that have this view. */
  view: GameViewSchema.optional(),
});
export type ThemeListQuery = z.infer<typeof ThemeListQuerySchema>;

export const ThemeListResponseSchema = z.object({ themes: z.array(ThemeChoiceSchema) });
export type ThemeListResponse = z.infer<typeof ThemeListResponseSchema>;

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
export const RestoreRequestSchema = z
  .object({
    /**
     * The restore undoes this step (the "Annuler ce changement" button of the code view, GB-009):
     * the conversation keeps its messages and gets "Changement annulé : <title>".
     */
    undoStepId: z.string().regex(/^[0-9a-f]{7,64}$/),
  })
  .partial();
export type RestoreRequest = z.infer<typeof RestoreRequestSchema>;

export const RestoreResponseSchema = z.object({
  project: ProjectSchema,
  step: StepSchema,
  config: GameConfigSchema,
  /** Message added to the recorded conversation when `undoStepId` was given. */
  undoNotice: z.string().optional(),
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

/** What the child decided about a plan the AI proposed (advanced mode). */
export const PlanActionSchema = z.object({
  /** Id of the assistant message that carries the plan (ConversationMessage.id). */
  messageId: z.string().min(1).max(64),
  /** approve: the AI may now change the game; modify: `message` holds the changes asked; refuse: nothing changes. */
  action: z.enum(['approve', 'modify', 'refuse']),
});
export type PlanAction = z.infer<typeof PlanActionSchema>;

/** Relaunch the AI on the points a previous answer reported as not done (GB-011). */
export const ContinuePlanSchema = z.object({
  /** Id of the assistant message that carries the plan report (ConversationMessage.id). */
  messageId: z.string().min(1).max(64),
});
export type ContinuePlan = z.infer<typeof ContinuePlanSchema>;

/** POST /api/projects/:id/chat */
export const ChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  /** UI language: the AI answers in this language and the prompts are loaded for it. */
  locale: LocaleSchema,
  /**
   * Advanced mode for this turn (GB-005). Absent: the mode stored for the project is used. When
   * present it is also stored, so the project remembers it.
   */
  advanced: z.boolean().optional(),
  /** Automatic request the child did not type: not recorded as a message of the conversation. */
  hidden: z.boolean().optional(),
  /** Answer to a pending plan (advanced mode only). */
  planAction: PlanActionSchema.optional(),
  /** Carry out the points left undone by an earlier answer (advanced mode only, GB-011). */
  continuePlan: ContinuePlanSchema.optional(),
  /**
   * "Autre idée" (GB-003): build the whole game from the wizard answers on the neutral base
   * (project.build.status must be 'pending'). Always a guided turn on a fresh AI session.
   */
  generate: z.boolean().optional(),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const ChatEventTypeSchema = z.enum([
  'text',
  'tool',
  'status',
  'plan',
  'choices',
  'plan_report',
  'done',
  'error',
  'quota_paused',
  'quota_resumed',
  'restart',
  'turn',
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

/** Advanced mode: the AI proposes a plan the child validates, modifies or refuses. */
export const PlanEventSchema = z.object({
  type: z.literal('plan'),
  title: z.string().optional(),
  items: z.array(z.string()).min(1),
});

/** Advanced mode: the AI asks a question; these are the ready-made answers (buttons). */
export const ChoicesEventSchema = z.object({
  type: z.literal('choices'),
  choices: z.array(z.string()).min(1),
});

/** One point of a plan carried out by the AI: done, or not done with the reason (GB-011). */
export const PlanReportItemSchema = z.object({
  /** The plan point, as the child validated it. */
  text: z.string().min(1).max(500),
  done: z.boolean(),
  /** Why the point is not done (short, in the language of the conversation). */
  reason: z.string().max(400).optional(),
});
export type PlanReportItem = z.infer<typeof PlanReportItemSchema>;

export const PlanReportSchema = z.object({ items: z.array(PlanReportItemSchema).min(1).max(10) });
export type PlanReport = z.infer<typeof PlanReportSchema>;

/** Advanced mode: after a validated plan, the status of each point (sent before `done`). */
export const PlanReportEventSchema = z.object({
  type: z.literal('plan_report'),
  items: z.array(PlanReportItemSchema).min(1).max(10),
});

/** End of the turn. If the AI changed the game, `step` is the new timeline entry. */
export const DoneEventSchema = z.object({
  type: z.literal('done'),
  step: StepSchema.nullable(),
  /** True when the studio must reload the iframe (files changed). */
  reloadGame: z.boolean(),
  /** Id of the assistant message recorded in the conversation (absent when nothing was recorded). */
  messageId: z.string().optional(),
  /** True when the turn ended because of the Stop button (nothing was changed). */
  cancelled: z.boolean().optional(),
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

/**
 * The turn starts its answer again after a retry (usage limit crossed, GB-123): the client drops
 * the text, plan and question it received so far. Never stored in the replay buffer: the buffer
 * drops what it replaces, so a client that attaches later never sees the first attempt.
 */
export const RestartEventSchema = z.object({ type: z.literal('restart') });

/**
 * First frame of every chat stream (POST and GET, GB-116). Never stored: built when a client
 * subscribes, so `elapsedMs` is computed by the server and the client needs no synchronized clock.
 */
export const TurnEventSchema = z.object({
  type: z.literal('turn'),
  turnId: z.string().uuid(),
  /** Milliseconds since the turn started. */
  elapsedMs: z.number().int().nonnegative(),
  /** Automatic request the child did not type (no user bubble). */
  hidden: z.boolean(),
  /** "Autre idée" generation turn. */
  generate: z.boolean(),
});
export type TurnEvent = z.infer<typeof TurnEventSchema>;

export const ChatEventSchema = z.discriminatedUnion('type', [
  TurnEventSchema,
  TextEventSchema,
  ToolEventSchema,
  StatusEventSchema,
  PlanEventSchema,
  ChoicesEventSchema,
  PlanReportEventSchema,
  DoneEventSchema,
  ErrorEventSchema,
  QuotaPausedEventSchema,
  QuotaResumedEventSchema,
  RestartEventSchema,
]);
export type ChatEvent = z.infer<typeof ChatEventSchema>;

/**
 * POST /api/projects/:id/chat/cancel : abort the running AI turn (204). The Stop button, the
 * deletion of the project and the shutdown of the server are the only things that abort a turn:
 * a client that goes away does not (GB-116).
 */

/** GET /api/projects/:id/chat/turn : what is known of the current or last AI turn. */
export const ChatTurnInfoSchema = z.object({
  turnId: z.string().uuid(),
  state: z.enum(['waiting', 'running', 'ended']),
  elapsedMs: z.number().int().nonnegative(),
  hidden: z.boolean(),
  generate: z.boolean(),
  /** Only when the turn has ended. */
  result: z
    .object({
      outcome: z.enum(['done', 'error']),
      reloadGame: z.boolean(),
      stepId: z.string().optional(),
      messageKey: z.string().optional(),
    })
    .optional(),
});
export type ChatTurnInfo = z.infer<typeof ChatTurnInfoSchema>;
export const ChatTurnResponseSchema = z.object({ turn: ChatTurnInfoSchema.nullable() });
export type ChatTurnResponse = z.infer<typeof ChatTurnResponseSchema>;

/** GET /api/projects/:id/chat/stream */
export const ChatStreamQuerySchema = z.object({ turnId: z.string().uuid().optional() });
export type ChatStreamQuery = z.infer<typeof ChatStreamQuerySchema>;

// ---------------------------------------------------------------------------------------------
// Conversation (GB-005): recorded per project, shown again when the project is reopened
// ---------------------------------------------------------------------------------------------

export const PlanStatusSchema = z.enum(['pending', 'approved', 'modified', 'refused']);
export type PlanStatus = z.infer<typeof PlanStatusSchema>;

/** A plan proposed by the AI (advanced mode). */
export const ConversationPlanSchema = z.object({
  title: z.string().max(200).optional(),
  items: z.array(z.string().min(1).max(500)).min(1).max(10),
  status: PlanStatusSchema,
});
export type ConversationPlan = z.infer<typeof ConversationPlanSchema>;

export const ConversationMessageSchema = z.object({
  id: z.string().min(1).max(64),
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  createdAt: z.iso.datetime(),
  /** Mode the project was in when the message was written. */
  mode: z.enum(['guided', 'advanced']),
  /** Assistant message: the step (full commit id) the turn created, when the game changed. */
  stepId: z.string().optional(),
  /** Assistant message: the plan proposed in this turn. */
  plan: ConversationPlanSchema.optional(),
  /** Assistant message: ready-made answers to the question asked. */
  choices: z.array(z.string().min(1).max(200)).max(6).optional(),
  /** Assistant message: status of each point of the plan it carried out (GB-011). */
  planReport: PlanReportSchema.optional(),
  /** i18n key of the error that ended the turn. */
  errorKey: z.string().optional(),
  /** Assistant message: a companion notice (auto-fix, step restored), not an AI answer (GB-125). */
  notice: z.boolean().optional(),
  /**
   * User message: what the turn did with it (GB-091). `message` is an ordinary typed request;
   * the others are answers with their own buttons. Absent on conversations saved before.
   */
  action: z.enum(['message', 'plan', 'continue', 'build']).optional(),
});
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;

/** GET /api/projects/:id/conversation : oldest message first. */
export const ConversationResponseSchema = z.object({
  advanced: z.boolean(),
  messages: z.array(ConversationMessageSchema),
});
export type ConversationResponse = z.infer<typeof ConversationResponseSchema>;

/** PUT /api/projects/:id/conversation/mode */
export const SetConversationModeRequestSchema = z.object({ advanced: z.boolean() });
export type SetConversationModeRequest = z.infer<typeof SetConversationModeRequestSchema>;
export const SetConversationModeResponseSchema = z.object({ advanced: z.boolean() });
export type SetConversationModeResponse = z.infer<typeof SetConversationModeResponseSchema>;

/** POST /api/projects/:id/conversation/notice : the web records a local companion notice (GB-125). */
export const AddNoticeRequestSchema = z.object({ text: z.string().trim().min(1).max(500) });
export type AddNoticeRequest = z.infer<typeof AddNoticeRequestSchema>;
export const AddNoticeResponseSchema = z.object({ message: ConversationMessageSchema });
export type AddNoticeResponse = z.infer<typeof AddNoticeResponseSchema>;

// ---------------------------------------------------------------------------------------------
// Files and differences between steps (advanced mode)
// ---------------------------------------------------------------------------------------------

/** GET /api/projects/:id/diff?to=<stepId>&from=<stepId> */
export const StepDiffQuerySchema = z.object({
  to: z.string().regex(/^[0-9a-f]{7,64}$/),
  /** Absent: the step just before `to` (nothing, for the first step). */
  from: z
    .string()
    .regex(/^[0-9a-f]{7,64}$/)
    .optional(),
});
export type StepDiffQuery = z.infer<typeof StepDiffQuerySchema>;

export const StepDiffResponseSchema = z.object({
  from: StepSchema.nullable(),
  to: StepSchema,
  files: z.array(CodeFileViewSchema),
});
export type StepDiffResponse = z.infer<typeof StepDiffResponseSchema>;

/** GET /api/projects/:id/files : the code files of the game (read only). */
export const FilesResponseSchema = z.object({
  files: z.array(z.object({ path: z.string(), size: z.number().int().min(0) })),
});
export type FilesResponse = z.infer<typeof FilesResponseSchema>;

/** GET /api/projects/:id/files/content?path=src/main.js */
export const FileContentQuerySchema = z.object({ path: z.string().min(1).max(200) });
export const FileContentResponseSchema = z.object({
  path: z.string(),
  content: z.string(),
  /** True when the file was cut because it is long. */
  truncated: z.boolean(),
});
export type FileContentResponse = z.infer<typeof FileContentResponseSchema>;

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
 * PUT /api/projects/:id/thumbnail : picture of the running game (a `data:image/jpeg;base64,...`
 * URL taken from the game canvas by the studio, see the `screenshot` message). Stored outside the
 * game repository, so it never creates a step. `GET` returns the JPEG (404 when none yet).
 */
export const THUMBNAIL_MAX_BYTES = 300 * 1024;
export const SaveThumbnailRequestSchema = z.object({
  dataUrl: z.string().max(Math.ceil(THUMBNAIL_MAX_BYTES * 1.4) + 64),
});
export type SaveThumbnailRequest = z.infer<typeof SaveThumbnailRequestSchema>;
export const SaveThumbnailResponseSchema = z.object({ ok: z.literal(true), bytes: z.number() });
export type SaveThumbnailResponse = z.infer<typeof SaveThumbnailResponseSchema>;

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
    /** Id of a character of the hero index (GB-002): library or downloaded from the web. */
    heroId: z.string().optional(),
  })
  .refine((v) => [v.assetId, v.uploadPath, v.heroId].filter((x) => x !== undefined).length === 1, {
    message: 'exactly one of assetId, uploadPath or heroId',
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

/**
 * GET /api/projects/:id/credits : where the pictures of the game come from (one line per filled
 * asset slot: name, source page, author). All of them are CC0; drawings the child sent are not
 * listed.
 */
export const CreditSchema = z.object({
  slot: z.string(),
  name: z.string(),
  source: z.string(),
  author: z.string().optional(),
});
export type Credit = z.infer<typeof CreditSchema>;
export const CreditsResponseSchema = z.object({ credits: z.array(CreditSchema) });
export type CreditsResponse = z.infer<typeof CreditsResponseSchema>;

/**
 * GET /api/heroes?q=&genre=&dimension=&limit=&offset= : playable characters of the hero index,
 * already filtered for the project (`dimension` + `genre`: only heroes whose view fits). Names are
 * readable in both languages; `suggestions` are example words for the search box, each of which
 * returns at least one hero for this filter (in the language `lng`).
 */
export const HeroSearchQuerySchema = z.object({
  q: z.string().optional(),
  genre: z.string().optional(),
  dimension: z.enum(['2d', '3d']).optional(),
  /** View of the game (GB-110): only heroes that play in this view. */
  view: GameViewSchema.optional(),
  /** Theme id (GB-022): heroes of the theme packs come first, then those of compatible packs. */
  theme: z.string().optional(),
  /** Style id, used with `theme` to find the packs of the theme. */
  style: z.string().optional(),
  lng: LocaleSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).default(0),
});
export type HeroSearchQuery = z.infer<typeof HeroSearchQuerySchema>;

/** A hero of the search, with how well it fits the theme asked for (`theme` + `style`). */
export const HeroResultSchema = HeroEntrySchema.extend({
  fit: z.enum(['theme', 'compatible']).optional(),
});
export type HeroResult = z.infer<typeof HeroResultSchema>;

export const HeroSearchResponseSchema = z.object({
  total: z.number().int().min(0),
  heroes: z.array(HeroResultSchema),
  suggestions: z.array(z.string()),
});
export type HeroSearchResponse = z.infer<typeof HeroSearchResponseSchema>;

/**
 * State of the in-container asset bootstrap (`data/assets/_status.json`, written by
 * deploy/start.mjs): the full profile is downloaded and indexed in the background.
 */
export const AssetsStatusSchema = z.object({
  state: z.enum(['idle', 'downloading', 'indexing', 'done', 'error']),
  profile: z.string(),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
  error: z.string().optional(),
  /** Packs that could not be downloaded (the run goes on with the others). */
  failed: z.array(z.object({ id: z.string(), error: z.string() })).optional(),
});
export type AssetsStatus = z.infer<typeof AssetsStatusSchema>;

/**
 * GET /api/packs?uncertain=1 : asset packs with their classification (style, themes, views,
 * resolution, contents, compatibilities) and the themes built from them (GB-022). `uncertain=1`
 * lists only the packs flagged for review. `download` is null when no bootstrap ran.
 */
export const PackIndexQuerySchema = z.object({
  uncertain: z
    .enum(['0', '1', 'true', 'false'])
    .optional()
    .transform((v) => v === '1' || v === 'true'),
});
export type PackIndexQuery = z.infer<typeof PackIndexQuerySchema>;

/**
 * Progress of the vision pass (GB-022 step B): Claude looks at a sample sheet of each pack.
 * `off` when disabled or without AI credentials (`reason` says why), `paused` while the quota
 * guard, the daily cap or a child's AI turn holds it back (`pausedUntil` when known).
 */
export const PackVisionStatusSchema = z.object({
  state: z.enum(['off', 'running', 'paused', 'done']),
  /** Packs settled (classified, no sample, or given up) out of `total` candidates. */
  done: z.number().int().min(0),
  total: z.number().int().min(0),
  pausedUntil: z.string().optional(),
  reason: z.string().optional(),
});
export type PackVisionStatus = z.infer<typeof PackVisionStatusSchema>;

export const PackIndexResponseSchema = z.object({
  generatedAt: z.string().nullable(),
  packs: z.array(PackEntrySchema),
  themes: z.array(ThemeEntrySchema),
  download: AssetsStatusSchema.nullable(),
  vision: PackVisionStatusSchema,
  /**
   * Progress of the composed-elements pass (GB-100), same shape as `vision`. Extra pause reasons:
   * `vision-first` (the vision pass is still running) and `disabled`.
   */
  compose: PackVisionStatusSchema.optional(),
});
export type PackIndexResponse = z.infer<typeof PackIndexResponseSchema>;

/**
 * Online CC0 search (GB-002). The server searches OpenGameArt (no API key) with a strict CC0
 * licence filter, re-checked on each page before any download. The AI never touches the network.
 */
export const OnlineSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(60),
  dimension: z.enum(['2d', '3d']).default('2d'),
});
export type OnlineSearchQuery = z.infer<typeof OnlineSearchQuerySchema>;

export const OnlineAssetResultSchema = z.object({
  /** Slug of the OpenGameArt page (/content/<id>). */
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,120}$/),
  title: z.string(),
  author: z.string().optional(),
  thumbnail: z.url().optional(),
  page: z.url(),
});
export type OnlineAssetResult = z.infer<typeof OnlineAssetResultSchema>;

export const OnlineQuotaSchema = z.object({
  /** Downloads allowed per day (GB_ONLINE_DAILY_LIMIT), and how many are left today. */
  limit: z.number().int().min(0),
  remaining: z.number().int().min(0),
});

export const OnlineSearchResponseSchema = z.object({
  source: z.literal('opengameart'),
  results: z.array(OnlineAssetResultSchema),
  quota: OnlineQuotaSchema,
});
export type OnlineSearchResponse = z.infer<typeof OnlineSearchResponseSchema>;

export const OnlineDownloadRequestSchema = z.object({
  id: OnlineAssetResultSchema.shape.id,
  dimension: z.enum(['2d', '3d']).default('2d'),
});
export type OnlineDownloadRequest = z.infer<typeof OnlineDownloadRequestSchema>;

export const OnlineDownloadResponseSchema = z.object({
  hero: HeroEntrySchema,
  quota: OnlineQuotaSchema,
});
export type OnlineDownloadResponse = z.infer<typeof OnlineDownloadResponseSchema>;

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
