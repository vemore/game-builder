// All in-game text. French is the default; the studio appends ?lang=fr|en to the iframe URL.

const STRINGS = {
  fr: {
    title: 'Ton jeu est en construction',
    hint: 'Le compagnon construit ton jeu. En attendant, promène ton héros avec les flèches !',
  },
  en: {
    title: 'Your game is being built',
    hint: 'The companion is building your game. Meanwhile, walk your hero with the arrows!',
  },
};

const lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'fr';

/** Text for `key` in the current language (French fallback). */
export function s(key) {
  return STRINGS[lang][key] ?? STRINGS.fr[key] ?? key;
}
