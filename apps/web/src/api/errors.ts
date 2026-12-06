import type { ApiErrorCode } from '@game-builder/shared';

/** Error thrown by the API client. `messageKey` is a full i18n key for the child-facing text. */
export class ApiClientError extends Error {
  readonly code: ApiErrorCode;
  readonly messageKey: string;
  readonly status: number;

  constructor(code: ApiErrorCode, messageKey: string, status = 0, detail?: string) {
    super(detail ?? `${code} (${status})`);
    this.name = 'ApiClientError';
    this.code = code;
    this.messageKey = messageKey;
    this.status = status;
  }
}

export function isApiError(e: unknown): e is ApiClientError {
  return e instanceof ApiClientError;
}

/** i18n key to show for any thrown value. */
export function errorKeyOf(e: unknown): string {
  return isApiError(e) ? e.messageKey : 'errors:internal';
}
