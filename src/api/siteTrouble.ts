/**
 * The signal from the API client to the site gate, kept apart from both so
 * neither imports the other.
 */
const TROUBLE = 'deck:site-trouble';

/**
 * Said by the API client when a request got no answer, a gateway error or the
 * maintenance refusal: the site may have closed or gone down since it was last
 * asked, so the gate asks again now rather than at its next tick.
 */
export function reportSiteTrouble(): void {
    window.dispatchEvent(new Event(TROUBLE));
}

export function onSiteTrouble(listener: () => void): () => void {
    window.addEventListener(TROUBLE, listener);
    return () => window.removeEventListener(TROUBLE, listener);
}
