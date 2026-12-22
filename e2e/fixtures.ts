import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * Requests that are expected to fail when the suite runs without a backend.
 *
 * The public tier deliberately runs with nothing on :8080, so the API calls and
 * the game socket cannot connect. Those failures are the arrangement, not a
 * defect, and matching them by URL keeps the allowance narrow — a broken request
 * to the app's own origin still fails the test.
 */
const ALLOWED_URL_PARTS = [
    'localhost:8080',
    '/ws-game',
    'sockjs',
];

/**
 * Console noise that says nothing about the application.
 *
 * Kept deliberately short. Every entry here is a place the suite has agreed to
 * look away, so the list earns its length one line at a time.
 */
const ALLOWED_CONSOLE_PARTS = [
    'Download the React DevTools',
];

/** A navigation cancels whatever the old page had in flight. Not a failure. */
const ALLOWED_FAILURES = ['net::ERR_ABORTED'];

const matches = (text: string, parts: string[]): boolean =>
    parts.some((part) => text.toLowerCase().includes(part.toLowerCase()));

/**
 * The ordinary Playwright test, with the browser's own complaints treated as
 * test failures.
 *
 * This is the reason the suite exists. `vite build` strips types without
 * checking them and there is no `typescript` dependency to check them with, so
 * a type error or a reference to a binding before its declaration builds
 * perfectly and throws on load. Nothing but loading the page in a real browser
 * finds that, and nothing but watching for `pageerror` reports it.
 *
 * An uncaught exception is never allowed, whatever it says. Console errors and
 * failed requests are allowed only against the lists above.
 */
export const test = base.extend({
    page: async ({ page }, use) => {
        const problems: string[] = [];

        page.on('pageerror', (error) => {
            problems.push(`uncaught: ${error.message}`);
        });

        page.on('console', (message) => {
            if (message.type() !== 'error') return;
            const text = message.text();
            const from = message.location().url ?? '';
            if (matches(text, ALLOWED_CONSOLE_PARTS)) return;
            if (matches(text, ALLOWED_URL_PARTS) || matches(from, ALLOWED_URL_PARTS)) return;
            problems.push(`console.error: ${text}`);
        });

        page.on('requestfailed', (request) => {
            const url = request.url();
            const reason = request.failure()?.errorText ?? '';
            if (matches(url, ALLOWED_URL_PARTS)) return;
            if (matches(reason, ALLOWED_FAILURES)) return;
            problems.push(`request failed: ${url} (${reason})`);
        });

        // Every signed-in screen reads the friends list, and a test about
        // something else has no reason to know it. Answered here with nobody,
        // so such a test never reaches a real server on :8080 — whose 401 to a
        // made-up token would end the session and send the page home. A test
        // about friends routes /friends itself; its route, set later, wins.
        await page.route('http://localhost:8080/friends**', (route) => route.fulfill({
            json: { friends: [], incoming: [], outgoing: [], incomingChallenge: null, outgoingChallenge: null },
        }));

        // The app asks whether the server is up and the site open before it
        // shows anything. Both yes, unless a test about maintenance routes them.
        await page.route('http://localhost:8080/health', (route) => route.fulfill({ json: { status: 'UP' } }));
        await page.route('http://localhost:8080/maintenance', (route) => route.fulfill({ json: { maintenance: false } }));

        await use(page);

        expect(problems, 'the browser reported errors while the test ran').toEqual([]);
    },
});

export { expect };

/**
 * Watches the players' names, frame by frame, for a card lying over one.
 * Returns what it saw: how many frames had a card in the air, and whose name
 * was covered.
 */
export async function watchTheNames(page: Page): Promise<() => Promise<{ inTheAir: number; covered: string[] }>> {
    // Everything can be hit, or the cards that let a touch through would not be seen.
    await page.addStyleTag({ content: '.belot * { pointer-events: auto !important; }' });
    await page.evaluate(() => {
        const seen = { inTheAir: 0, covered: new Set<string>(), on: true };
        Object.assign(window, { seen });
        const look = () => {
            if (document.querySelector('.belot__flying, .santase-deal__flying, .santase-draw, .is-collected')) seen.inTheAir += 1;
            document.querySelectorAll<HTMLElement>('.belot__plate, .belot__you').forEach((plate) => {
                const box = plate.getBoundingClientRect();
                [0.15, 0.5, 0.85].forEach((x) => [0.25, 0.75].forEach((y) => {
                    const top = document.elementFromPoint(box.left + box.width * x, box.top + box.height * y);
                    if (top?.closest('.card-back, .pcard')) seen.covered.add(plate.textContent ?? '');
                }));
            });
            if (seen.on) requestAnimationFrame(look);
        };
        look();
    });
    return () => page.evaluate(() => {
        const { seen } = window as unknown as { seen: { inTheAir: number; covered: Set<string>; on: boolean } };
        seen.on = false;
        return { inTheAir: seen.inTheAir, covered: [...seen.covered] };
    });
}

/** The cards in your hand whose corner - what is read of a fanned card - lies under another card. */
export const coveredCorners = (page: Page): Promise<string[]> => page.evaluate(() =>
    [...document.querySelectorAll('.belot__held .pcard')].filter((card) => {
        const corner = card.querySelector('.pcard__corner')!.getBoundingClientRect();
        return !card.contains(document.elementFromPoint(corner.left + corner.width / 2, corner.top + corner.height / 2));
    }).map((card) => card.getAttribute('aria-label') ?? ''));
