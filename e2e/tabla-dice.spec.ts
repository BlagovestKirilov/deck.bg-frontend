import { test, expect } from './fixtures';

/** A die that is left but cannot be played is struck through; a live one is not. */
const API = 'http://localhost:8080';
const GAME = '0b1d6f3e-1a2b-4c3d-8e9f-001122334466';

const board = (checkers: Record<number, number>) =>
    Array.from({ length: 24 }, (_, i) => checkers[i + 1] ?? 0);
const THEIRS = { 1: -2, 2: -2, 8: -2, 18: -2, 19: -4, 20: -3 };
const START = board({ ...THEIRS, 13: 2, 6: 5, 5: 4, 4: 4 });
const MOVED = board({ ...THEIRS, 13: 1, 7: 1, 6: 5, 5: 4, 4: 4 });
const hop = (from: number, to: number, die: number) =>
    ({ from, to, die, isHit: false, isBearOff: false, isEntry: false });

const TURN = {
    gameId: GAME,
    gameType: 'TABLA',
    firstPlayerUsername: 'petko91',
    secondPlayerUsername: 'ninja2011',
    mySide: 'WHITE',
    points: START,
    myBar: 0,
    opponentBar: 0,
    myOff: 0,
    opponentOff: 0,
    myPipCount: 92,
    opponentPipCount: 101,
    isOnTurn: true,
    die1: 6,
    die2: 5,
    remainingDice: [6, 5],
    maxDiceUsable: 1,
    usedDiceCount: 0,
    mustConfirm: false,
    noMovesAvailable: false,
    openingPhase: false,
    legalHops: [hop(13, 7, 6)],
    comboHops: [],
    pendingHops: [],
    inactivityCount: 0,
    nextMoveTimeInSeconds: 28,
    starting: false,
};

const LIVE = '';
const USED = ', изигран';
const BLOCKED = ', не може да се играе';

const CASES: { name: string; state: object; dice: [string, string]; left?: string }[] = [
    { name: 'only the six can be played', state: {}, dice: [`Зар 6${LIVE}`, `Зар 5${BLOCKED}`] },
    {
        name: 'the six is played and the five cannot be',
        state: { points: MOVED, remainingDice: [5], usedDiceCount: 1, mustConfirm: true, legalHops: [], pendingHops: [hop(13, 7, 6)] },
        dice: [`Зар 6${USED}`, `Зар 5${BLOCKED}`],
    },
    {
        // The five has no move yet, but gets one once the six is played.
        name: 'the five waits for the six',
        state: { maxDiceUsable: 2 },
        dice: [`Зар 6${LIVE}`, `Зар 5${LIVE}`],
    },
    {
        name: 'either can be played, but not both',
        state: { legalHops: [hop(13, 7, 6), hop(13, 8, 5)] },
        dice: [`Зар 6${LIVE}`, `Зар 5${LIVE}`],
    },
    {
        name: 'the opponent has no move',
        state: { isOnTurn: false, maxDiceUsable: 0, legalHops: [], nextMoveTimeInSeconds: undefined },
        dice: [`Зар 6${BLOCKED}`, `Зар 5${BLOCKED}`],
    },
    {
        name: 'the opponent has played one and is stuck',
        state: { isOnTurn: false, remainingDice: [5], usedDiceCount: 1, legalHops: [], nextMoveTimeInSeconds: undefined },
        dice: [`Зар 6${USED}`, `Зар 5${BLOCKED}`],
    },
    {
        name: 'a double counts the moves there really are',
        state: { die1: 6, die2: 6, remainingDice: [6, 6, 6, 6], maxDiceUsable: 2 },
        dice: [`Зар 6${LIVE}`, `Зар 6${LIVE}`],
        left: '×2',
    },
    {
        name: 'a double is stuck half way',
        state: { die1: 6, die2: 6, remainingDice: [6, 6], maxDiceUsable: 2, usedDiceCount: 2, mustConfirm: true, legalHops: [] },
        dice: [`Зар 6${BLOCKED}`, `Зар 6${BLOCKED}`],
        left: '×0',
    },
];

for (const { name, state, dice, left } of CASES) {
    test(`tabla dice: ${name}`, async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('token', 'e2e-token');
            localStorage.setItem('username', 'petko91');
        });
        await page.route(`${API}/services`, (route) => route.fulfill({ json: { services: ['TABLA'] } }));
        await page.route(`${API}/user/profile`, (route) => route.fulfill({ json: {} }));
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
                        `MESSAGE\nsubscription:${id}\nmessage-id:1\ndestination:${topic}\n\n${JSON.stringify({ ...TURN, ...state })}\0`,
                    ])}`);
                });
            });
        });
        await page.goto('/play/tabla');

        const thrown = page.locator('.tabla-actions .die');
        await expect(thrown).toHaveCount(2, { timeout: 10_000 });
        for (const i of [0, 1]) {
            await expect(thrown.nth(i)).toHaveAttribute('aria-label', dice[i]);
            await expect(thrown.nth(i)).toHaveClass(dice[i].endsWith(BLOCKED) ? /die--blocked/ : /^(?!.*die--blocked)/);
        }
        if (left) await expect(page.locator('.tabla-actions .badge')).toContainText(left);
    });
}
