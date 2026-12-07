import { z } from 'zod';

/** What produced a history entry. */
export const StepKindSchema = z.enum(['wizard', 'slider', 'ai', 'restore', 'upload', 'code']);
export type StepKind = z.infer<typeof StepKindSchema>;

/**
 * A human-readable step title. `text` is always present (rendered in the project's language at
 * creation time, used verbatim for AI-written titles). `key` + `params` is an optional i18n key so
 * the UI can re-render the title in the current language ("Step 3: I added enemies").
 */
export const StepTitleSchema = z.object({
  text: z.string().min(1).max(200),
  key: z.string().optional(),
  params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  /** AI-written titles: the complete sentence when `text` (the short list title) was shortened. */
  full: z.string().max(1000).optional(),
});
export type StepTitle = z.infer<typeof StepTitleSchema>;

/**
 * One entry of the project timeline. Backed by one git commit in the project repository
 * (git vocabulary never leaves the server).
 */
export const StepSchema = z.object({
  /** Commit sha. */
  id: z.string().regex(/^[0-9a-f]{7,64}$/),
  /** 1-based position in the timeline, oldest = 1. Restores create a NEW step (never rewrite). */
  index: z.number().int().min(1),
  title: StepTitleSchema,
  kind: StepKindSchema,
  createdAt: z.iso.datetime(),
  /** For kind 'restore': the step that was restored. */
  restoredFromId: z.string().optional(),
});
export type Step = z.infer<typeof StepSchema>;
