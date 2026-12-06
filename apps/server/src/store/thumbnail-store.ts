import { existsSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ProjectIdSchema, THUMBNAIL_MAX_BYTES } from '@game-builder/shared';
import { HttpError } from '../errors';

const DATA_URL = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * Home thumbnails (GB-001): one JPEG per project, kept in `<state>/thumbnails/<id>.jpg`, outside the
 * game repository so that replacing it never creates a step in the history.
 */
export class ThumbnailStore {
  readonly dir: string;

  constructor(stateDir: string) {
    this.dir = join(stateDir, 'thumbnails');
  }

  fileName(id: string): string {
    if (!ProjectIdSchema.safeParse(id).success) throw new HttpError('not_found', 'invalid id');
    return `${id}.jpg`;
  }

  has(id: string): boolean {
    return existsSync(join(this.dir, this.fileName(id)));
  }

  /** Validate a `data:image/jpeg;base64,...` URL (real JPEG, small enough) and store it. */
  async save(id: string, dataUrl: string): Promise<number> {
    const name = this.fileName(id);
    const match = DATA_URL.exec(dataUrl);
    if (!match) throw new HttpError('invalid_request', 'a base64 JPEG data URL is expected');
    const data = Buffer.from(match[1]!, 'base64');
    if (data.length > THUMBNAIL_MAX_BYTES)
      throw new HttpError('invalid_request', 'thumbnail too large');
    // JPEG magic bytes: never store arbitrary data under an image name.
    if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff)
      throw new HttpError('invalid_request', 'not a JPEG picture');
    await mkdir(this.dir, { recursive: true });
    const tmp = join(this.dir, `${name}.${process.pid}.tmp`);
    await writeFile(tmp, data);
    await rename(tmp, join(this.dir, name));
    return data.length;
  }

  async delete(id: string): Promise<void> {
    await rm(join(this.dir, this.fileName(id)), { force: true });
  }
}
