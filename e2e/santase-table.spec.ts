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
    firstPlayerTricks: 2,
    secondPlayerTricks: 1,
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

test('santase: a trick taken lands on its pile, and is counted and heard as it does', async ({ page }) => {
    await page.addInitScript(() => {
        const heard: string[] = [];
        Object.assign(window, { heard });
        HTMLMediaElement.prototype.play = function play() {
            heard.push(this.src.replace(/.*\/(\w+)-\d\.mp3$/, '$1'));
            return Promise.resolve();
        };
    });
    const push = await atTheTable(page);
    await expect(page.getByRole('img', { name: 'Твоите взятки: 2' })).toHaveText('2');
    await expect(page.getByRole('img', { name: 'Взятки на ninja2011: 1' })).toHaveText('1');

    push({ ...TABLE, ...DOWN, trickTakenBy: 'petko91' });
    await expect(page.locator('.belot__trick')).toHaveClass(/is-piled/);
    // Not before it is there.
    await expect(page.getByRole('img', { name: 'Твоите взятки: 2' })).toBeVisible();
    await expect(page.locator('.belot__trick')).toHaveClass(/is-landed/);
    await expect(page.getByRole('img', { name: 'Твоите взятки: 3' })).toHaveText('3');
    // Put down, slid away, landed.
    expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual(['card', 'take', 'card']);

    // The server's own count follows: the same three, not a fourth.
    push({ ...TABLE, firstPlayerTricks: 3 });
    await expect(page.locator('.belot__played-card')).toHaveCount(0);
    await expect(page.locator('.santase__pile--you')).toHaveText('3');
    await expect(page.locator('.santase__pile--partner')).toHaveText('1');

    // A new deal starts with no piles.
    push({ ...TABLE, firstPlayerTricks: 0, secondPlayerTricks: 0 });
    await expect(page.locator('.santase__pile.is-empty')).toHaveCount(2);
    await expect(page.getByRole('img', { name: /взятки/i })).toHaveCount(0);
});

test('santase: a trick flies to whoever took it, not to who took the one before', async ({ page }) => {
    const push = await atTheTable(page);
    // Filmed, as painted: the page's own numbers were right while the cards on
    // the screen flew to the other pile. The piles themselves are left out of
    // the picture, so a red back where one lies is the trick arriving there.
    // It stays lying there, rather than for the frame or two a busy computer may not film.
    await page.addStyleTag({ content: `
        .santase__pile { visibility: hidden !important; }
        .belot__trick.is-landed { visibility: visible !important; }` });
    // Painted without them before the film starts, or its first frame still has them.
    await page.screenshot();
    const film = await page.context().newCDPSession(page);
    let frames: string[] = [];
    film.on('Page.screencastFrame', ({ data, sessionId }) => {
        frames.push(data);
        void film.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
    });
    await film.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 640, maxHeight: 640 });

    const landedAt: string[] = [];
    const takers = ['petko91', 'ninja2011', 'petko91'];
    for (const [i, taker] of takers.entries()) {
        push(TABLE);
        await expect(page.locator('.belot__played-card')).toHaveCount(0);
        await page.waitForTimeout(300);
        frames = [];
        push({
            ...TABLE, trickTakenBy: taker,
            playedCard: { ...DOWN.playedCard, id: `mine-${i}` },
            opponentPlayedCard: { ...DOWN.opponentPlayedCard, id: `theirs-${i}` },
        });
        await expect(page.locator('.belot__trick')).toHaveClass(/is-landed/);
        await page.waitForTimeout(120);
        landedAt.push(await page.evaluate(async (shots) => {
            const boxes = [['petko91', '.santase__pile--you'], ['ninja2011', '.santase__pile--partner']]
                .map(([who, pile]) => ({ who, box: document.querySelector(pile)!.getBoundingClientRect(), red: 0 }));
            for (const shot of shots) {
                const picture = new Image();
                picture.src = `data:image/jpeg;base64,${shot}`;
                await picture.decode();
                const canvas = document.createElement('canvas');
                canvas.width = picture.width;
                canvas.height = picture.height;
                const pen = canvas.getContext('2d')!;
                pen.drawImage(picture, 0, 0);
                const by = picture.width / innerWidth;
                boxes.forEach((place) => {
                    const { left, top, width, height } = place.box;
                    const { data } = pen.getImageData(left * by, top * by, width * by, height * by);
                    let red = 0;
                    for (let at = 0; at < data.length; at += 4) if (data[at] > 150 && data[at + 1] < 110) red += 1;
                    place.red = Math.max(place.red, red / (data.length / 4));
                });
            }
            return boxes.filter(({ red }) => red > 0.2).map(({ who }) => who).join(' and ');
        }, frames));
    }
    expect(landedAt).toEqual(takers);
});

test('santase: the last trick is counted once, though the result comes with it still out', async ({ page }) => {
    const push = await atTheTable(page);
    push({ ...TABLE, ...DOWN, trickTakenBy: 'ninja2011' });
    push({
        ...TABLE, ...DOWN, secondPlayerTricks: 2, secondPlayerResult: 4,
        trickWinnerUsername: 'ninja2011', trickFirstPlayerScore: 40, trickSecondPlayerScore: 70,
    });
    await expect(page.locator('.hand-result__body')).toBeVisible();
    await expect(page.locator('.santase__pile--partner')).toHaveText('2');
    await expect(page.locator('.belot__trick')).toHaveClass(/is-landed/);
});

