/**
 * The server sends one address at most three emails a day, of every kind
 * together, and never two within a minute. Past either it answers 429 with
 * one of these messages and, in `details`, when the next may go. A 429 from
 * the proxy (asking too often) has no such body, so it is not mistaken for this.
 */
const EMAIL_LIMIT = 'Email limit reached.';
const EMAIL_TOO_SOON = 'Email too soon.';

export interface EmailLimit {
    /** When the next email may go. */
    at: Date;
    /** One went out under a minute ago; the day's emails are not spent. */
    soon: boolean;
}

/** The email limit this error is, if it is one; else null. */
export function emailLimitOf(error: any): EmailLimit | null {
    const response = error?.response;
    const message = response?.data?.message;
    if (response?.status !== 429 || (message !== EMAIL_LIMIT && message !== EMAIL_TOO_SOON)) return null;
    const soon = message === EMAIL_TOO_SOON;
    const at = new Date(response.data?.details?.availableAt ?? '');
    const fallback = new Date(Date.now() + (soon ? 60 : 24 * 60 * 60) * 1000);
    return { at: Number.isNaN(at.getTime()) ? fallback : at, soon };
}
