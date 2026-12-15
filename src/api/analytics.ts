/**
 * Umami (cloud.umami.is): counts visits and a few funnel steps, with no
 * cookies and nothing that names a person, so the site needs no consent
 * banner. Loaded only by the production build served at deck.bg - never in
 * dev, in the e2e runs on localhost, or in the Capacitor shell, whose page
 * lives on localhost too.
 *
 * Events are funnel steps only - never a card, a move or a die: the free plan
 * counts 100K events a month, page views included.
 */

/** deck.bg's website in Umami. Public: it is written into every page. */
const UMAMI_WEBSITE_ID = '673acfae-5a4f-4c4e-822d-3a87937ebc2d';
const UMAMI_SCRIPT = 'https://cloud.umami.is/script.js';
const SITE_HOST = 'deck.bg';

type EventData = Record<string, string | number | boolean>;

declare global {
    interface Window {
        umami?: { track: (event: string, data?: EventData) => void };
    }
}

export type AnalyticsGame = 'santase' | 'tabla' | 'belot';

export type AnalyticsEvent =
    | 'guest_start'
    | 'register'
    | 'search'
    | 'bot_game'
    | 'challenge_sent'
    | 'table_invite';

/** Adds the Umami script once, if this is the live site. */
export function initAnalytics(): void {
    if (!import.meta.env.PROD || window.location.hostname !== SITE_HOST) return;
    if (document.querySelector(`script[src="${UMAMI_SCRIPT}"]`)) return;

    const script = document.createElement('script');
    script.defer = true;
    script.src = UMAMI_SCRIPT;
    script.dataset.websiteId = UMAMI_WEBSITE_ID;
    script.dataset.domains = SITE_HOST;
    // Links in emails carry tokens in the query (?token=...): never send them.
    script.dataset.excludeSearch = 'true';
    script.dataset.excludeHash = 'true';
    document.head.appendChild(script);
}

/** Records a funnel step. Does nothing where the script is not loaded. */
export function track(event: AnalyticsEvent, data?: EventData): void {
    try {
        window.umami?.track(event, data);
    } catch {
        // Counting must never break the page.
    }
}