test('santase: a server that counts no tricks gets the sweep and no piles', async ({ page }) => {
    const push = await atTheTable(page);
    const old = { ...TABLE, firstPlayerTricks: undefined, secondPlayerTricks: undefined };
    push(old);
    await expect(page.locator('.santase__pile')).toHaveCount(0);
    push({ ...old, ...DOWN, trickTakenBy: 'petko91' });
    await expect(page.locator('.belot__trick')).toHaveClass(/is-collected/);
    await expect(page.locator('.belot__trick')).not.toHaveClass(/is-piled/);
});

test('santase: the piles lie on nothing, on any screen', async ({ page }) => {
    const push = await atTheTable(page);
    // Six cards each and long names: the least room there is.
    push({
        ...TABLE, deck: [...TABLE.deck, card('CLUBS', 'ACE')], opponentPlayerCardsCount: 6,
        secondPlayerUsername: 'konstantin_petrov_99', firstPlayerTricks: 5, secondPlayerTricks: 4,
    });
    await expect(page.locator('.belot__held')).toHaveCount(6);
    await page.waitForTimeout(1500);
    for (const [width, height] of [[320, 568], [390, 844], [667, 375], [844, 390], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height });
        const touched = await page.evaluate(() => {
            const all = (what: string) => [...document.querySelectorAll(what)].map((el) => ({ el, box: el.getBoundingClientRect() }));
            const table = all('.belot__plate, .belot__you, .belot__score, .round-btn, .belot__held .pcard, .belot__backs .card-back, .deck-pile, .trump-slot');
            return all('.santase__pile .card-back').flatMap(({ box }) => [
                ...(box.right > innerWidth || box.bottom > innerHeight || box.top < 0 ? ['off the screen'] : []),
                ...table.filter(({ box: other }) => box.left < other.right && box.right > other.left
                    && box.top < other.bottom && box.bottom > other.top).map(({ el }) => el.className),
            ]);
        });
        expect(touched, `${width}x${height}`).toEqual([]);
    }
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
    await expect(page.locator('.cut-deck__card').first()).toBeVisible();
    push({ ...next, cutAt: 9 });
    await expect(page.locator('.santase-deal__flying').first()).toBeAttached({ timeout: 4000 });
    await expect(page.locator('.santase-deal')).toHaveCount(0, { timeout: 8000 });

    const { inTheAir, covered } = await seen();
    expect(inTheAir).toBeGreaterThan(20);
    expect(covered).toEqual([]);
});

/** Santase's deck, spread and this player's to cut; what it returns lists where it was cut. */
async function atTheCut(page: Page): Promise<{ push: (state: unknown) => void; cuts: number[]; next: object }> {
    const push = await atTheTable(page);
    const cuts: number[] = [];
    await page.route(`${API}/santase/cut**`, (route) => {
        cuts.push(route.request().postDataJSON().at);
        return route.fulfill({ json: {} });
    });
    const next = { ...TABLE, remainingCardsCount: 12, dealNumber: 3 };
    push({ ...next, awaitingCut: true });
    await expect(page.locator('button.cut-deck__card')).toHaveCount(24);
    await page.waitForTimeout(1200);
    return { push, cuts, next };
}

test('santase: the deck opens under the finger and is cut where it is let go', async ({ page }) => {
    const { cuts } = await atTheCut(page);
    const cards = page.locator('.cut-deck__card');
    const left = (i: number) => cards.nth(i).evaluate((card) => card.getBoundingClientRect().left);
    // Really pressed: nothing on the table may lie over the spread.
    const target = (await cards.nth(9).boundingBox())!;
    const y = target.y + target.height / 2;
    const step = await left(10) - await left(9);

    await page.mouse.move(target.x, y);
    await page.mouse.down();
    await expect.poll(async () => await left(9) - await left(8)).toBeGreaterThan(step + 10);
    // Slid off the deck and let go: nothing is cut, and it closes again.
    await page.mouse.move(target.x, y + 200);
    await page.mouse.up();
    await expect.poll(async () => await left(9) - await left(8)).toBeLessThan(step + 1);
    expect(cuts).toEqual([]);

    await page.mouse.move(target.x, y);
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(() => cuts).toEqual([9]);
});

test('santase: the deck is cut from the keyboard', async ({ page }) => {
    const { cuts } = await atTheCut(page);
    await page.locator('button.cut-deck__card').nth(14).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => cuts).toEqual([14]);
});

test('santase: a cut puts the bottom of the deck on top, whoever made it', async ({ page }) => {
    const { push, next } = await atTheCut(page);
    // The server's own cut, for a player who took too long.
    push({ ...next, cutAt: 9 });
    const cards = page.locator('.cut-deck__card.is-top, .cut-deck__card.is-under');
    await expect(cards).toHaveCount(24);
    // Its last frame: the deck squared, before the cards are dealt from it.
    const squared = await page.evaluate(() => {
        const deck = [...document.querySelectorAll('.cut-deck__card')];
        deck.flatMap((card) => card.getAnimations()).forEach((animation) => animation.finish());
        return deck.map((card) => ({ x: Math.round(card.getBoundingClientRect().left), z: Number(getComputedStyle(card).zIndex) }));
    });
    expect(new Set(squared.map(({ x }) => x)).size).toBe(1);
    expect(squared.map(({ z }) => z)).toEqual([
        ...Array.from({ length: 9 }, (_, i) => 16 + i),
        ...Array.from({ length: 15 }, (_, i) => 1 + i),
    ]);
    await expect(page.locator('.santase-deal__flying').first()).toBeAttached();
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
