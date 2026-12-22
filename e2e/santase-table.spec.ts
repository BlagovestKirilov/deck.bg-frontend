import { test, expect, coveredCorners, watchTheNames } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * The santase table, drawn from states sent the way the server sends them:
 * who took a trick is to be seen at once, and a closed deck is not a deck
 * that has run out.
 */
const API = 'http://localhost:8080';
const GAME = '0b1d6f3e-1a2b-4c3d-8e9f-001122334455';
const card = (suit: string, rank: string) => ({ id: `${suit}-${rank}`, suit, rank, points: 0, isPlayable: true });

const TABLE = {
    gameId: GAME,
    firstPlayerUsername: 'petko91',
    secondPlayerUsername: 'ninja2011',
    firstPlayerResult: 5,
    secondPlayerResult: 3,
    isOnTurn: true,
    deck: [card('SPADES', 'ACE'), card('SPADES', 'NINE'), card('HEARTS', 'KING'), card('HEARTS', 'QUEEN'), card('CLUBS', 'JACK')],
    trumpCard: card('HEARTS', 'JACK'),
    remainingCardsCount: 8,
    isClosed: false,
    opponentPlayerCardsCount: 5,
    dealNumber: 2,
    nextMoveTimeInSeconds: 33,
    starting: false,
};
const DOWN = { playedCard: card('DIAMONDS', 'ACE'), opponentPlayedCard: card('DIAMONDS', 'TEN') };

/** Opens the table on TABLE; what it returns sends it another state. */
async function atTheTable(page: Page): Promise<(state: unknown) => void> {
    await page.addInitScript(() => {
        localStorage.setItem('token', 'e2e-token');
        localStorage.setItem('username', 'petko91');
    });
    await page.route(`${API}/services`, (route) => route.fulfill({ json: { services: ['SANTASE'] } }));
    // Asked for once a game is over, to see whether the rank moved.
    await page.route(`${API}/user/profile`, (route) => route.fulfill({
        json: { santaseWins: 3, santaseLosses: 2, rank: 'SILVER', isEmailConfirmed: true, role: 'USER', language: 'bg' },
    }));
    await page.route(`${API}/santase/**`, (route) => route.fulfill({ json: {} }));
    await page.route(`${API}/santase/active`, (route) => route.fulfill({ json: { status: 'GAME_STARTED', gameId: GAME } }));
    await page.route(`${API}/santase/state**`, (route) => route.fulfill({ json: TABLE }));
    await page.route('**/ws-game/info**', (route) => route.fulfill({
        json: { websocket: true, origins: ['*:*'], cookie_needed: false, entropy: 1 },
    }));
    let push: ((state: unknown) => void) | null = null;
    await page.routeWebSocket(/ws-game/, (socket) => {
        socket.send('o');
        socket.onMessage((message) => {
            (JSON.parse(String(message)) as string[]).forEach((frame) => {
                if (frame.startsWith('CONNECT')) {
                    socket.send(`a${JSON.stringify(['CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0'])}`);
                }
                const topic = /destination:(\/topic\/game\/.*)/.exec(frame)?.[1];
                if (!frame.startsWith('SUBSCRIBE') || !topic?.includes(GAME)) return;
                const id = /id:(.*)/.exec(frame)![1];
                push = (state) => socket.send(`a${JSON.stringify([
                    `MESSAGE\nsubscription:${id}\nmessage-id:1\ndestination:${topic}\n\n${JSON.stringify(state)}\0`,
                ])}`);
            });
        });
    });
    await page.goto('/play/santase');
    await expect.poll(() => push !== null).toBe(true);
    push!(TABLE);
    await expect(page.locator('.belot__held')).toHaveCount(5);
    return push!;
}

test('santase: a trick rings the winning card and is swept to who took it', async ({ page }) => {
    const push = await atTheTable(page);

    push({ ...TABLE, ...DOWN, trickTakenBy: 'petko91' });
    await expect(page.locator('.belot__played-card')).toHaveCount(2);
    await expect(page.locator('.belot__played-card.is-taken').getByRole('img')).toHaveAttribute('aria-label', /Асо каро/i);
    await expect(page.locator('.belot__trick')).toHaveClass(/belot__trick--to-you/);
    await expect(page.locator('.belot__you')).toHaveClass(/is-taking/);

    // The deal's result comes with the same cards and no taker: the pile
    // stays swept, and the score on the plate waits for the result to be seen.
    push({
        ...TABLE, ...DOWN, firstPlayerResult: 7,
        trickWinnerUsername: 'petko91', trickFirstPlayerScore: 70, trickSecondPlayerScore: 40,
    });
    const result = page.locator('.hand-result__body');
    await expect(result).toContainText('70');
    await expect(page.locator('.belot__trick')).toHaveClass(/belot__trick--to-you/);
    const mine = page.locator('.santase__score .belot__points').first();
    await expect(mine).toHaveText('5');
    await expect(result).toHaveCount(0, { timeout: 5000 });
    await expect(mine).toHaveText('7');
});

