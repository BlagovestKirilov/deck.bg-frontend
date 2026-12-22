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
