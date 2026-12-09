// All in-game text. French is the default; the studio appends ?lang=fr|en to the iframe URL.

const STRINGS = {
  fr: {
    title: 'Labyrinthe',
    'hud.score': 'Score',
    'hud.gems': 'Gemmes',
    'hud.time': 'Temps',
    'hud.lives': 'Vies',
    'hint.keys': 'Flèches ou ZQSD pour te déplacer, trouve la sortie ! R pour recommencer',
    'hint.touch': 'Joystick pour te déplacer, trouve la sortie !',
    'toast.goalLocked': 'Ramasse toutes les gemmes d’abord !',
    'toast.goalOpen': 'Tout est ramassé ! Trouve la sortie !',
    'toast.hurt': 'Aïe, un monstre !',
    'end.winTitle': 'Bravo, tu as gagné !',
    'end.loseTitle': 'Perdu !',
    'end.loseTime': 'Le temps est écoulé…',
    'end.loseLives': 'Tu n’as plus de vies…',
    'end.summary': 'Score : {{score}}',
    'end.summaryTime': 'Score : {{score}} · Temps restant : {{time}} s',
    'end.restart': 'Rejouer',
    loading: 'Chargement…',
  },
  en: {
    title: 'Maze',
    'hud.score': 'Score',
    'hud.gems': 'Gems',
    'hud.time': 'Time',
    'hud.lives': 'Lives',
    'hint.keys': 'Arrows or WASD to move, find the way out! R to restart',
    'hint.touch': 'Joystick to move, find the way out!',
    'toast.goalLocked': 'Collect all the gems first!',
    'toast.goalOpen': 'All collected! Find the way out!',
    'toast.hurt': 'Ouch, a monster!',
    'end.winTitle': 'Well done, you won!',
    'end.loseTitle': 'Game over!',
    'end.loseTime': 'Time ran out…',
    'end.loseLives': 'You have no lives left…',
    'end.summary': 'Score: {{score}}',
    'end.summaryTime': 'Score: {{score}} · Time left: {{time}} s',
    'end.restart': 'Play again',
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

// Tab title and document language follow the studio language.
document.title = t('title');
document.documentElement.lang = lang;
