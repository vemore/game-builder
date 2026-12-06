// Optional images from assets.json: "background" (image) and "hero" (the character who stands on
// the paddle, see gb-hero.js). The game is fully playable without them (everything is drawn
// procedurally).
import { readHero, loadHeroImages } from '/vendor/gb-hero.js';

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn('Image could not be loaded, using the default look:', url);
      resolve(null);
    };
    img.src = url;
  });
}

/** @returns {Promise<{hero: object|null, heroImages: object, background: HTMLImageElement|null}>} */
export async function loadSlotImages(slots) {
  const hero = readHero(slots);
  const [heroImages, background] = await Promise.all([
    loadHeroImages(hero),
    loadImage(slots?.background?.url),
  ]);
  return { hero: heroImages.idle ? hero : null, heroImages, background };
}
