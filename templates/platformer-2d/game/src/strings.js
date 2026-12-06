// All in-game text. French is the default; the studio appends ?lang=fr|en to the iframe URL.

const STRINGS = {
  fr: {
    title: 'Jeu de plateformes',
    'hud.score': 'Score',
    'hud.coins': 'Pièces',
    'hud.time': 'Temps',
    'hud.lives': 'Vies',
    'hint.keys': 'Flèches ou ZQSD pour courir, Espace pour sauter, R pour recommencer',
    'hint.touch': 'Flèches pour courir, bouton pour sauter',
    'hint.doubleJump': 'Appuie une deuxième fois en l’air pour faire un double saut !',
    'toast.goalLocked': 'Ramasse toutes les pièces d’abord !',
    'toast.goalOpen': 'Tout est ramassé ! Va jusqu’au drapeau !',
    'toast.fell': 'Aïe, tu es tombé !',
    'toast.hurt': 'Aïe !',
    'end.winTitle': 'Bravo, tu as gagné !',
    'end.loseTitle': 'Perdu !',
    'end.loseTime': 'Le temps est écoulé…',
    'end.loseLives': 'Tu n’as plus de vies…',
    'end.summary': 'Score : {{score}}',
    'end.summaryTime': 'Score : {{score}} · Temps restant : {{time}} s',
    'end.restart': 'Rejouer',
    loading: 'Chargement…',
    'error.noCanvas': 'Ton navigateur ne peut pas afficher le jeu.',
  },
  en: {
    title: 'Platformer game',
    'hud.score': 'Score',
    'hud.coins': 'Coins',
    'hud.time': 'Time',
    'hud.lives': 'Lives',
    'hint.keys': 'Arrows or WASD to run, Space to jump, R to restart',
    'hint.touch': 'Arrows to run, button to jump',
    'hint.doubleJump': 'Press jump again in the air for a double jump!',
    'toast.goalLocked': 'Collect all the coins first!',
    'toast.goalOpen': 'All collected! Head to the flag!',
    'toast.fell': 'Ouch, you fell!',
    'toast.hurt': 'Ouch!',
    'end.winTitle': 'Well done, you won!',
    'end.loseTitle': 'Game over!',
    'end.loseTime': 'Time ran out…',
    'end.loseLives': 'You have no lives left…',
    'end.summary': 'Score: {{score}}',
    'end.summaryTime': 'Score: {{score}} · Time left: {{time}} s',
    'end.restart': 'Play again',
    loading: 'Loading…',
    'error.noCanvas': 'Your browser cannot display the game.',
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
