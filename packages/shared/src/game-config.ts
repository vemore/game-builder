import { z } from 'zod';

/** i18n key, "namespace:path.to.key" (see docs/CONTRACTS.md, section i18n). */
const I18nKey = z.string().min(1);

/**
 * Literal text written by the AI: either one string (project language, older projects) or both
 * languages, `{ "fr": "...", "en": "..." }`, so the sliders keep reading well after a language switch.
 */
const textOf = (max: number) =>
  z.union([
    z.string().min(1).max(max),
    z
      .object({
        fr: z.string().min(1).max(max).optional(),
        en: z.string().min(1).max(max).optional(),
      })
      .refine((v) => v.fr !== undefined || v.en !== undefined, 'fr or en is required'),
  ]);
export type LocalizedText = string | { fr?: string; en?: string };

/** Pick the text for a locale, falling back to the other language. */
export function pickText(text: LocalizedText | undefined, locale: 'fr' | 'en'): string | undefined {
  if (text === undefined || typeof text === 'string') return text;
  return text[locale] ?? text[locale === 'fr' ? 'en' : 'fr'];
}

const ParamBase = {
  /** Stable machine name, unique inside a config (e.g. "gravity"). */
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  /** Kid-facing label, e.g. "params:platformer.gravity.label". */
  labelKey: I18nKey,
  /** One simple sentence with a concrete example, e.g. "params:platformer.gravity.explain". */
  explainKey: I18nKey,
  /** Group used to organise sliders in the UI (e.g. "hero", "world", "rules", "look"). */
  group: z.string().min(1),
  /**
   * Optional literal title of the group, for groups the AI invents (any slug in `group`). The UI
   * uses the first `groupLabel` found among the params of the group when the group is not one
   * of the built-in `hero`, `world`, `rules`, `look`.
   */
  groupLabel: textOf(40).optional(),
  /**
   * Optional literal label / explanation in the project language. Used for parameters the AI adds
   * (it cannot edit the web locale files): the UI renders `labelKey` when it exists, else `label`.
   */
  label: textOf(80).optional(),
  explain: textOf(300).optional(),
  /**
   * Optional visibility rule (GB-132): the Régler panel shows the parameter only while the
   * parameter `key` has one of the values in `in` (e.g. `hilliness` has no effect in the streets of
   * a city: `{ key: "worldLayout", in: ["island", "plain", "walled"] }`). Hidden parameters keep
   * their value and still travel to the game; only the panel changes.
   */
  visibleWhen: z.object({ key: z.string().min(1), in: z.array(z.string()).min(1) }).optional(),
  /**
   * Optional label that depends on another parameter (GB-149): while the parameter `key` has the
   * value `v`, the panel uses `labels[v]` (an i18n key) instead of `labelKey`. Values without an
   * entry keep `labelKey`.
   */
  labelKeyWhen: z
    .object({ key: z.string().min(1), labels: z.record(z.string(), z.string().min(1)) })
    .optional(),
};

export const NumberParamSchema = z.object({
  ...ParamBase,
  type: z.literal('number'),
  min: z.number(),
  max: z.number(),
  step: z.number().positive(),
  default: z.number(),
  value: z.number(),
});

export const BooleanParamSchema = z.object({
  ...ParamBase,
  type: z.literal('boolean'),
  default: z.boolean(),
  value: z.boolean(),
});

