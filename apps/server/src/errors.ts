import type { ApiError, ApiErrorCode } from '@game-builder/shared';

const STATUS: Record<ApiErrorCode, number> = {
  not_found: 404,
  invalid_request: 400,
  conflict: 409,
  busy: 409,
  quota_paused: 503,
  upload_rejected: 400,
  online_unavailable: 503,
  download_limit: 429,
  internal: 500,
};

/** Error with an API error code; rendered as `{ error: { code, messageKey, detail } }`. */
export class HttpError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly messageKey: string;

  constructor(
    code: ApiErrorCode,
    detail?: string,
    options: { status?: number; messageKey?: string } = {},
  ) {
    super(detail ?? code);
    this.code = code;
    this.status = options.status ?? STATUS[code];
    this.messageKey = options.messageKey ?? `errors:${code}`;
  }

  toBody(): ApiError {
    return { error: { code: this.code, messageKey: this.messageKey, detail: this.message } };
  }
}

export const notFound = (detail?: string) => new HttpError('not_found', detail);
export const invalid = (detail?: string) => new HttpError('invalid_request', detail);
export const conflict = (detail?: string) => new HttpError('conflict', detail);
/** The project has no game yet (wizard not finished): 404 with a dedicated message. */
export const notGenerated = () =>
  new HttpError('not_found', 'game not generated yet', { messageKey: 'errors:not_generated' });
