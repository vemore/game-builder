// All in-game text. French is the default; the studio appends ?lang=fr|en to the iframe URL.

const STRINGS = {
  fr: {
    title: 'Course de côté',
    'hud.score': 'Score',
    'hud.coins': 'Pièces',
    'hud.time': 'Temps',
    'hud.lives': 'Vies',
    'hud.place': 'Place',
    'hint.keys':
      'Flèche droite pour accélérer, gauche pour freiner, Espace pour sauter, R pour recommencer',
    'hint.touch': 'Flèche droite pour accélérer, bouton pour sauter',
    'count.go': 'Partez !',
    'toast.crash': 'Boum !',
    'end.winTitle': 'Bravo, tu as gagné la course !',
    'end.loseTitle': 'Perdu !',
    'end.loseTime': 'Le temps est écoulé…',
    'end.loseLives': 'Tu n’as plus de vies…',
    'end.loseRival': 'Un adversaire a passé la ligne avant toi…',
    'end.summary': 'Score : {{score}}',
    'end.summaryTime': 'Score : {{score}} · Temps restant : {{time}} s',
    'end.raceTime': 'Temps de course : {{time}} s',
    'end.restart': 'Rejouer',
    loading: 'Chargement…',
  },
  en: {
    title: 'Side race',
    'hud.score': 'Score',
    'hud.coins': 'Coins',
    'hud.time': 'Time',
    'hud.lives': 'Lives',
    'hud.place': 'Place',
    'hint.keys': 'Right arrow to speed up, left to brake, Space to jump, R to restart',
    'hint.touch': 'Right arrow to speed up, button to jump',
    'count.go': 'Go!',
    'toast.crash': 'Bang!',
    'end.winTitle': 'Well done, you won the race!',
    'end.loseTitle': 'Game over!',
    'end.loseTime': 'Time ran out…',
    'end.loseLives': 'You have no lives left…',
    'end.loseRival': 'A rival crossed the line before you…',
    'end.summary': 'Score: {{score}}',
    'end.summaryTime': 'Score: {{score}} · Time left: {{time}} s',
    'end.raceTime': 'Race time: {{time}} s',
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