export const SelectOptionSchema = z.object({
  value: z.string().min(1),
  labelKey: I18nKey,
  /** Optional literal label, used when `labelKey` does not exist (AI-added options). */
  label: textOf(80).optional(),
  /**
   * Optional preview of the value: 1 to 4 colours, drawn as a small gradient (top to bottom) in
   * front of the label, so the child sees what a choice looks like (GB-114: the sky of a 3D game).
   */
  swatch: z
    .array(z.string().regex(/^#[0-9a-fA-F]{6}$/))
    .min(1)
    .max(4)
    .optional(),
});

export const SelectParamSchema = z.object({
  ...ParamBase,
  type: z.literal('select'),
  options: z.array(SelectOptionSchema).min(2),
  default: z.string(),
  value: z.string(),
});

export const ColorParamSchema = z.object({
  ...ParamBase,
  type: z.literal('color'),
  /** CSS hex colour, "#rrggbb". */
  default: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  value: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});

export const GameParamSchema = z.discriminatedUnion('type', [
  NumberParamSchema,
  BooleanParamSchema,
  SelectParamSchema,
  ColorParamSchema,
]);
export type GameParam = z.infer<typeof GameParamSchema>;
export type GameParamType = GameParam['type'];

/**
 * True when the panel should show `param`: it has no `visibleWhen` rule, the parameter the rule
 * names does not exist (a stale rule never hides a slider for good), or its value is listed.
 */
export function isParamVisible(
  param: Pick<GameParam, 'visibleWhen'>,
  params: readonly Pick<GameParam, 'key' | 'value'>[],
): boolean {
  const rule = param.visibleWhen;
  if (!rule) return true;
  const ref = params.find((p) => p.key === rule.key);
  if (!ref) return true;
  return rule.in.includes(String(ref.value));
}

/** The i18n label key of `param`: its `labelKeyWhen` entry for the current value, else `labelKey`. */
export function paramLabelKey(
  param: Pick<GameParam, 'labelKey' | 'labelKeyWhen'>,
  params: readonly Pick<GameParam, 'key' | 'value'>[],
): string {
  const rule = param.labelKeyWhen;
  if (!rule) return param.labelKey;
  const ref = params.find((p) => p.key === rule.key);
  return (ref && rule.labels[String(ref.value)]) || param.labelKey;
}

/** Current value of a parameter. */
export const GameConfigValueSchema = z.union([z.number(), z.boolean(), z.string()]);
export type GameConfigValue = z.infer<typeof GameConfigValueSchema>;

/** Flat key -> value map. This is what travels over postMessage and PATCH /config. */
export const GameConfigValuesSchema = z.record(z.string(), GameConfigValueSchema);
export type GameConfigValues = z.infer<typeof GameConfigValuesSchema>;

/**
 * Content of game/game.config.json: the parameters a template exposes to the sliders panel.
 * The studio reads it to build the UI; the game reads it at boot and applies `value`s.
 */
export const GameConfigSchema = z.object({
  schemaVersion: z.literal(1),
  params: z.array(GameParamSchema),
});
export type GameConfig = z.infer<typeof GameConfigSchema>;

/** Extract the flat { key: value } map from a config. */
export function configToValues(config: GameConfig): GameConfigValues {
  return Object.fromEntries(config.params.map((p) => [p.key, p.value]));
}

/**
 * Validate and clamp `values` against `config`, returning a new config. Unknown keys and values
 * of the wrong type are rejected (throws). Numbers are clamped to [min, max] and snapped to step.
 */
export function applyValues(config: GameConfig, values: GameConfigValues): GameConfig {
  const byKey = new Map(config.params.map((p) => [p.key, p]));
  for (const key of Object.keys(values)) {
    if (!byKey.has(key)) throw new Error(`Unknown config key: ${key}`);
  }
  const params = config.params.map((p): GameParam => {
    if (!(p.key in values)) return p;
    const v = values[p.key];
    switch (p.type) {
      case 'number': {
        if (typeof v !== 'number' || !Number.isFinite(v))
          throw new Error(`${p.key}: expected number`);
        const snapped = Math.round((v - p.min) / p.step) * p.step + p.min;
        const clamped = Math.min(p.max, Math.max(p.min, snapped));
        // Avoid float noise such as 0.30000000000000004.
        return { ...p, value: Number(clamped.toFixed(6)) };
      }
      case 'boolean':
        if (typeof v !== 'boolean') throw new Error(`${p.key}: expected boolean`);
        return { ...p, value: v };
      case 'select':
        if (typeof v !== 'string' || !p.options.some((o) => o.value === v)) {
          throw new Error(`${p.key}: invalid option`);
        }
        return { ...p, value: v };
      case 'color':
        if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) {
          throw new Error(`${p.key}: expected #rrggbb`);
        }
        return { ...p, value: v };
    }
  });
  return { ...config, params };
}
