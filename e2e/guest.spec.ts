import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Playing as a guest, against a mocked API: in from the sign-in screen with no
 * name, the three games against the computer and nothing of an account, and
 * the way on to registering.
 */
const API = 'http://localhost:8080';

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const TOKEN = `${part({ alg: 'HS256' })}.${part({ sub: 'Гост4821', role: 'ROLE_GUEST', typ: 'ACCESS' })}.sig`;

/** Every API path the page asked for, so a test can say what a guest never asks. */
async function mockApi(page: Page): Promise<string[]> {
    const asked: string[] = [];
    await page.route(`${API}/**`, (route) => {
        const url = new URL(route.request().url());
        asked.push(`${route.request().method()} ${url.pathname}${url.search}`);
        if (url.pathname === '/health') return route.fulfill({ json: { status: 'UP' } });
        if (url.pathname === '/maintenance') return route.fulfill({ json: { maintenance: false } });
        if (url.pathname === '/services') return route.fulfill({ json: { services: ['SANTASE', 'TABLA', 'BELOT'] } });
        if (url.pathname === '/auth/guest') {
            return route.fulfill({ json: { status: 'SUCCESS', token: TOKEN, refreshToken: 'refresh', username: 'Гост4821' } });
        }
        if (/^\/(user|friends|admin)\b|^\/belot\/profile$/.test(url.pathname)) return route.fulfill({ status: 403, json: {} });
        if (url.pathname.endsWith('/search-bot')) return route.fulfill({ status: 200, json: {} });
        return route.fulfill({ status: 204 });
    });
    return asked;
}

test.describe('guest play', () => {
    test('from the sign-in screen to the games, against the computer only', async ({ page }) => {
        const asked = await mockApi(page);
        await page.goto('/');

        await page.getByRole('button', { name: 'Играй като гост' }).click();
        await expect(page.getByRole('heading', { name: 'Избери игра' })).toBeVisible();
        await expect(page.getByText('Играеш като гост')).toBeVisible();

        expect(asked).toContain('POST /auth/guest');

        await expect(page.getByRole('button', { name: /Белот/ })).toBeVisible();
        await expect(page.getByRole('button', { name: /Сантасе/ })).toBeVisible();
        await expect(page.getByRole('button', { name: /Табла/ })).toBeVisible();
        await expect(page.getByText('Срещу компютъра').first()).toBeVisible();

        // Nothing of an account is asked for: no profile, no record, no friends.
        expect(asked.filter((line) => /\/(user|friends|admin)\b|belot\/profile/.test(line))).toEqual([]);

        // The menu has only the way to an account and the way out.
        await page.getByRole('button', { name: /Гост4821/ }).click();
        await expect(page.getByRole('menuitem')).toHaveText([/Регистрирай се/, /Изход/]);
    });

    test('a game starts against the computer, never a search', async ({ page }) => {
        const asked = await mockApi(page);
        await page.addInitScript((token) => {
            localStorage.setItem('token', token);
            localStorage.setItem('refreshToken', 'refresh');
            localStorage.setItem('username', 'Гост4821');
        }, TOKEN);
        await page.goto('/play/tabla');

        await expect(page.getByRole('button', { name: /Търси/ })).toHaveCount(0);
        // A new guest is not asked to register before a game.
        await expect(page.getByText('Искаш срещу хора?')).toHaveCount(0);
        await page.getByRole('button', { name: 'Играй срещу компютъра' }).click();

        // The game is asked for once the socket is up, which needs a server;
        // what can be seen here is that nobody is being searched for.
        await page.waitForTimeout(1000);
        expect(asked.filter((line) => /^POST \/tabla\/search(\?|$)/.test(line))).toEqual([]);
        await expect(page.getByText(/Търсим/)).toHaveCount(0);
    });

    /** A guest who has played: `games` finished, `wins` of them won. */
    async function seedGuest(page: Page, games: number, wins: number) {
        await page.addInitScript(([token, played, won]) => {
            if (!sessionStorage.getItem('seeded')) {
                localStorage.setItem('token', token as string);
                localStorage.setItem('username', 'Гост4821');
                localStorage.setItem('guestTally', JSON.stringify({ username: 'Гост4821', games: played, wins: won, counted: [] }));
                sessionStorage.setItem('seeded', '1');
            }
        }, [TOKEN, games, wins] as const);
    }

    test('no invitation before the first win or the third game', async ({ page }) => {
        await mockApi(page);
        await seedGuest(page, 2, 0);
        await page.goto('/');

        await expect(page.getByRole('heading', { name: 'Избери игра' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Регистрация' })).toHaveCount(0);
        // The way to an account is still in the menu.
        await page.getByRole('button', { name: /Гост4821/ }).click();
        await expect(page.getByRole('menuitem', { name: /Регистрирай се/ })).toBeVisible();
    });

    test('after the first win the invitation names it', async ({ page }) => {
        await mockApi(page);
        await seedGuest(page, 1, 1);
        await page.goto('/');

        await expect(page.getByText('Една победа срещу компютъра досега.', { exact: false })).toBeVisible();
    });

    test('after the third game, won or not, it is asked too', async ({ page }) => {
        await mockApi(page);
        await seedGuest(page, 3, 0);
        await page.goto('/');

        await expect(page.getByText('3 изиграни игри срещу компютъра.', { exact: false })).toBeVisible();
    });

    test('registering ends the guest and opens the registration card', async ({ page }) => {
        await mockApi(page);
        await seedGuest(page, 3, 1);
        await page.goto('/');

        await page.getByRole('button', { name: 'Регистрация' }).click();
        await expect(page.getByRole('heading', { name: 'Нов профил' })).toBeVisible();
        expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();
        // The guest's tally goes with the guest.
        expect(await page.evaluate(() => localStorage.getItem('guestTally'))).toBeNull();
    });
});
