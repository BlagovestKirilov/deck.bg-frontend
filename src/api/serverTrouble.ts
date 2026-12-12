/**
 * Said when the server gives no answer, or a broken one - the same words as a
 * planned update. A player is never told something is wrong; to them the site
 * is being looked after, and back in a few minutes.
 */
export const SERVER_DOWN = 'Правим профилактика на DECK.bg. Опитай отново след няколко минути.';

/**
 * What to tell the player when a request failed because of the server rather
 * than what they typed: no answer at all (the server is down, or the
 * connection is), a 5xx from the proxy in front of it, or a 503 because the
 * site is closed for an update - that one carries its own sentence.
 *
 * Null for every other failure, which the screen explains in its own terms.
 * Without this a sign-in during an outage read "wrong username or password".
 */
export function troubleOf(error: unknown): string | null {
    const response = (error as { response?: { status: number; data?: { message?: unknown } } })?.response;
    if (!response) return SERVER_DOWN;
    if (response.status === 503 && typeof response.data?.message === 'string') return response.data.message;
    if (response.status >= 500) return SERVER_DOWN;
    return null;
}
