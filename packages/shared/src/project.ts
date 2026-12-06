import { z } from 'zod';

/** Game dimension chosen in the first wizard step. */
export const DimensionSchema = z.enum(['2d', '3d']);
export type Dimension = z.infer<typeof DimensionSchema>;

/** Project id: url-safe slug, also used as the folder name under data/projects/. */
export const ProjectIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{2,63}$/, 'invalid project id');
export type ProjectId = z.infer<typeof ProjectIdSchema>;

export const LocaleSchema = z.enum(['fr', 'en']);
export type Locale = z.infer<typeof LocaleSchema>;
export const DEFAULT_LOCALE: Locale = 'fr';

/**
 * Project metadata, stored in data/projects/<id>/project.json.
 *
 * Fields filled by the wizard (dimension, genre, style, templateId) are null until the child has
 * made the matching choice: a project is created at step 1 (name + emoji) before anything else.
 */
export const ProjectSchema = z.object({
  id: ProjectIdSchema,
  name: z.string().trim().min(1).max(60),
  /** A single emoji (or short emoji sequence) used as the project icon. */
  emoji: z.string().min(1).max(16),
  dimension: DimensionSchema.nullable(),
  /** Genre id from the wizard catalogue (see GENRE_IDS), or 'custom'. */
  genre: z.string().nullable(),
  /** Visual style id from the wizard catalogue (see STYLE_IDS). */
  style: z.string().nullable(),
  /** Template folder name under templates/, null until a template has been instantiated. */
  templateId: z.string().nullable(),
  /** Wizard answers keyed by wizard step id (value = choice id, or ids joined by ',' for multi). */
  wizard: z.record(z.string(), z.string()).default({}),
  /** Language used for AI answers in this project (follows the UI language at creation). */
  locale: LocaleSchema.default(DEFAULT_LOCALE),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const CreateProjectRequestSchema = z.object({
  name: ProjectSchema.shape.name,
  emoji: ProjectSchema.shape.emoji,
  locale: LocaleSchema.optional(),
});
export type CreateProjectRequest = z.infer<typeof CreateProjectRequestSchema>;

export const UpdateProjectRequestSchema = z
  .object({
    name: ProjectSchema.shape.name,
    emoji: ProjectSchema.shape.emoji,
    dimension: DimensionSchema,
    genre: z.string(),
    style: z.string(),
    templateId: z.string(),
    wizard: z.record(z.string(), z.string()),
    locale: LocaleSchema,
  })
  .partial();
export type UpdateProjectRequest = z.infer<typeof UpdateProjectRequestSchema>;
