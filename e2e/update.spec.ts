import { test, expect } from './fixtures';
import type { Page, Request } from '@playwright/test';

/**
 * Getting the site ready for an update, against a mocked API: the admin
 * closes the site and watches the games still being played count down; and
 * what everyone else sees while it is closed, or while the server is down.
 */
const API = 'http://localhost:8080';
const SHOTS = process.env.UPDATE_SHOTS;

const PROFILE = {
    santaseWins: 3, santaseLosses: 1, rank: 'SILVER', isEmailConfirmed: true, role: 'ADMIN',
    stats: {
        SANTASE: { wins: 3, losses: 1, rank: 'SILVER', placementGamesRemaining: 0 },
        TABLA: { wins: 0, losses: 0, rank: 'UNRANKED', placementGamesRemaining: 10 },
    },
};

const counts = (santase: number, tabla: number, belot: number) => ({
    playing: santase + tabla + belot,
    searching: 1,
    games: [
        { code: 'BELOT', playing: belot, searching: 0 },
        { code: 'SANTASE', playing: santase, searching: 1 },
        { code: 'TABLA', playing: tabla, searching: 0 },
    ],
});

async function signedIn(page: Page): Promise<Request[]> {
    await page.addInitScript(() => {
        localStorage.setItem('token', 'e2e-token');
        localStorage.setItem('username', 'boss');
    });
    const writes: Request[] = [];
    page.on('request', (request) => {
        if (request.method() === 'PUT') writes.push(request);
    });
    await page.route(`${API}/services`, (route) =>
        route.fulfill({ json: { services: ['SANTASE', 'TABLA', 'BELOT'] } }));
    await page.route(`${API}/user/profile`, (route) => route.fulfill({ json: PROFILE }));
    await page.route(`${API}/belot/profile`, (route) =>
        route.fulfill({ json: { games: 0, wins: 0, losses: 0, rank: 'UNRANKED', placementGamesRemaining: 10 } }));
    await page.route(`${API}/admin/services`, (route) => route.fulfill({
        json: [
            { code: 'BELOT', state: 'ON', requiredScope: 'PUBLIC' },
            { code: 'SANTASE', state: 'ON', requiredScope: 'PUBLIC' },
            { code: 'TABLA', state: 'ON', requiredScope: 'PUBLIC' },
        ],
    }));
    return writes;
}

test('closing the site asks first, then counts the games still being played down to the go-ahead', async ({ page }) => {
    const writes = await signedIn(page);
    let status: Record<string, unknown> = { stopped: false, since: null, ...counts(2, 1, 1) };
    await page.route(`${API}/admin/maintenance`, async (route) => {
        if (route.request().method() === 'PUT') {
            status = { ...status, stopped: route.request().postDataJSON().stopped, since: '2026-12-12T21:04:00Z' };
        }
        await route.fulfill({ json: status });
    });

    await page.goto('/admin/update');
    await expect(page.getByText('Сайтът е отворен.')).toBeVisible();
    await expect(page.locator('.update__number')).toHaveText('4');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/update-open.png`, fullPage: true });

    await page.getByRole('button', { name: 'Затвори сайта' }).click();
    const dialog = page.getByRole('dialog', { name: 'Затвори сайта?' });
    await expect(dialog).toBeVisible();
    expect(writes).toHaveLength(0);
    await dialog.getByRole('button', { name: 'Затвори', exact: true }).last().click();

    await expect(page.getByText(/Сайтът е затворен от/)).toBeVisible();
    expect(writes[0].postDataJSON()).toEqual({ stopped: true });
    await expect(page.locator('.update__step--now')).toContainText('Изчакай започнатите игри');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/update-waiting.png`, fullPage: true });

    // The games end; the next look finds none.
    status = { ...status, ...counts(0, 0, 0), searching: 0 };
    await expect(page.getByText('Няма започнати игри. Можеш да обновиш, после отвори сайта.')).toBeVisible({ timeout: 6000 });
    await expect(page.locator('.update__step--now')).toHaveCount(2);
    await expect(page.locator('.update__step--now').first()).toContainText('Пусни обновяването');
    await expect(page.locator('.update__step--now').last()).toContainText('Отвори сайта');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/update-ready.png`, fullPage: true });

    await page.getByRole('button', { name: 'Отвори сайта' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Отвори' }).click();
    await expect(page.getByText('Сайтът е отворен.')).toBeVisible();
    expect(writes[1].postDataJSON()).toEqual({ stopped: false });
});

const SITE_CLOSED = 'Правим профилактика на DECK.bg. Опитай отново след няколко минути.';
const HEADING = { name: 'Разбъркваме тестето' };
const BAD_GATEWAY = { status: 502, body: '<html>Bad Gateway</html>' };

/** A token the client reads the role from; the server is mocked, so it is never checked. */
function tokenFor(role: 'ROLE_USER' | 'ROLE_ADMIN'): string {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${part({ alg: 'none' })}.${part({ role, exp: 4102444800 })}.x`;
}

