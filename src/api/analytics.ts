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

/** What Umami sends: only the two addresses are touched here. */
type UmamiPayload = Record<string, unknown> & { url?: unknown; referrer?: unknown };

declare global {
    interface Window {
        umami?: { track: (event: string, data?: EventData) => void };
        deckUmamiBeforeSend?: (type: string, payload: UmamiPayload) => UmamiPayload;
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
    script.dataset.excludeHash = 'true';
    window[BEFORE_SEND] = onlyCampaignTags;
    script.dataset.beforeSend = BEFORE_SEND;
    document.head.appendChild(script);
}

/** The global Umami calls before every send, named by `data-before-send`. */
const BEFORE_SEND = 'deckUmamiBeforeSend';

/**
 * Umami's hook: what it is about to send, returned with the page and the
 * page before it (`url`, `referrer`) cut down to their campaign tags. Links in
 * emails carry tokens in the query (`/reset-password?token=...`), and moving
 * on inside the site makes that page the referrer of the next, so both are
 * cleaned. Only `utm_*` is kept - a query added later stays out unless it is
 * named here.
 */
function onlyCampaignTags(_type: string, payload: UmamiPayload): UmamiPayload {
    return {
        ...payload,
        url: keepCampaignTags(payload.url),
        referrer: keepCampaignTags(payload.referrer),
    };
}

export function keepCampaignTags<T>(value: T): T {
    if (typeof value !== 'string' || !value.includes('?')) return value;
    try {
        const absolute = /^[a-z][a-z0-9+.-]*:/i.test(value);
        const url = new URL(value, 'https://' + SITE_HOST);
        for (const key of [...url.searchParams.keys()]) {
            if (!key.toLowerCase().startsWith('utm_')) url.searchParams.delete(key);
        }
        url.hash = '';
        return (absolute ? url.href : url.pathname + url.search) as T;
    } catch {
        // Not a URL after all: send no query rather than the wrong one.
        return value.split('?')[0] as T;
    }
}

/** Records a funnel step. Does nothing where the script is not loaded. */
export function track(event: AnalyticsEvent, data?: EventData): void {
    try {
        window.umami?.track(event, data);
    } catch {
        // Counting must never break the page.
    }
}