test('santase: a trick lost is swept to the opponent', async ({ page }) => {
    const push = await atTheTable(page);
    push({ ...TABLE, ...DOWN, trickTakenBy: 'ninja2011' });
    await expect(page.locator('.belot__trick')).toHaveClass(/belot__trick--to-partner/);
    await expect(page.locator('.belot__seat--partner')).toHaveClass(/is-taking/);
});

test('santase: a closed deck stays on the table, its trump face down', async ({ page }) => {
    const push = await atTheTable(page);
    await expect(page.getByRole('img', { name: /^Коз:/ })).toBeVisible();

    push({ ...TABLE, isClosed: true });
    await expect(page.locator('.deck-pile')).toBeVisible();
    await expect(page.getByRole('img', { name: /^Затворено тесте/ })).toBeVisible();
    // What the trump is stays in sight, on the deck itself.
    await expect(page.locator('.deck-pile')).toContainText('♥');

    push({ ...TABLE, remainingCardsCount: 0 });
    await expect(page.locator('.deck-pile')).toHaveCount(0);
    await expect(page.locator('.santase__trump-mark')).toBeVisible();
});

test('santase: no card ever lies over a name - dealt, drawn or swept', async ({ page }) => {
    const push = await atTheTable(page);
    const seen = await watchTheNames(page);

    push({ ...TABLE, ...DOWN, trickTakenBy: 'ninja2011' });
    push({ ...TABLE, deck: [...TABLE.deck, card('CLUBS', 'ACE')], opponentPlayerCardsCount: 6, remainingCardsCount: 6 });
    await expect(page.locator('.santase-draw').first()).toBeAttached({ timeout: 4000 });
    await expect(page.locator('.belot__held')).toHaveCount(6);

    const next = { ...TABLE, deck: [...TABLE.deck, card('CLUBS', 'ACE')], opponentPlayerCardsCount: 6, remainingCardsCount: 12, dealNumber: 3 };
    push({ ...next, awaitingCut: true });
    await expect(page.locator('.santase-deal__spread').first()).toBeVisible();
    push({ ...next, cutAt: 9 });
    await expect(page.locator('.santase-deal__flying').first()).toBeAttached({ timeout: 4000 });
    await expect(page.locator('.santase-deal')).toHaveCount(0, { timeout: 8000 });

    const { inTheAir, covered } = await seen();
    expect(inTheAir).toBeGreaterThan(20);
    expect(covered).toEqual([]);
});

test('santase: the deck is cut by touching it', async ({ page }) => {
    const push = await atTheTable(page);
    let cut: unknown = null;
    await page.route(`${API}/santase/cut**`, (route) => {
        cut = route.request().postData() ?? route.request().url();
        return route.fulfill({ json: {} });
    });
    push({ ...TABLE, remainingCardsCount: 12, dealNumber: 3, awaitingCut: true });
    await page.waitForTimeout(1200);
    // Really clicked: nothing on the table may lie over the spread.
    await page.locator('button.santase-deal__spread').nth(23).click();
    await expect.poll(() => cut).not.toBeNull();
});

test('santase: a card pointed at or touched does not cover the next one', async ({ page }) => {
    await atTheTable(page);
    // The deal's turn has to be over: a card on its edge covers nothing.
    await page.waitForTimeout(1500);
    const beside = page.locator('.belot__held').nth(3).locator('.pcard');
    const box = (await beside.boundingBox())!;
    await page.mouse.move(box.x + 14, box.y + 40);
    expect(await coveredCorners(page)).toEqual([]);

    // As a card let go of keeps the focus.
    await beside.evaluate((card: HTMLElement) => card.focus({ focusVisible: false } as FocusOptions));
    expect(await coveredCorners(page)).toEqual([]);
});

for (const [winner, verdict, plate] of [
    ['petko91', 'Победа!', 'game-result--won'],
    ['ninja2011', 'Загуба', 'game-result--lost'],
] as const) {
    test(`santase: the game ends on belot's plate - ${plate}`, async ({ page }) => {
        const push = await atTheTable(page);
        push({
            ...TABLE, deck: [], opponentPlayerCardsCount: 0, remainingCardsCount: 0, isOnTurn: false,
            firstPlayerResult: 11, secondPlayerResult: 4, winnerUsername: winner,
        });
        const result = page.getByRole('dialog', { name: verdict });
        await expect(result).toBeVisible({ timeout: 8000 });
        await expect(result).toHaveClass(new RegExp(plate));
        await expect(result.locator('.game-result__points')).toHaveText(['11', '4']);
        await expect(result).toContainText('ninja2011');
        await result.getByRole('button', { name: 'Към начало' }).click();
        await expect(result).toHaveCount(0);
    });
}
