/**
 * The server sends one address at most three emails a day, of every kind
 * together. Past that it answers 429 with this message and, in `details`, when
 * the next may go. A 429 from the proxy (asking too often) has no such body,
 * so it is not mistaken for this.
 */
const EMAIL_LIMIT = 'Email limit reached.';

/** When the next email may go, if this error is the daily email limit; else null. */
export function emailLimitOf(error: any): Date | null {
    const response = error?.response;
    if (response?.status !== 429 || response.data?.message !== EMAIL_LIMIT) return null;
    const at = new Date(response.data?.details?.availableAt ?? '');
    return Number.isNaN(at.getTime()) ? new Date(Date.now() + 24 * 60 * 60 * 1000) : at;
}
