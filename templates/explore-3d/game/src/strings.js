// All in-game text. French is the default; the studio appends ?lang=fr|en to the iframe URL.

const STRINGS = {
  fr: {
    title: 'Exploration 3D',
    'hud.score': 'Score',
    'hud.coins': 'Pièces',
    'hud.time': 'Temps',
    'hud.lives': 'Vies',
    'hint.character': 'Flèches ou ZQSD pour courir, Espace pour sauter, R pour recommencer',
    'hint.vehicle': 'Flèches ou ZQSD pour conduire, Espace pour sauter, R pour recommencer',
    'hint.touch': 'Joystick pour bouger, bouton pour sauter',
    'toast.goalOpen': 'Tout est ramassé ! Va au drapeau !',
    'toast.goalLocked': 'Ramasse toutes les pièces d’abord !',
    'toast.fell': 'Plouf ! Retour au départ',
    'toast.goalReach': 'Va jusqu’au drapeau !',
    'end.winTitle': 'Bravo, tu as gagné !',
    'end.scoreTitle': 'Temps écoulé !',
    'end.loseTime': 'Le temps est écoulé…',
    'end.loseLives': 'Tu n’as plus de vies…',
    'end.summary': 'Score : {{score}}',
    'end.summaryTime': 'Score : {{score}} · Temps : {{time}} s',
    'end.restart': 'Rejouer',
    'error.noWebgl': 'Ton navigateur ne peut pas afficher la 3D (WebGL).',
    loading: 'Chargement…',
  },
  en: {
    title: '3D exploration',
    'hud.score': 'Score',
    'hud.coins': 'Coins',
    'hud.time': 'Time',
    'hud.lives': 'Lives',
    'hint.character': 'Arrows or WASD to run, Space to jump, R to restart',
    'hint.vehicle': 'Arrows or WASD to drive, Space to jump, R to restart',
    'hint.touch': 'Joystick to move, button to jump',
    'toast.goalOpen': 'All collected! Head to the flag!',
    'toast.goalLocked': 'Collect all the coins first!',
    'toast.fell': 'Splash! Back to the start',
    'toast.goalReach': 'Reach the flag!',
    'end.winTitle': 'Well done, you won!',
    'end.scoreTitle': 'Time is up!',
    'end.loseTime': 'Time ran out…',
    'end.loseLives': 'You have no lives left…',
    'end.summary': 'Score: {{score}}',
    'end.summaryTime': 'Score: {{score}} · Time: {{time}} s',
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

// Tab title and document language follow the studio language.
document.title = t('title');
document.documentElement.lang = lang;
