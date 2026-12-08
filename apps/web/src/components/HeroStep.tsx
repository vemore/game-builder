import {
  heroName,
  heroTagLabel,
  type AssetSlotsFile,
  type Dimension,
  type HeroEntry,
  type HeroResult,
  type OnlineAssetResult,
  type Project,
} from '@game-builder/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import { GlossaryText } from '../learning';
import type { SheetRect } from '../utils/sheet-cut';
import { SheetPicture } from './SheetPicture';
import { Spinner } from './Spinner';
import { UploadButton } from './UploadButton';

type SlotValue = AssetSlotsFile['slots'][string];

/** The hero already chosen (library, online or drawing), kept in the project until the game exists. */
export interface ChosenHero {
  /** Readable name in the project language, or null for a drawing the child sent. */
  name: string | null;
  /** Picture to show (URL usable by the studio). */
  image: string;
  /** Where it comes from, for the credits. */
  source: string | null;
  /** Author of the picture, when known. */
  author: string | null;
  /** Rectangle of `image` when it is a sheet (GB-064). */
  rect?: SheetRect | undefined;
  /** Walk frames (URLs usable by the studio), empty when the hero has no animation. */
  walk: string[];
  /** Rectangle of each walk frame when they are parts of a sheet (GB-064). */
  walkRects?: SheetRect[] | undefined;
  /** Opaque background colour of the sheet, shown transparent. */
  keyColor?: string | undefined;
  /** Small pictures look better scaled without smoothing. */
  pixelArt: boolean;
}

/** Read `project.wizard['slot.hero']` (the slot value written by PUT /slots/hero). */
export function chosenHero(project: Project, locale: 'fr' | 'en'): ChosenHero | null {
  const raw = project.wizard['slot.hero'];
  if (!raw) return null;
  try {
    const slot = JSON.parse(raw) as SlotValue;
    const upload = !slot.url.startsWith('/');
    const image = slot.preview ?? slot.frames?.idle?.[0] ?? (upload ? undefined : slot.url);
    const uploadUrl = upload ? `/games/${project.id}/${slot.url}` : undefined;
    const shown = image ?? uploadUrl;
    if (!shown) return null;
    const walk = slot.frames?.walk ?? [];
    return {
      name: slot.name?.[locale] ?? null,
      image: shown,
      source: slot.credit?.source ?? null,
      author: slot.credit?.author ?? null,
      ...(slot.previewRect ? { rect: slot.previewRect } : {}),
      walk: walk.length >= 2 ? walk : [],
      ...(walk.length >= 2 && slot.rects?.walk ? { walkRects: slot.rects.walk } : {}),
      ...(slot.keyColor ? { keyColor: slot.keyColor } : {}),
      pixelArt: slot.pixelArt === true,
    };
  } catch {
    return null;
  }
}

const SITE_NAMES: Record<string, string> = {
  'opengameart.org': 'OpenGameArt',
  'kenney.nl': 'Kenney',
};

/** "Picture from OpenGameArt, by <author>" with a link to the page, never the raw URL. */
function HeroCredit({ source, author }: { source: string; author: string | null }) {
  const { t } = useTranslation();
  let host: string;
  try {
    host = new URL(source).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
  const site = SITE_NAMES[host] ?? host;
  return (
    <span className="muted">
      <Trans
        t={t}
        i18nKey={author ? 'wizard:ui.hero.fromBy' : 'wizard:ui.hero.from'}
        values={{ site, author }}
        components={{
          site: <a href={source} target="_blank" rel="noopener noreferrer" />,
        }}
      />
    </span>
  );
}

const thumbUrl = (path: string) => `/assets/${path}`;
const studioUrl = (path: string) => (path.startsWith('/') ? path : `/assets/${path}`);

/**
 * Picture of the chosen hero: when it has a walk animation the frames cycle, so the child sees
 * what the hero will look like in the game (a still picture otherwise or with reduced motion).
 */
function ChosenPreview({ chosen }: { chosen: ChosenHero }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const walk = chosen.walk;
  const animated =
    walk.length >= 2 &&
    !(
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  useEffect(() => {
    if (!animated) return;
    setIndex(0);
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % walk.length), 140);
    return () => window.clearInterval(timer);
  }, [animated, walk]);
  const at = index % Math.max(walk.length, 1);
  const src = animated ? walk[at]! : chosen.image;
  const rect = animated ? chosen.walkRects?.[at] : chosen.rect;
  return (
    <div className="hero-chosen__preview">
      <SheetPicture
        className={`hero-chosen__img${chosen.pixelArt ? ' hero-chosen__img--pixel' : ''}`}
        src={studioUrl(src)}
        rect={rect}
        keyColor={chosen.keyColor}
        data-animated={animated ? 'true' : undefined}
      />
      {animated && <span className="muted">{t('wizard:ui.hero.walkPreview')}</span>}
    </div>
  );
}

