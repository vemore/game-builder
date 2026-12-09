import {
  isCustomBuild,
  readCustomRules,
  readIdeaAnswers,
  type Locale,
  type Project,
  type TemplateMeta,
} from '@game-builder/shared';
import { t } from '../i18n';
import { viewLabel } from '../util/view-label';
import { glossaryWords } from '../learning/glossary';
import { renderPrompt } from './prompts';
import { describeTheme } from './theme-context';

/**
 * System prompt of an AI turn: prompts/<locale>/system.md filled with the project facts and the
 * teacher instructions (prompts/<locale>/teacher.md, GB-006) that make the AI explain one concept
 * per change, use the glossary vocabulary and write the line-by-line code notes.
 */
export function buildSystemPrompt(
  project: Project,
  meta: Pick<TemplateMeta, 'engine'> | null,
  locale: Locale,
  advanced = false,
  theme?: { theme: string; themePacks: string },
): string {
  const wizard = project.wizard;
  const custom = isCustomBuild(project);
  const rules = describeRules(project, locale).join(', ');
  const system = renderPrompt('system', locale, {
    projectName: project.name,
    templateId: custom ? t(locale, 'server:base.name') : (project.templateId ?? '-'),
    engine: custom
      ? (project.build?.engine ?? t(locale, 'server:base.engine'))
      : (meta?.engine ?? '-'),
    dimension: project.dimension ? viewLabel(project, locale) : '-',
    genre: project.genre
      ? t(locale, `wizard:genre.choices.${project.genre}.label`, {}, project.genre)
      : '-',
    style: project.style
      ? t(locale, `wizard:style.choices.${project.style}.label`, {}, project.style)
      : '-',
    ...(theme ?? describeTheme(null, null, locale)),
    rules: rules || '-',
    customIdea: wizard['genre.customText'] ?? '-',
    ideaAnswers: describeIdeaAnswers(project),
    teacher: renderPrompt('teacher', locale, { glossary: glossaryWords(locale) }),
  });
  // Advanced mode (GB-005): how to discuss, ask, propose a plan or act.
  return advanced ? `${system}\n\n${renderPrompt('advanced', locale, {})}` : system;
}

/** Labels of the rules the child ticked (custom rules of an idea, or the catalogue). */
export function describeRules(project: Project, locale: Locale, withExplain = false): string[] {
  const ids = (project.wizard.rules ?? '').split(',').filter(Boolean);
  if (project.wizard.genre === 'custom') {
    const custom = readCustomRules(project.wizard);
    return ids
      .map((id) => custom.find((r) => r.id === id))
      .filter((r) => r !== undefined)
      .map((r) => (withExplain ? `${r.label} : ${r.explain}` : r.label));
  }
  return ids.map((r) => {
    const label = t(locale, `wizard:rules.choices.${r}.label`, {}, r);
    return withExplain
      ? `${label} : ${t(locale, `wizard:rules.choices.${r}.explain`, {}, '')}`
      : label;
  });
}

/** The child's answers to the AI's questions about the idea, one "question -> answer" per line. */
export function describeIdeaAnswers(project: Project): string {
  return readIdeaAnswers(project.wizard)
    .map((a) => `- ${a.question} -> ${a.answer}`)
    .join('\n');
}
