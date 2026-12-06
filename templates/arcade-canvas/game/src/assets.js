// Optional images from assets.json: "hero" (paddle skin) and "background".
// The game is fully playable without them (everything is drawn procedurally).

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

/** @returns {Promise<{paddle: HTMLImageElement|null, background: HTMLImageElement|null}>} */
export async function loadSlotImages(slots) {
  const [paddle, background] = await Promise.all([
    loadImage(slots?.hero?.url),
    loadImage(slots?.background?.url),
  ]);
  return { paddle, background };
}
