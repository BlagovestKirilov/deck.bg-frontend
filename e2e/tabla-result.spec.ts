import { test, expect } from './fixtures';

/** The end of a tabla game: the same dark plate belot and santase end on. */
const API = 'http://localhost:8080';
const GAME = '0b1d6f3e-1a2b-4c3d-8e9f-001122334466';

const points = Array<number>(24).fill(0);
points[0] = 3;
points[5] = -2;

const OVER = {
    gameId: GAME,
    gameType: 'TABLA',
    firstPlayerUsername: 'petko91',
    secondPlayerUsername: 'ninja2011',
    mySide: 'WHITE',
    points,
    myBar: 0,
    opponentBar: 0,
    myOff: 12,
    opponentOff: 13,
    myPipCount: 3,
    opponentPipCount: 12,
    isOnTurn: false,
    remainingDice: [],
    maxDiceUsable: 0,
    usedDiceCount: 0,
    mustConfirm: false,
    noMovesAvailable: false,
    openingPhase: false,
    legalHops: [],
    comboHops: [],
    pendingHops: [],
    inactivityCount: 0,
    starting: false,
};

for (const [name, ending, verdict, line, plate] of [
    ['won', { winnerUsername: 'petko91' }, 'Победа!', 'Победихте ninja2011', 'game-result--won'],
    ['lost', { winnerUsername: 'ninja2011' }, 'Загуба', 'Загубихте от ninja2011', 'game-result--lost'],
    ['given up by the opponent', { winnerUsername: 'petko91', surrenderPlayerUsername: 'ninja2011' },
        'Победа!', 'ninja2011 се предаде!', 'game-result--won'],
] as const) {
    test(`tabla: a game ${name} ends on belot's plate`, async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('token', 'e2e-token');
            localStorage.setItem('username', 'petko91');
        });
        await page.route(`${API}/services`, (route) => route.fulfill({ json: { services: ['TABLA'] } }));
        await page.route(`${API}/tabla/**`, (route) => route.fulfill({ json: {} }));
        await page.route(`${API}/tabla/active`, (route) => route.fulfill({ json: { status: 'GAME_STARTED', gameId: GAME } }));
        await page.route('**/ws-game/info**', (route) => route.fulfill({
            json: { websocket: true, origins: ['*:*'], cookie_needed: false, entropy: 1 },
        }));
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
                    socket.send(`a${JSON.stringify([
                        `MESSAGE\nsubscription:${id}\nmessage-id:1\ndestination:${topic}\n\n${JSON.stringify({ ...OVER, ...ending })}\0`,
                    ])}`);
                });
            });
        });
        await page.goto('/play/tabla');

        const result = page.getByRole('dialog', { name: verdict });
        await expect(result).toBeVisible({ timeout: 10_000 });
        await expect(result).toHaveClass(new RegExp(plate));
        await expect(result).toContainText(line);
        // Set in belot's own narrow face, though tabla's table is not belot's.
        await expect(result.getByRole('heading')).toHaveCSS('font-family', /Sofia Sans Extra Condensed/);
        await result.getByRole('button', { name: 'Към начало' }).click();
        await expect(result).toHaveCount(0);
    });
}

for (const [name, onTurn, winner, verdict] of [
    ['yours', true, 'petko91', 'Победа!'],
    ['the opponent\'s', false, 'ninja2011', 'Загуба'],
] as const) {
    test(`tabla: the last checker off, ${name}, is seen going and ends the game by itself`, async ({ page }) => {
        const last = { from: 1, to: 0, die: 6, isHit: false, isBearOff: true, isEntry: false };
        const board = Array<number>(24).fill(0);
        board[onTurn ? 23 : 0] = onTurn ? -2 : 2;
        const before = [...board];
        before[onTurn ? 0 : 23] = onTurn ? 1 : -1;
        const table = {
            ...OVER, isOnTurn: onTurn, myOff: onTurn ? 14 : 13, opponentOff: onTurn ? 13 : 14, nextMoveTimeInSeconds: 25,
            points: before, die1: 6, die2: 5, remainingDice: [6, 5], maxDiceUsable: 1, legalHops: onTurn ? [last] : [],
        };
        const won = {
            ...OVER, isOnTurn: onTurn, points: board, myOff: onTurn ? 15 : 13, opponentOff: onTurn ? 13 : 15,
            pendingHops: [last], usedDiceCount: 1, winnerUsername: winner,
        };
        let push: (state: object) => void = () => undefined;
        const asked: string[] = [];
        page.on('request', (request) => asked.push(new URL(request.url()).pathname));
        await page.addInitScript(() => {
            localStorage.setItem('token', 'e2e-token');
            localStorage.setItem('username', 'petko91');
            // Every checker flown off the board leaves its mark: it is gone again in a moment.
            new MutationObserver((changes) => changes.forEach(({ addedNodes }) => addedNodes.forEach((node) => {
                if (node.parentElement === document.body && (node as Element).classList?.contains('checker')) {
                    document.documentElement.dataset.flown = String(!!document.querySelector('[role=dialog]'));
                    document.documentElement.dataset.offered = [...document.querySelectorAll('.tabla-actions button, .clock-slot .clock-chip')]
                        .map((each) => each.textContent).join();
                }
            }))).observe(document, { childList: true, subtree: true });
        });
        await page.route(`${API}/services`, (route) => route.fulfill({ json: { services: ['TABLA'] } }));
        await page.route(`${API}/tabla/**`, (route) => route.fulfill({ json: {} }));
        await page.route(`${API}/tabla/move`, (route) => {
            push(won);
            return route.fulfill({ json: {} });
        });
        await page.route(`${API}/tabla/active`, (route) => route.fulfill({ json: { status: 'GAME_STARTED', gameId: GAME } }));
        await page.route('**/ws-game/info**', (route) => route.fulfill({
            json: { websocket: true, origins: ['*:*'], cookie_needed: false, entropy: 1 },
        }));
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
                    push(table);
                });
            });
        });
        await page.goto('/play/tabla');
        await expect(page.locator('.tabla-off').first()).toBeVisible({ timeout: 10_000 });

        if (onTurn) await page.locator('.tabla-off').first().click();
        else push(won);

        await expect(page.getByRole('dialog', { name: verdict })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.dataset.flown), 'flown off before the result').toBe('false');
        expect(await page.evaluate(() => document.documentElement.dataset.offered), 'nothing to press meanwhile').toBe('');
        await expect(page.locator('.tabla-actions button')).toHaveCount(0);
        expect(asked).not.toContain('/tabla/confirm');
    });
}
