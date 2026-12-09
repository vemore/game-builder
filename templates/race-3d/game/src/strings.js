// All in-game text. French is the default; the studio appends ?lang=fr|en to the iframe URL.

const STRINGS = {
  fr: {
    title: 'Course 3D',
    'hud.lap': 'Tour',
    'hud.time': 'Chrono',
    'hud.best': 'Meilleur tour',
    'hud.score': 'Score',
    'hud.timeLeft': 'Temps restant',
    'hint.vehicle': 'Flèches ou ZQSD pour conduire, R pour recommencer',
    'hint.touch': 'Joystick pour conduire : haut pour accélérer, côtés pour tourner',
    'toast.backOnTrack': 'Retour sur la piste !',
    'toast.wrongWay': 'Mauvais sens !',
    'toast.lap': 'Tour {{n}} !',
    'toast.lastLap': 'Dernier tour !',
    'countdown.go': 'Partez !',
    'end.winTitle': 'Course terminée !',
    'end.summary': 'Temps : {{time}} · Meilleur tour : {{best}}',
    'end.summaryScore': 'Temps : {{time}} · Meilleur tour : {{best}} · Score : {{score}}',
    'end.newRecord': 'Nouveau record !',
    'end.loseTime': 'Le temps est écoulé…',
    'end.restart': 'Rejouer',
    'error.noWebgl': 'Ton navigateur ne peut pas afficher la 3D (WebGL).',
    loading: 'Chargement…',
  },
  en: {
    title: '3D race',
    'hud.lap': 'Lap',
    'hud.time': 'Time',
    'hud.best': 'Best lap',
    'hud.score': 'Score',
    'hud.timeLeft': 'Time left',
    'hint.vehicle': 'Arrows or WASD to drive, R to restart',
    'hint.touch': 'Joystick to drive: up to speed up, sides to turn',
    'toast.backOnTrack': 'Back on the track!',
    'toast.wrongWay': 'Wrong way!',
    'toast.lap': 'Lap {{n}}!',
    'toast.lastLap': 'Last lap!',
    'countdown.go': 'Go!',
    'end.winTitle': 'Race finished!',
    'end.summary': 'Time: {{time}} · Best lap: {{best}}',
    'end.summaryScore': 'Time: {{time}} · Best lap: {{best}} · Score: {{score}}',
    'end.newRecord': 'New record!',
    'end.loseTime': 'Time ran out…',
    'end.restart': 'Play again',
    'error.noWebgl': 'Your browser cannot display 3D (WebGL).',
    loading: 'Loading…',
  },
};

const requested = new URLSearchParams(location.search).get('lang');
export const lang = requested === 'en' ? 'en' : 'fr';

/** Translate a key, replacing {{name}} placeholders. Falls back to French, then to the key. */
export function t(key, params = {}) {
  const text = STRINGS[lang][key] ?? STRINGS.fr[key] ?? key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(params[name] ?? ''));
}

/** A time in seconds as m:ss.d (a missing time is a dash). */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '–:––.–';
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const d = Math.floor((total * 10) % 10);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
}

// Tab title and document language follow the studio language.
document.title = t('title');
document.documentElement.lang = lang;