async function signedInAs(page: Page, role: 'ROLE_USER' | 'ROLE_ADMIN') {
    await page.addInitScript((token) => {
        localStorage.setItem('token', token);
        localStorage.setItem('username', 'petko91');
    }, tokenFor(role));
    await page.route(`${API}/services`, (route) => route.fulfill({ json: { services: ['SANTASE', 'TABLA', 'BELOT'] } }));
    await page.route(`${API}/user/profile`, (route) => route.fulfill({ json: PROFILE }));
    await page.route('**/ws-game/**', () => undefined);
}

const closeTheSite = (page: Page) =>
    page.route(`${API}/maintenance`, (route) => route.fulfill({ json: { maintenance: true } }));

test.describe('an admin closed the site', () => {
    test('everyone sees the maintenance screen, on every page, with nothing to press', async ({ page }) => {
        await closeTheSite(page);
        await page.goto('/');

        await expect(page.getByRole('heading', HEADING)).toBeVisible();
        await expect(page.getByText('DECK.bg е в профилактика. Връщаме картите на масата след няколко минути.')).toBeVisible();
        await expect(page.locator('.maint button, .maint a')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Влез' })).toHaveCount(0);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/maint-closed.png` });

        await page.goto('/rules');
        await expect(page.getByRole('heading', HEADING)).toBeVisible();
    });

    test('a signed-in player sees it too: no profile, no friends, no new game', async ({ page }) => {
        await signedInAs(page, 'ROLE_USER');
        await closeTheSite(page);
        await page.goto('/');
        await expect(page.getByRole('heading', HEADING)).toBeVisible();

        // Straight to a game's start screen: the same screen, no start button.
        await page.route(`${API}/santase/active`, (route) => route.fulfill({ status: 204 }));
        await page.goto('/play/santase');
        await expect(page.getByRole('heading', HEADING)).toBeVisible();
        await expect(page.getByRole('button', { name: 'Намери противник' })).toHaveCount(0);
    });

    test('a game being played is left alone; back on the main screen, the maintenance screen', async ({ page }) => {
        await signedInAs(page, 'ROLE_USER');
        await closeTheSite(page);
        await page.route(`${API}/santase/active`, (route) => route.fulfill({
            json: { status: 'GAME_STARTED', gameId: '0b1d6f3e-1a2b-4c3d-8e9f-001122334455' },
        }));
        await page.goto('/play/santase');

        await page.waitForTimeout(1500);
        await expect(page.getByRole('heading', HEADING)).toHaveCount(0);

        await page.goto('/');
        await expect(page.getByRole('heading', HEADING)).toBeVisible();
    });

    test('an admin never sees the screen: every page leads to the admin page, where the site is opened', async ({ page }) => {
        await signedInAs(page, 'ROLE_ADMIN');
        await closeTheSite(page);
        await page.route(`${API}/santase/active`, (route) => route.fulfill({ status: 204 }));
        await page.route(`${API}/admin/maintenance`, (route) => route.fulfill({
            json: { stopped: true, since: '2026-12-12T20:00:00Z', playing: 0, searching: 0, games: [] },
        }));
        await page.route(`${API}/admin/services`, (route) => route.fulfill({ json: [] }));

        for (const path of ['/', '/profile', '/play/santase']) {
            await page.goto(path);
            await expect(page).toHaveURL(/\/admin\/update$/);
            await expect(page.getByRole('heading', HEADING), path).toHaveCount(0);
        }
        await expect(page.getByRole('button', { name: 'Отвори сайта' })).toBeVisible();
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/maint-admin.png` });
        await expect(page.getByRole('link', { name: 'Игри', exact: true })).toBeVisible();
    });

    test('the team signs in at /admin, which the screen never points to; anyone else is turned away', async ({ page }) => {
        await closeTheSite(page);
        await page.route(`${API}/auth/login`, (route) => route.fulfill({
            status: 503, json: { status: 503, message: SITE_CLOSED },
        }));
        await page.goto('/admin');

        await page.getByLabel('Потребителско име').fill('petko91');
        await page.getByPlaceholder('••••••••').fill('secret12');
        await page.getByRole('button', { name: 'Влез' }).click();
        await expect(page.locator('.note')).toContainText(SITE_CLOSED);
    });
});

test.describe('the server is down', () => {
    test('no answer shows the same screen', async ({ page }) => {
        await page.route(`${API}/health`, (route) => route.fulfill(BAD_GATEWAY));
        await page.goto('/');

        await expect(page.getByRole('heading', HEADING)).toBeVisible();
        await expect(page.getByText(/сървър|грешка/i)).toHaveCount(0);
    });

    test('the site comes back by itself once the server answers', async ({ page }) => {
        let up = false;
        await page.route(`${API}/health`, (route) => (up ? route.fulfill({ json: { status: 'UP' } }) : route.fulfill(BAD_GATEWAY)));
        await page.goto('/');
        await expect(page.getByRole('heading', HEADING)).toBeVisible();

        up = true;
        await page.evaluate(() => window.dispatchEvent(new Event('online'))); // as the timer would, sooner
        await expect(page.getByRole('button', { name: 'Влез' })).toBeVisible();
        await expect(page.getByRole('heading', HEADING)).toHaveCount(0);
    });

    test('going down while open: the page is covered, and comes back as it was', async ({ page }) => {
        let up = true;
        await page.route(`${API}/health`, (route) => (up ? route.fulfill({ json: { status: 'UP' } }) : route.fulfill(BAD_GATEWAY)));
        await page.route(`${API}/auth/login`, (route) => route.fulfill(BAD_GATEWAY));
        await page.goto('/');
        await page.getByLabel('Потребителско име').fill('petko91');

        up = false;
        await page.getByPlaceholder('••••••••').fill('secret12');
        await page.getByRole('button', { name: 'Влез' }).click();
        // One failed request is asked about twice before the site is covered.
        await expect(page.getByRole('heading', HEADING)).toBeVisible({ timeout: 8000 });

        up = true;
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        await expect(page.getByRole('heading', HEADING)).toHaveCount(0);
        await expect(page.getByLabel('Потребителско име')).toHaveValue('petko91');
    });
});

test('asking whether the site is up and open carries no session', async ({ page }) => {
    await signedIn(page);
    const sent: Record<string, string | undefined> = {};
    page.on('request', (request) => {
        const { origin, pathname } = new URL(request.url());
        if (origin === API) sent[pathname] = request.headers().authorization;
    });
    await page.goto('/');
    await expect.poll(() => sent['/user/profile']).toBe('Bearer e2e-token');
    expect(Object.keys(sent)).toEqual(expect.arrayContaining(['/health', '/maintenance']));
    expect(sent['/health']).toBeUndefined();
    expect(sent['/maintenance']).toBeUndefined();
});