/** Big hero thumbnail: walks when hovered (its walk frames) or bounces when it has only one picture. */
function HeroTile({
  hero,
  disabled,
  onPick,
}: {
  hero: HeroEntry;
  disabled: boolean;
  onPick: (hero: HeroEntry) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('en') ? 'en' : 'fr';
  const walk = hero.frames?.walk ?? [];
  const [index, setIndex] = useState(-1);
  const timer = useRef<number | null>(null);
  const name = heroName(hero, locale);

  const stop = () => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    setIndex(-1);
  };
  const start = () => {
    if (walk.length < 2 || timer.current !== null) return;
    setIndex(0);
    timer.current = window.setInterval(() => setIndex((i) => (i + 1) % walk.length), 140);
  };
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearInterval(timer.current);
    },
    [],
  );

  const walking = index >= 0 && walk[index];
  const picture = walking ? walk[index]! : hero.image;
  const rect = walking ? hero.frameRects?.walk?.[index] : hero.imageRect;
  return (
    <li>
      <button
        type="button"
        className={`hero-tile${walk.length < 2 ? ' hero-tile--bounce' : ''}`}
        disabled={disabled}
        aria-label={t('wizard:ui.hero.pick', { name })}
        onMouseEnter={start}
        onMouseLeave={stop}
        onFocus={start}
        onBlur={stop}
        onClick={() => onPick(hero)}
      >
        <SheetPicture
          className={hero.pixelArt ? 'hero-tile__img hero-tile__img--pixel' : 'hero-tile__img'}
          src={thumbUrl(picture)}
          rect={rect}
          keyColor={hero.keyColor}
          loading="lazy"
        />
        <span className="hero-tile__name">{name}</span>
        <span className="hero-tile__tags">
          {hero.tags
            .filter((tag) => !['2d', '3d', 'online', 'character', 'cartoon'].includes(tag))
            .slice(0, 2)
            .map((tag) => heroTagLabel(tag, locale))
            .join(' · ')}
        </span>
      </button>
    </li>
  );
}

interface HeroStepProps {
  project: Project;
  /** Chosen way: library | online | generate | upload (null: none yet). */
  mode: string | null;
  dimension: Dimension | undefined;
  genre: string | undefined;
  /** Theme and style of the project: the heroes of the theme's packs come first (GB-022). */
  theme?: string | undefined;
  style?: string | undefined;
  busy: boolean;
  /** The hero slot changed: reload the project. */
  onChanged: () => Promise<void>;
  onNext: () => void;
  /** Switch to another way (cards of the step). */
  onMode: (mode: string, query?: string) => void;
  /** "The companion draws my hero": save the answer with the description. */
  onGenerate: (text: string) => void;
  onError: (key: string | null) => void;
  /** Words typed in the library search, carried over to the other ways. */
  query: string;
  onQuery: (q: string) => void;
}

/**
 * Sub-panel of the hero step (GB-002): the four ways to get a hero, then the confirmation of the
 * chosen one (picture, name, change button).
 */
