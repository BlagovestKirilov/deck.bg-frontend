import { test, expect } from './fixtures';

/** Shaped like a real one so the page takes the same path a user would. */
const TOKEN = '11111111-2222-3333-4444-555555555555';

/**
 * Every screen reachable without signing in.
 *
 * No backend is required: the pages that call the API are asserted on what they
 * do when the call fails, which is itself a path worth holding still. The
 * visible-element assertions mostly prove the screen mounted rather than
 * rendering an empty shell — the console guard in the fixture is what actually
 * catches the bugs.
 */
test.describe('public screens load without throwing', () => {
    test('login', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByLabel(/Потребителско име/)).toBeVisible();
    });

    test('privacy policy', async ({ page }) => {
        await page.goto('/privacy');
        await expect(
            page.getByRole('heading', { name: 'Политика за поверителност', level: 1 }),
        ).toBeVisible();
    });

    test('account deletion information', async ({ page }) => {
        await page.goto('/delete-account');
        await expect(
            page.getByRole('heading', { name: 'Изтриване на акаунт', level: 1 }),
        ).toBeVisible();
    });

    test('email confirmed', async ({ page }) => {
        await page.goto('/confirmation-success');
        await expect(
            page.getByRole('heading', { name: 'Имейлът е потвърден', level: 1 }),
        ).toBeVisible();
    });

    test('invalid link', async ({ page }) => {
        await page.goto('/invalid');
        await expect(
            page.getByRole('heading', { name: 'Невалиден линк', level: 1 }),
        ).toBeVisible();
    });

    test('account deleted', async ({ page }) => {
        await page.goto('/deletion-success');
        await expect(
            page.getByRole('heading', { name: 'Акаунтът е изтрит!', level: 1 }),
        ).toBeVisible();
    });

    /**
     * The deletion prompt renders, and that is all this test does.
     *
     * The button is asserted visible and never pressed. Deleting used to happen
     * on the email link itself, as a GET, which is why the prompt exists at all;
     * a test that clicked it would delete a real account the moment anyone ran
     * the suite against a live backend.
     */
    test('deletion prompt renders but is not confirmed', async ({ page }) => {
        await page.goto(`/confirm-deletion?token=${TOKEN}`);
        await expect(
            page.getByRole('heading', { name: 'Изтриване на акаунт', level: 1 }),
        ).toBeVisible();
        await expect(page.getByRole('button', { name: 'Изтрий акаунта' })).toBeVisible();
    });

    test('deletion link without a token is refused', async ({ page }) => {
        await page.goto('/confirm-deletion');
        await expect(page).toHaveURL(/\/invalid$/);
    });

    /**
     * The reset page validates its token against the API before showing the
     * form. A link the server turns down fails shut — onto the invalid-link
     * screen rather than a usable password form. (No answer at all is the
     * server being down, which says so instead: the link may be fine.)
     */
    test('reset password fails shut when the link cannot be validated', async ({ page }) => {
        await page.route('http://localhost:8080/auth/forgot-password/verify**', (route) =>
            route.fulfill({ status: 400, json: { status: 400, message: 'invalid' } }));
        await page.goto(`/reset-password?token=${TOKEN}`);
        await expect(page).toHaveURL(/\/invalid$/);
    });

    test('unknown route', async ({ page }) => {
        await page.goto('/no-such-page');
        await expect(
            page.getByRole('heading', { name: 'Страницата не е намерена', level: 1 }),
        ).toBeVisible();
    });
});

test.describe('language', () => {
    /**
     * Bulgarian unless the visitor picks English; the pick switches the page at
     * once, survives a reload, and goes with a registration.
     */
    test('the sign-in screen switches to English and stays there', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('heading', { name: 'Вход', level: 2 })).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('lang', 'bg');

        await page.getByRole('button', { name: 'English' }).click();
        await expect(page.getByRole('heading', { name: 'Sign in', level: 2 })).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');

        await page.reload();
        await expect(page.getByRole('heading', { name: 'Sign in', level: 2 })).toBeVisible();
        await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
    });

    test('a registration carries the language it was made in', async ({ page }) => {
        let sent: unknown = null;
        await page.route('http://localhost:8080/auth/register', async (route) => {
            sent = route.request().postDataJSON();
            await route.fulfill({ json: { status: 'OK', message: 'ok' } });
        });
        await page.goto('/');
        await page.getByRole('button', { name: 'English' }).click();
        await page.getByRole('button', { name: 'Create profile' }).click();
        await page.getByLabel('Username').fill('petko91');
        await page.getByLabel('Email').fill('petko@example.com');
        await page.getByLabel(/^Password/).fill('secret12');
        await page.getByLabel('Repeat the password').fill('secret12');
        await page.getByRole('button', { name: 'Create profile' }).click();
        await expect.poll(() => sent).toMatchObject({ username: 'petko91', language: 'en' });
    });
});
