// All in-game text. French is the default; the studio appends ?lang=fr|en to the iframe URL.

const STRINGS = {
  fr: {
    title: 'Casse-briques',
    'hud.score': 'Score',
    'hud.lives': 'Vies',
    'hud.time': 'Temps',
    'hint.launch': 'Appuie sur Espace (ou touche l’écran) pour lancer la balle',
    'hint.move': 'Flèches ou souris pour bouger la raquette',
    'end.winTitle': 'Bravo, tout est cassé !',
    'end.loseLives': 'Plus de vies…',
    'end.loseTime': 'Le temps est écoulé…',
    'end.summary': 'Score : {{score}}',
    'end.restart': 'Rejouer (R)',
    'power.wide': 'Raquette géante !',
  },
  en: {
    title: 'Brick breaker',
    'hud.score': 'Score',
    'hud.lives': 'Lives',
    'hud.time': 'Time',
    'hint.launch': 'Press Space (or tap the screen) to launch the ball',
    'hint.move': 'Arrows or mouse to move the paddle',
    'end.winTitle': 'Great, everything is broken!',
    'end.loseLives': 'No lives left…',
    'end.loseTime': 'Time ran out…',
    'end.summary': 'Score: {{score}}',
    'end.restart': 'Play again (R)',
    'power.wide': 'Giant paddle!',
  },
};

const requested = new URLSearchParams(location.search).get('lang');
export const lang = requested === 'en' ? 'en' : 'fr';

/** Translate a key, replacing {{name}} placeholders. Falls back to French, then to the key. */
export function t(key, params = {}) {
  const text = STRINGS[lang][key] ?? STRINGS.fr[key] ?? key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(params[name] ?? ''));
}

// Tab title and document language follow the studio language.
document.title = t('title');
document.documentElement.lang = lang;
