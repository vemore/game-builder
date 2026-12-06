import type { Locale, Project, TemplateMeta } from '@game-builder/shared';
import { t } from '../i18n';
import { glossaryWords } from '../learning/glossary';
import { renderPrompt } from './prompts';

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
): string {
  const wizard = project.wizard;
  const rules = (wizard.rules ?? '')
    .split(',')
    .filter(Boolean)
    .map((r) => t(locale, `wizard:rules.choices.${r}.label`, {}, r))
    .join(', ');
  const system = renderPrompt('system', locale, {
    projectName: project.name,
    templateId: project.templateId ?? '-',
    engine: meta?.engine ?? '-',
    dimension: project.dimension ?? '-',
    genre: project.genre
      ? t(locale, `wizard:genre.choices.${project.genre}.label`, {}, project.genre)
      : '-',
    style: project.style
      ? t(locale, `wizard:style.choices.${project.style}.label`, {}, project.style)
      : '-',
    rules: rules || '-',
    customIdea: wizard['genre.customText'] ?? '-',
    teacher: renderPrompt('teacher', locale, { glossary: glossaryWords(locale) }),
  });
  // Advanced mode (GB-005): how to discuss, ask, propose a plan or act.
  return advanced ? `${system}\n\n${renderPrompt('advanced', locale, {})}` : system;
}
