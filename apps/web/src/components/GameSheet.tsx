import { isCustomBuild, type Credit, type Project, type TemplateMeta } from '@game-builder/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { useLocale } from '../i18n/useLocale';
import { GlossaryText, useLearning } from '../learning';
import { Spinner } from './Spinner';

interface GameSheetProps {
  project: Project;
}

let templatesPromise: Promise<TemplateMeta[]> | null = null;
/** The template list never changes while the app runs: fetch it once. */
function loadTemplates(): Promise<TemplateMeta[]> {
  templatesPromise ??= api.templates().catch((e: unknown) => {
    templatesPromise = null;
    throw e;
  });
  return templatesPromise;
}

const ENGINE_KEYS = ['phaser', 'three', 'canvas'] as const;
type EngineKey = (typeof ENGINE_KEYS)[number];

/**
 * "How your game is built" (GB-006): the technology of THIS project, why it was chosen, and a
 * simple diagram web page -> JavaScript -> library -> screen.
 */
export function GameSheet({ project }: GameSheetProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { record } = useLearning();
  const [meta, setMeta] = useState<TemplateMeta | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  // Where the pictures of the game come from (GB-002): never blocks the sheet.
  const [credits, setCredits] = useState<Credit[]>([]);
  // "Autre idée" (GB-003): no template, the AI chose the technology and said why.
  const custom = isCustomBuild(project);

  useEffect(() => {
    if (custom) return;
    let cancelled = false;
    loadTemplates()
      .then((list) => {
        if (!cancelled) setMeta(list.find((m) => m.id === project.templateId) ?? null);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [project.templateId, custom]);

  useEffect(() => {
    let cancelled = false;
    api
      .credits(project.id)
      .then((res) => {
        if (!cancelled) setCredits(res.credits);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [project.id]);

  useEffect(() => {
    record({ type: 'sheetView' });
    // Once per time the sheet is opened.
  }, []);

  if (custom && project.build?.status !== 'built') {
    return (
      <div className="sheet">
        <h2 className="panel-title">{t('learn:sheet.title')}</h2>
        <p className="muted">
          <GlossaryText text={t('learn:sheet.notBuilt')} />
        </p>
      </div>
    );
  }
  if (!custom) {
    if (failed) return <p className="field-error">{t('learn:sheet.loadError')}</p>;
    if (meta === undefined) return <Spinner label={t('common:loading')} />;
    if (meta === null) return <p className="empty">{t('learn:sheet.loadError')}</p>;
  }

  const rawEngine = custom ? project.build?.engine : meta?.engine;
  const engine: EngineKey = ENGINE_KEYS.includes(rawEngine as EngineKey)
    ? (rawEngine as EngineKey)
    : 'canvas';
  const dimension = (custom ? project.dimension : meta?.dimension) ?? '2d';
  const customWhy = custom
    ? (project.build?.why?.[locale] ?? project.build?.why?.[locale === 'fr' ? 'en' : 'fr'])
    : undefined;
  const style = project.style
    ? t(`wizard:style.choices.${project.style}.label`, { defaultValue: project.style })
    : null;
  const genre = project.genre
    ? project.genre === 'custom'
      ? (project.wizard['genre.customText'] ?? project.genre)
      : t(`wizard:genre.choices.${project.genre}.label`, { defaultValue: project.genre })
    : null;

  return (
    <div className="sheet">
      <h2 className="panel-title">{t('learn:sheet.title')}</h2>
      <p className="muted">
        <GlossaryText text={t('learn:sheet.intro', { name: project.name })} />
      </p>

      <p className="sheet__sentence">
        <GlossaryText text={t(`learn:sheet.engines.${engine}.sentence`)} />
      </p>
      <p>
        <GlossaryText text={t(`learn:sheet.dimension.${dimension}`)} />
      </p>
      <p className="sheet__why">
        <GlossaryText
          text={
            customWhy
              ? t('learn:sheet.chosenBy', { why: customWhy })
              : t(`learn:sheet.engines.${engine}.why`)
          }
        />
      </p>

      <section aria-label={t('learn:sheet.diagram.title')}>
        <h3 className="sheet__h3">{t('learn:sheet.diagram.title')}</h3>
        <ol className="diagram">
          <DiagramBox
            emoji="🌐"
            title={t('learn:sheet.diagram.web.title')}
            text={t('learn:sheet.diagram.web.text')}
          />
          <DiagramBox
            emoji="📜"
            title={t('learn:sheet.diagram.js.title')}
            text={t('learn:sheet.diagram.js.text')}
          />
          <DiagramBox
            emoji="🧰"
            title={t(`learn:sheet.engines.${engine}.libName`)}
            text={t(`learn:sheet.engines.${engine}.libRole`)}
            caption={engine === 'canvas' ? undefined : t('learn:sheet.diagram.lib.title')}
          />
          <DiagramBox
            emoji="🖥️"
            title={t('learn:sheet.diagram.screen.title')}
            text={t('learn:sheet.diagram.screen.text')}
          />
        </ol>
      </section>

      <section>
        <h3 className="sheet__h3">{t('learn:sheet.files.title')}</h3>
        <ul className="sheet__files">
          {(['index', 'src', 'config', 'assets'] as const).map((file) => (
            <li key={file}>
              <GlossaryText text={t(`learn:sheet.files.${file}`)} />
            </li>
          ))}
        </ul>
      </section>

      {(genre || style) && (
        <section>
          <h3 className="sheet__h3">{t('learn:sheet.yours.title')}</h3>
          <ul className="sheet__files">
            {genre && (
              <li>
                <GlossaryText text={t('learn:sheet.yours.genre', { value: genre })} />
              </li>
            )}
            {style && (
              <li>
                <GlossaryText text={t('learn:sheet.yours.style', { value: style })} />
              </li>
            )}
          </ul>
        </section>
      )}

      {credits.length > 0 && (
        <section aria-label={t('learn:sheet.credits.title')}>
          <h3 className="sheet__h3">{t('learn:sheet.credits.title')}</h3>
          <p className="muted">{t('learn:sheet.credits.intro')}</p>
          <ul className="sheet__files">
            {credits.map((credit) => (
              <li key={credit.slot}>
                {credit.author
                  ? t('learn:sheet.credits.lineBy', credit)
                  : t('learn:sheet.credits.line', credit)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="muted">{t('learn:sheet.codeHint')}</p>
    </div>
  );
}

function DiagramBox({
  emoji,
  title,
  text,
  caption,
}: {
  emoji: string;
  title: string;
  text: string;
  caption?: string | undefined;
}) {
  return (
    <li className="diagram__box">
      <span className="diagram__emoji" aria-hidden="true">
        {emoji}
      </span>
      {caption && (
        <span className="diagram__caption">
          <GlossaryText text={caption} />
        </span>
      )}
      <strong className="diagram__title">
        <GlossaryText text={title} />
      </strong>
      <span className="diagram__text">
        <GlossaryText text={text} />
      </span>
    </li>
  );
}