export function HeroStep(props: HeroStepProps) {
  const { project, mode, onNext, onError } = props;
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('en') ? 'en' : 'fr';
  const chosen = chosenHero(project, locale);
  const [changing, setChanging] = useState(false);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setChanging(true);
  }, [mode]);

  if (mode === null) return null;
  const showChosen = chosen !== null && !changing && mode !== 'generate';

  return (
    <div className="hero-step">
      {showChosen && (
        <div className="hero-chosen" role="status">
          <ChosenPreview chosen={chosen} />
          <div className="hero-chosen__text">
            <strong>
              {chosen.name
                ? t('wizard:ui.hero.chosen', { name: chosen.name })
                : t('wizard:ui.hero.chosenDrawing')}
            </strong>
            {chosen.source && <HeroCredit source={chosen.source} author={chosen.author} />}
          </div>
          <div className="hero-chosen__actions">
            <button type="button" className="btn" onClick={() => setChanging(true)}>
              {t('wizard:ui.hero.change')}
            </button>
            <button type="button" className="btn btn--primary" onClick={onNext}>
              {t('wizard:ui.next')} →
            </button>
          </div>
        </div>
      )}
      {!showChosen && mode === 'library' && (
        <HeroLibrary {...props} onPicked={() => setChanging(false)} />
      )}
      {!showChosen && mode === 'online' && (
        <HeroOnline {...props} onPicked={() => setChanging(false)} />
      )}
      {mode === 'generate' && <HeroGenerate {...props} />}
      {!showChosen && mode === 'upload' && (
        <div className="hero-upload">
          <h3>{t('wizard:ui.hero.uploadTitle')}</h3>
          <p className="muted">
            <GlossaryText text={t('wizard:ui.hero.uploadHint')} />
          </p>
          <UploadButton
            projectId={project.id}
            label={t('studio:upload.button')}
            onUploaded={(res) => {
              onError(null);
              api
                .setSlot(project.id, 'hero', { uploadPath: res.upload.path })
                .then(() => props.onChanged())
                .then(() => setChanging(false))
                .catch((e: unknown) => onError(errorKeyOf(e)));
            }}
          />
          <button type="button" className="btn btn--ghost" onClick={onNext}>
            {t('wizard:ui.hero.skip')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Set the hero slot and reload the project. */
async function chooseHero(props: HeroStepProps, hero: HeroEntry, done: () => void) {
  props.onError(null);
  try {
    await api.setSlot(props.project.id, 'hero', { heroId: hero.id });
    await props.onChanged();
    done();
  } catch (e) {
    props.onError(errorKeyOf(e));
  }
}

/** Other ways when the library has nothing for the words typed. */
function OtherWays({ props, query }: { props: HeroStepProps; query: string }) {
  const { t } = useTranslation();
  return (
    <div className="hero-ways">
      <p>
        <GlossaryText
          text={
            query
              ? t('wizard:ui.hero.otherWays', { q: query })
              : t('wizard:ui.hero.otherWaysNoQuery')
          }
        />
      </p>
      <div className="hero-ways__buttons">
        {props.dimension !== '3d' && (
          <button type="button" className="btn" onClick={() => props.onMode('online', query)}>
            🌐 {t('wizard:hero.choices.online.label')}
          </button>
        )}
        <button type="button" className="btn" onClick={() => props.onMode('generate', query)}>
          🎨 {t('wizard:hero.choices.generate.label')}
        </button>
        <button type="button" className="btn" onClick={() => props.onMode('upload')}>
          🖼️ {t('wizard:hero.choices.upload.label')}
        </button>
      </div>
    </div>
  );
}

function HeroLibrary(props: HeroStepProps & { onPicked: () => void }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('en') ? 'en' : 'fr';
  const { query: q, onQuery: setQ, dimension, genre, theme, style } = props;
  const [heroes, setHeroes] = useState<HeroResult[] | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .heroes(
          { q: q.trim(), genre, dimension, theme, style, lng: locale, limit: 60 },
          controller.signal,
        )
        .then((res) => {
          setHeroes(res.heroes);
          setSuggestions(res.suggestions);
        })
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          setHeroes([]);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, genre, dimension, theme, style, locale]);

  const pick = async (hero: HeroEntry) => {
    setSaving(true);
    await chooseHero(props, hero, props.onPicked);
    setSaving(false);
  };

  // Heroes of the theme, then of the same style, then the others (GB-048). Titles only appear when
  // there is more than one group; the choice stays free among all of them.
  const groups = (
    [
      { id: 'theme', title: 'wizard:ui.hero.themeGroup', heroes: [] as HeroResult[] },
      { id: 'style', title: 'wizard:ui.hero.styleGroup', heroes: [] as HeroResult[] },
      { id: 'other', title: 'wizard:ui.hero.otherGroup', heroes: [] as HeroResult[] },
    ] as const
  )
    .map((group) => ({
      ...group,
      heroes: (heroes ?? []).filter(
        (h) =>
          (h.fit === 'theme' ? 'theme' : h.fit === 'compatible' ? 'style' : 'other') === group.id,
      ),
    }))
    .filter((group) => group.heroes.length > 0);
  const showTitles = groups.length > 1;

  return (
    <div className="hero-picker">
      <label className="hero-picker__search">
        <span className="visually-hidden">{t('wizard:ui.hero.searchLabel')}</span>
        <input
          type="search"
          value={q}
          placeholder={
            suggestions.length
              ? t('wizard:ui.hero.searchPlaceholder', { words: suggestions.join(', ') })
              : t('wizard:ui.hero.searchPlaceholderNone')
          }
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {props.dimension === '3d' && (
        <p className="muted hero-picker__note">
          <GlossaryText text={t('wizard:ui.hero.onlineOnly2d')} />
        </p>
      )}
      {heroes === null && <Spinner label={t('wizard:ui.hero.loading')} />}
      {heroes !== null && heroes.length === 0 && (
        <>
          <p className="muted">
            <GlossaryText
              text={
                q.trim() ? t('wizard:ui.hero.noMatch', { q: q.trim() }) : t('wizard:ui.hero.empty')
              }
            />
          </p>
          <OtherWays props={props} query={q.trim()} />
        </>
      )}
      {heroes !== null && heroes.length > 0 && (
        <>
          <div className="hero-groups">
            {groups.map((group) => (
              <section key={group.id} className="hero-group">
                {showTitles && <h3 className="hero-group-title">{t(group.title)}</h3>}
                <ul
                  className={`hero-grid${group.id === 'theme' ? ' hero-grid--theme' : ''}`}
                  aria-label={showTitles ? t(group.title) : undefined}
                >
                  {group.heroes.map((hero) => (
                    <HeroTile
                      key={hero.id}
                      hero={hero}
                      disabled={saving || props.busy}
                      onPick={pick}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <details className="hero-ways hero-ways--small">
            <summary>{t('wizard:ui.hero.notFound')}</summary>
            <OtherWays props={props} query={q.trim()} />
          </details>
        </>
      )}
      <button type="button" className="btn btn--ghost" onClick={props.onNext}>
        {t('wizard:ui.hero.skip')}
      </button>
    </div>
  );
}

function HeroOnline(props: HeroStepProps & { onPicked: () => void }) {
  const { t } = useTranslation();
  const { dimension } = props;
  const [q, setQ] = useState(props.query);
  const [results, setResults] = useState<OnlineAssetResult[] | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const search = useCallback(async () => {
    if (q.trim().length < 2) return;
    setSearching(true);
    props.onError(null);
    try {
      const res = await api.searchOnline({ q: q.trim(), dimension: dimension ?? '2d' });
      setResults(res.results);
      setRemaining(res.quota.remaining);
    } catch (e) {
      props.onError(errorKeyOf(e));
    } finally {
      setSearching(false);
    }
  }, [q, dimension]);

  const download = async (result: OnlineAssetResult) => {
    setWorking(result.id);
    props.onError(null);
    try {
      const res = await api.downloadOnline({ id: result.id, dimension: dimension ?? '2d' });
      setRemaining(res.quota.remaining);
      await chooseHero(props, res.hero, props.onPicked);
    } catch (e) {
      props.onError(errorKeyOf(e));
    } finally {
      setWorking(null);
    }
  };

  return (
    <div className="hero-picker hero-online">
      <p className="muted">
        <GlossaryText text={t('wizard:ui.hero.onlineHint')} />
      </p>
      <form
        className="hero-online__form"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <label className="hero-picker__search">
          <span className="visually-hidden">{t('wizard:ui.hero.onlineLabel')}</span>
          <input
            type="search"
            value={q}
            placeholder={t('wizard:ui.hero.onlinePlaceholder')}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={searching || q.trim().length < 2}
        >
          {t('wizard:ui.hero.onlineSearch')}
        </button>
      </form>
      {searching && <Spinner label={t('wizard:ui.hero.onlineLoading')} />}
      {results !== null && results.length === 0 && (
        <p className="muted">{t('wizard:ui.hero.onlineNone', { q: q.trim() })}</p>
      )}
      {results !== null && results.length > 0 && (
        <ul className="hero-grid">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className="hero-tile hero-tile--online"
                disabled={working !== null || remaining === 0}
                aria-label={t('wizard:ui.hero.onlinePick', { name: r.title })}
                onClick={() => void download(r)}
              >
                {r.thumbnail ? (
                  <img
                    className="hero-tile__img"
                    src={r.thumbnail}
                    alt=""
                    referrerPolicy="no-referrer"
                    loading="lazy"
                  />
                ) : (
                  <span className="hero-tile__img hero-tile__emoji" aria-hidden="true">
                    🌐
                  </span>
                )}
                <span className="hero-tile__name">{r.title}</span>
                <span className="hero-tile__tags">
                  {working === r.id
                    ? t('wizard:ui.hero.onlineDownloading')
                    : t('wizard:ui.hero.onlineGet')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {remaining !== null && (
        <p className="muted hero-online__quota">
          {remaining > 0
            ? t('wizard:ui.hero.onlineRemaining', { count: remaining })
            : t('wizard:ui.hero.onlineNoMore')}
        </p>
      )}
      <button type="button" className="btn btn--ghost" onClick={props.onNext}>
        {t('wizard:ui.hero.skip')}
      </button>
    </div>
  );
}

function HeroGenerate(props: HeroStepProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(props.project.wizard['hero.customText'] ?? props.query);
  return (
    <div className="hero-picker hero-generate">
      <label htmlFor="hero-generate-text">{t('wizard:ui.hero.generateLabel')}</label>
      <textarea
        id="hero-generate-text"
        rows={3}
        maxLength={300}
        value={text}
        placeholder={t('wizard:ui.hero.generatePlaceholder')}
        onChange={(e) => setText(e.target.value)}
      />
      <p className="muted">
        <GlossaryText text={t('wizard:ui.hero.generateHint')} />
      </p>
      <button
        type="button"
        className="btn btn--primary"
        disabled={props.busy || text.trim().length === 0}
        onClick={() => props.onGenerate(text.trim())}
      >
        {t('wizard:ui.next')}
      </button>
    </div>
  );
}
