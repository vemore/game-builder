import { sniffImage } from '../util/image';
import { decodeImage, encodePng, ImageDecodeError } from './image-decode';
import {
  assertHero,
  cutFrameImages,
  cutPixels,
  fitHero,
  SpriteUnsupportedError,
  type SpriteResult,
} from './sprite-sheet';

/**
 * Turns a downloaded picture file into hero frames (GB-002, GB-013): PNG, JPEG, GIF or WebP, found
 * by the bytes. An animated GIF is already a list of frames; every other picture is a single
 * picture or a sprite sheet (see `sprite-sheet.ts`). The pixel work lives there because
 * assets-tools loads that file with plain Node (it may only import pngjs); the decoders live here.
 *
 * Refuses (`SpriteUnsupportedError`) what is not a picture or cannot be a character: an icon
 * under 12 px, flat single-colour shapes (the letters of a font), a scene, a banner, an atlas...
 */
export function cutSprites(data: Buffer): SpriteResult {
  let images;
  try {
    images = decodeImage(data);
  } catch (err) {
    if (err instanceof ImageDecodeError) {
      throw new SpriteUnsupportedError(`not a readable picture: ${err.message}`);
    }
    throw err;
  }
  if (images.length >= 2) return assertHero(cutFrameImages(images));
  const image = images[0]!;
  const kind = sniffImage(data)?.ext;
  return assertHero(
    fitHero(cutPixels(image, () => (kind === 'png' ? data : encodePng(image)), kind === 'jpg')),
  );
}
