import { test, expect, coveredCorners, watchTheNames } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Opening a game asks "am I already in one?" over plain HTTP before anything
 * else, so a player in no game sees the way in after one round trip.
 *
 * It used to open the game socket first — SockJS info, the upgrade, STOMP
 * CONNECT — and only then ask, so "Свързване…" stayed up for four or five round
 * trips on every click, and the socket was closed again straight after.
 *
 * Runs with no backend: every call to it is answered here, and the socket is
 * watched rather than served.
 */
const API = 'http://localhost:8080';

async function signedIn(page: Page): Promise<string[]> {
    await page.addInitScript(() => {
        localStorage.setItem('token', 'e2e-token');
        localStorage.setItem('username', 'petko91');
    });
    await page.route(`${API}/services`, (route) =>
        route.fulfill({ json: { services: ['SANTASE', 'TABLA', 'BELOT'] } }));

    // The socket is held open and never answered: a slow network, where it is
    // the socket that keeps the screen waiting. Without a backend it would
    // otherwise fail at once, which hides exactly the wait being tested.
    const sockets: string[] = [];
    page.on('request', (request) => {
        if (request.url().includes('/ws-game')) sockets.push(request.url());
    });
    await page.route('**/ws-game/**', () => undefined);
    return sockets;
}

for (const game of [
    { name: 'сантасе', path: '/play/santase', active: '/santase/active' },
    { name: 'табла', path: '/play/tabla', active: '/tabla/active' },
]) {
    test.describe(`opening ${game.name}`, () => {
        test('in no game: the way in, without opening a socket', async ({ page }) => {
            const sockets = await signedIn(page);
            await page.route(`${API}${game.active}`, (route) => route.fulfill({ status: 204 }));

            await page.goto(game.path);

            await expect(page.getByRole('button', { name: 'Намери противник' })).toBeVisible({ timeout: 1500 });
            expect(sockets, 'no socket is opened until the player searches').toEqual([]);
        });

        test('in a game: asked before the socket, which goes straight to it', async ({ page }) => {
            const sockets = await signedIn(page);
            // When each question was answered and when the socket first went
            // out. Counted rather than compared to one: React's strict mode runs
            // the opening effect twice in development, so the dev server asks
            // twice where a build asks once.
            const askedAt: number[] = [];
            let socketAt = 0;
            page.on('request', (request) => {
                if (request.url().includes('/ws-game') && !socketAt) socketAt = Date.now();
            });
            await page.route(`${API}${game.active}`, (route) => {
                askedAt.push(Date.now());
                return route.fulfill({
                    json: { status: 'GAME_STARTED', gameId: '0b1d6f3e-1a2b-4c3d-8e9f-001122334455' },
                });
            });

            await page.goto(game.path);

            await expect.poll(() => sockets.length, { timeout: 3000 }).toBeGreaterThan(0);
            await page.waitForTimeout(500);
            expect(askedAt.length, 'asked on opening').toBeGreaterThan(0);
            expect(askedAt.every((at) => at <= socketAt),
                'the id came in the answer; nothing asks again once the socket is up').toBe(true);
            await expect(page.getByRole('button', { name: 'Намери противник' })).toHaveCount(0);
        });
    });
}

test('opening belot at no table: the way in before the socket is up', async ({ page }) => {
    await signedIn(page);
    await page.route(`${API}/belot/state`, (route) => route.fulfill({ status: 204 }));

    await page.goto('/play/belot');

    // Well inside the three seconds the screen otherwise waits for a socket
    // that, here, never comes.
    await expect(page.getByRole('button', { name: 'Намери маса' })).toBeVisible({ timeout: 1500 });
});

/**
 * A table in play, in the shape the server sends it — taken from the backend's
 * wire-format snapshot (BelotStateResponse), with the clock moved far enough
 * ahead that nobody's turn runs out while the test looks at it.
 */
const BELOT_TABLE = {
    "gameId": "11111111-2222-3333-4444-555555555555",
    "status": "PLAYING",
    "winnerTeam": null,
    "forfeit": null,
    "forfeitedBy": null,
    "serverSeedHash": "0f5c1b6c9b4b4d2f8a1e6d3c2b7a9e8f0a1b2c3d4e5f60718293a4b5c6d7e8f9",
    "seats": [
        {
            "seat": "NORTH",
            "team": "NORTH_SOUTH",
            "username": "petko91",
            "cardsLeft": 5,
            "missedTurns": 0
        },
        {
            "seat": "WEST",
            "team": "EAST_WEST",
            "username": "ninja2011",
            "cardsLeft": 5,
            "missedTurns": 1
        },
        {
            "seat": "SOUTH",
            "team": "NORTH_SOUTH",
            "username": "gosho",
            "cardsLeft": 5,
            "missedTurns": 0
        },
        {
            "seat": "EAST",
            "team": "EAST_WEST",
            "username": "ivan",
            "cardsLeft": 5,
            "missedTurns": 3
        }
    ],
    "yourSeat": "NORTH",
    "dealNumber": 3,
    "dealerSeat": "WEST",
    "dealStatus": "BIDDING",
    "yourHand": [
        {
            "suit": "SPADES",
            "rank": "ACE"
        },
        {
            "suit": "HEARTS",
            "rank": "JACK"
        }
    ],
    "bidding": {
        "toAct": "SOUTH",
        "highestBid": "HEARTS",
        "bidder": "NORTH",
        "doubling": "CONTRA",
        "said": [
            {
                "seat": "NORTH",
                "kind": "BID",
                "contract": "HEARTS"
            },
            {
                "seat": "WEST",
                "kind": "CONTRA",
                "contract": null
            }
        ],
        "yours": [
            {
                "seat": "SOUTH",
                "kind": "PASS",
                "contract": null
            }
        ]
    },
    "play": {
        "contract": "HEARTS",
        "declarer": "NORTH",
        "toAct": "EAST",
        "trickNo": 4,
        "onTable": [
            {
                "seat": "NORTH",
                "card": {
                    "suit": "CLUBS",
                    "rank": "TEN"
                }
            },
            {
                "seat": "WEST",
                "card": {
                    "suit": "CLUBS",
                    "rank": "KING"
                }
            }
        ],
        "wonBy": null,
        "yours": [
            {
                "suit": "CLUBS",
                "rank": "SEVEN"
            }
        ]
    },
    "turn": {
        "seat": "EAST",
        "startedAt": "2099-01-01T10:00:00Z",
        "deadline": "2099-01-01T10:00:30Z"
    },
    "declarations": {
        "shown": [
            {
                "seat": "NORTH",
                "kind": "TERZ",
                "suit": "SPADES",
                "topRank": "KING",
                "points": 20
            },
            {
                "seat": "EAST",
                "kind": "BELOTE",
                "suit": "HEARTS",
                "topRank": "KING",
                "points": 20
            }
        ],
        "northSouthPoints": 20,
        "eastWestPoints": 20
    },
    "sheet": [
        {
            "dealNumber": 1,
            "contract": "SPADES",
            "declarer": "NORTH",
            "callerTeam": "NORTH_SOUTH",
            "doubling": "NONE",
            "callerPoints": 97,
            "opponentPoints": 65,
            "callerDeclarations": 20,
            "opponentDeclarations": 0,
            "callerScore": 10,
            "opponentScore": 6,
            "result": "MADE"
        },
        {
            "dealNumber": 2,
            "contract": "NO_TRUMPS",
            "declarer": "EAST",
            "callerTeam": "EAST_WEST",
            "doubling": "CONTRA",
            "callerPoints": 120,
            "opponentPoints": 140,
            "callerDeclarations": 0,
            "opponentDeclarations": 50,
            "callerScore": 0,
            "opponentScore": 52,
            "result": "INSIDE"
        }
    ],
    "lastTrick": {
        "dealNumber": 2,
        "cards": [
            {
                "seat": "EAST",
                "card": {
                    "suit": "HEARTS",
                    "rank": "ACE"
                }
            },
            {
                "seat": "NORTH",
                "card": {
                    "suit": "HEARTS",
                    "rank": "SEVEN"
                }
            },
            {
                "seat": "WEST",
                "card": {
                    "suit": "HEARTS",
                    "rank": "TEN"
                }
            },
            {
                "seat": "SOUTH",
                "card": {
                    "suit": "HEARTS",
                    "rank": "KING"
                }
            }
        ],
        "wonBy": "EAST"
    },
    "cutAt": 12,
    "northSouthScore": 91,
    "eastWestScore": 64,
    "hangingPoints": 0
};

test('opening belot at a table: drawn from the answer while the socket connects', async ({ page }) => {
    await signedIn(page);
    await page.route(`${API}/belot/state`, (route) => route.fulfill({ json: BELOT_TABLE }));

    await page.goto('/play/belot');

    // The socket never answers here, so the only way to the table is the
    // answer to /belot/state.
    await expect(page.locator('.belot__bar')).toBeVisible({ timeout: 1500 });
    await expect(page.getByText('ninja2011').first()).toBeVisible();
});

/** The belot socket, answered here: `push` sends the table a state, as the server does. */
async function belotSocket(page: Page): Promise<{ push: (state: unknown) => void; subscribed: () => boolean }> {
    await page.route('**/ws-game/info**', (route) => route.fulfill({
        json: { websocket: true, origins: ['*:*'], cookie_needed: false, entropy: 1 },
    }));
    let push: (state: unknown) => void = () => undefined;
    let subscribed = false;
    await page.routeWebSocket(/ws-game/, (socket) => {
        socket.send('o');
        socket.onMessage((message) => {
            const frames: string[] = JSON.parse(String(message));
            frames.forEach((frame) => {
                if (frame.startsWith('CONNECT')) {
                    socket.send(`a${JSON.stringify(['CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0'])}`);
                }
                const topic = /destination:(\/topic\/belot\/.*)/.exec(frame)?.[1];
                if (!frame.startsWith('SUBSCRIBE') || !topic) return;
                const id = /id:(.*)/.exec(frame)![1];
                push = (state) => socket.send(`a${JSON.stringify([
                    `MESSAGE\nsubscription:${id}\nmessage-id:1\ndestination:${topic}\n\n${JSON.stringify(state)}\0`,
                ])}`);
                subscribed = true;
            });
        });
    });
    return { push: (state) => push(state), subscribed: () => subscribed };
}

test('belot: speaking first after the cut does not buzz, running out of time does', async ({ page }) => {
    await signedIn(page);
    await page.addInitScript(() => {
        const buzzes: unknown[] = [];
        Object.assign(window, { buzzes });
        navigator.vibrate = (pattern) => { buzzes.push(pattern); return true; };
    });
    const buzzes = () => page.evaluate(() => (window as unknown as { buzzes: unknown[] }).buzzes.length);

    const me = BELOT_TABLE.yourSeat;
    const other = BELOT_TABLE.seats.find((taken) => taken.seat !== me)!.seat;
    const table = (cutAt: number | null, seat: string, seconds: number) => ({
        ...BELOT_TABLE,
        dealStatus: 'BIDDING',
        play: null,
        lastTrick: null,
        starting: false,
        cutAt,
        bidding: {
            toAct: me, highestBid: null, bidder: null, doubling: 'NONE', said: [],
            yours: seat === me ? [{ seat: me, kind: 'PASS', contract: null }] : [],
        },
        turn: {
            seat,
            startedAt: new Date().toISOString(),
            deadline: new Date(Date.now() + seconds * 1000).toISOString(),
        },
    });

    // The deck is being cut by somebody else, on a clock already under the
    // ten seconds a player is warned at.
    await page.route(`${API}/belot/state`, (route) => route.fulfill({ json: table(null, other, 8) }));
    const { push, subscribed } = await belotSocket(page);

    await page.goto('/play/belot');
    await expect(page.locator('.belot__table')).toBeVisible();
    await expect.poll(subscribed).toBe(true);
    // The count of the cut has to be on the screen before the turn replaces it.
    await page.waitForTimeout(700);

    push(table(12, me, 20));
    await expect(page.locator('.belot__bidding')).toBeVisible({ timeout: 8000 });
    expect(await buzzes(), 'a turn that has just begun').toBe(0);

    push(table(12, me, 9));
    await expect(page.locator('.belot__hurry')).toBeVisible();
    expect(await buzzes(), 'a turn that is running out').toBeGreaterThan(0);
});

for (const { panel, state } of [
    {
        panel: '.belot__bidding',
        state: {
            dealStatus: 'BIDDING', play: null,
            bidding: {
                toAct: 'NORTH', highestBid: null, bidder: null, doubling: 'NONE',
                said: [['NORTH', 'PASS'], ['WEST', 'PASS'], ['SOUTH', 'BID', 'CLUBS'], ['EAST', 'PASS']]
                    .map(([seat, kind, contract]) => ({ seat, kind, contract: contract ?? null })),
                yours: [{ seat: 'NORTH', kind: 'PASS', contract: null }, { seat: 'NORTH', kind: 'BID', contract: 'SPADES' }],
            },
        },
    },
    {
        panel: '.belot-declare',
        state: {
            dealStatus: 'PLAYING', bidding: null, declarations: null,
            play: {
                ...BELOT_TABLE.play, toAct: 'NORTH', trickNo: 1, onTable: [], yours: BELOT_TABLE.yourHand,
                announcements: [{ key: 'a', declarations: [{ seat: 'NORTH', kind: 'TERZ', suit: 'SPADES', topRank: 'ACE', points: 20 }] }],
            },
        },
    },
]) {
    test(`belot: the time warning is closed before what is under it can be pressed - ${panel}`, async ({ page }) => {
        const sent: string[] = [];
        await signedIn(page);
        await page.route(/\/belot\/(bid|play)$/, (route) => {
            sent.push(route.request().url());
            return route.fulfill({ json: {} });
        });
        await page.route(`${API}/belot/state`, (route) => route.fulfill({
            json: {
                ...BELOT_TABLE, ...state, lastTrick: null, starting: false, yourSeat: 'NORTH',
                turn: {
                    seat: 'NORTH',
                    startedAt: new Date().toISOString(),
                    deadline: new Date(Date.now() + 9900).toISOString(),
                },
            },
        }));
        await page.goto('/play/belot');
        const warning = page.locator('.belot__hurry');
        await expect(warning).toContainText('При 3 пропуснати хода');
        // A card in reach is played, or put forward, without closing it.
        if (panel === '.belot-declare') await page.locator('.belot__held .pcard').first().click({ position: { x: 10, y: 40 } });
        await expect(page.locator(panel)).toBeVisible();

        // Twice, the way a hurried thumb does it: neither tap goes through.
        const at = (await warning.getByRole('button', { name: 'Разбрах' }).boundingBox())!;
        await page.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2);
        await expect(warning).toHaveCount(0);
        expect(sent).toEqual([]);
        await expect(page.locator(panel)).toBeVisible();

        // The seconds go on beside your name, and the panel is free.
        await expect(page.locator('.belot__you-seconds')).toBeVisible();
        await page.locator(`${panel} button:enabled`).last().click();
        await expect.poll(() => sent.length).toBe(1);
    });
}

test('belot: each score stands in the middle of its half of the plate', async ({ page }) => {
    await signedIn(page);
    await page.route(`${API}/belot/state`, (route) => route.fulfill({
        json: { ...BELOT_TABLE, northSouthScore: 57, eastWestScore: 114 },
    }));
    await page.goto('/play/belot');
    await expect(page.locator('button.belot__score')).toBeVisible();
    const off = await page.locator('button.belot__score').evaluate((plate) => {
        const box = plate.getBoundingClientRect();
        const rule = plate.querySelectorAll('.belot__score-col')[1].getBoundingClientRect().left;
        return [...plate.querySelectorAll('.belot__points')].map((points, i) => {
            const at = points.getBoundingClientRect();
            const [from, to] = i === 0 ? [box.left, rule] : [rule, box.right];
            return Math.abs((at.left + at.right) / 2 - (from + to) / 2);
        });
    });
    off.forEach((by) => expect(by).toBeLessThan(1));
});

test('belot: the deck is cut where it is touched, and then dealt', async ({ page }) => {
    await signedIn(page);
    // You cut for the dealer who sits after you.
    const table = (dealNumber: number, cutAt: number | null) => ({
        ...BELOT_TABLE,
        dealNumber,
        dealerSeat: 'WEST',
        yourSeat: 'NORTH',
        yourHand: BELOT_TABLE.yourHand.slice(0, 5),
        dealStatus: 'BIDDING',
        play: null,
        lastTrick: null,
        starting: false,
        cutAt,
        bidding: { toAct: 'SOUTH', highestBid: null, bidder: null, doubling: 'NONE', said: [], yours: [] },
        turn: null,
    });
    const cuts: number[] = [];
    await page.route(`${API}/belot/cut`, (route) => {
        cuts.push(route.request().postDataJSON().at);
        return route.fulfill({ json: {} });
    });
    await page.route(`${API}/belot/state`, (route) => route.fulfill({ json: table(3, null) }));
    const { push, subscribed } = await belotSocket(page);
    await page.goto('/play/belot');
    await expect.poll(subscribed).toBe(true);

    const cards = page.locator('button.cut-deck__card');
    await expect(cards).toHaveCount(32);
    await page.waitForTimeout(1200);
    const box = (await cards.nth(20).boundingBox())!;
    await page.mouse.click(box.x, box.y + box.height / 2);
    await expect.poll(() => cuts).toEqual([20]);

    push(table(3, 20));
    await expect(page.locator('.belot__flying').first()).toBeAttached();
    await expect(page.locator('.belot__deal')).toHaveCount(0, { timeout: 5000 });
    expect(cuts).toEqual([20]);
});

/** Which seat said what, as its bubble went up and as its recording started, in milliseconds. */
type Heard = { bubbles: { seat: string; at: number }[]; sounds: { file: string; at: number }[] };

for (const { name, open, live, closed, sounds } of [
    {
        name: 'a pass made for a seat with no choice is shown as it is said',
        open: { said: [['SOUTH', 'BID', 'ALL_TRUMPS']], toAct: 'EAST', doubling: 'NONE' },
        live: { said: [['SOUTH', 'BID', 'ALL_TRUMPS'], ['EAST', 'PASS'], ['NORTH', 'PASS']], toAct: 'WEST', doubling: 'NONE' },
        sounds: ['pas', 'pas'],
    },
    {
        name: 'a recontra nobody can answer is said, then the three passes',
        open: { said: [['SOUTH', 'BID', 'ALL_TRUMPS'], ['EAST', 'CONTRA']], toAct: 'NORTH', doubling: 'CONTRA' },
        live: null,
        sounds: ['rekontra', 'pas', 'pas', 'pas'],
    },
    {
        name: 'a recontra said after two passes is not taken for a third pass',
        open: {
            said: [['SOUTH', 'BID', 'ALL_TRUMPS'], ['EAST', 'CONTRA'], ['NORTH', 'PASS'], ['WEST', 'PASS']],
            toAct: 'SOUTH', doubling: 'CONTRA',
        },
        live: null,
        closed: 'RECONTRA',
        sounds: ['rekontra', 'pas', 'pas', 'pas'],
    },
    {
        name: 'a third pass over a contra is said as a pass',
        open: {
            said: [['SOUTH', 'BID', 'ALL_TRUMPS'], ['EAST', 'CONTRA'], ['NORTH', 'PASS'], ['WEST', 'PASS']],
            toAct: 'SOUTH', doubling: 'CONTRA',
        },
        live: null,
        closed: 'CONTRA',
        sounds: ['pas'],
    },
]) {
    test(`belot: ${name}`, async ({ page }) => {
        await signedIn(page);
        await page.addInitScript(() => {
            const heard: Heard = { bubbles: [], sounds: [] };
            Object.assign(window, { heard });
            // As long as a real one, on a machine with no sound to play it.
            HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
                const file = /belot\/(.*)\.mp3/.exec(this.src)?.[1];
                if (file) heard.sounds.push({ file, at: performance.now() });
                setTimeout(() => this.onended?.(new Event('ended')), file === 'rekontra' ? 650 : 480);
                return Promise.resolve();
            };
            new MutationObserver((changes) => changes.forEach((change) => change.addedNodes.forEach((node) => {
                if (node instanceof HTMLElement && node.classList.contains('belot__said')) {
                    heard.bubbles.push({ seat: node.parentElement?.className ?? '', at: performance.now() });
                }
            }))).observe(document, { subtree: true, childList: true });
        });

        const table = (bidding: { said: string[][]; toAct: string; doubling: string }) => ({
            ...BELOT_TABLE,
            dealStatus: 'BIDDING',
            play: null,
            lastTrick: null,
            starting: false,
            cutAt: 12,
            bidding: {
                toAct: bidding.toAct, highestBid: 'ALL_TRUMPS', bidder: 'SOUTH', doubling: bidding.doubling, yours: [],
                said: bidding.said.map(([seat, kind, contract]) => ({ seat, kind, contract: contract ?? null })),
            },
            turn: null,
        });
        await page.route(`${API}/belot/state`, (route) => route.fulfill({ json: table(open) }));
        const { push, subscribed } = await belotSocket(page);
        await page.goto('/play/belot');
        await expect(page.locator('.belot__table')).toBeVisible();
        await expect.poll(subscribed).toBe(true);
        await page.waitForTimeout(500);
        await page.evaluate(() => { (window as unknown as { heard: Heard }).heard.bubbles.length = 0; });

        push(live ? table(live) : {
            ...BELOT_TABLE,
            dealStatus: 'PLAYING',
            bidding: null,
            starting: false,
            play: { ...BELOT_TABLE.play, doubling: closed },
        });

        const heard = () => page.evaluate(() => (window as unknown as { heard: Heard }).heard);
        await expect.poll(async () => (await heard()).sounds.map((sound) => sound.file), { timeout: 8000 }).toEqual(sounds);
        const { bubbles, sounds: said } = await heard();
        expect(bubbles.length, 'a bubble for every call').toBe(sounds.length);
        bubbles.forEach((bubble, i) =>
            expect(Math.abs(bubble.at - said[i].at), `call ${i + 1}: bubble and word together`).toBeLessThan(150));
    });
}

test('belot: no card ever lies over a name - dealt or swept', async ({ page }) => {
    await signedIn(page);
    await page.route(`${API}/belot/state`, (route) => route.fulfill({ json: BELOT_TABLE }));
    const { push, subscribed } = await belotSocket(page);
    await page.goto('/play/belot');
    await expect.poll(subscribed).toBe(true);
    await expect(page.locator('.belot__bar')).toBeVisible();
    const seen = await watchTheNames(page);

    // The last hand is over; a new one is dealt.
    const dealt = {
        ...BELOT_TABLE,
        dealNumber: BELOT_TABLE.dealNumber + 1,
        dealStatus: 'BIDDING',
        dealerSeat: 'EAST',
        play: null,
        lastTrick: null,
        starting: false,
        cutAt: 12,
        bidding: { toAct: 'NORTH', highestBid: null, bidder: null, doubling: 'NONE', said: [], yours: [] },
    };
    push(dealt);
    await expect(page.locator('.belot__flying').first()).toBeAttached({ timeout: 8000 });
    await expect(page.locator('.belot__deal')).toHaveCount(0, { timeout: 8000 });

    // Then a trick, swept to the seat across the table and to one at the side.
    for (const wonBy of ['SOUTH', 'WEST']) {
        push({
            ...dealt,
            dealStatus: 'PLAYING',
            bidding: null,
            play: { ...BELOT_TABLE.play, onTable: BELOT_TABLE.lastTrick.cards, wonBy },
        });
        await expect(page.locator('.belot__trick.is-collected')).toBeAttached({ timeout: 5000 });
        await page.waitForTimeout(1700);
    }

    const { inTheAir, covered } = await seen();
    expect(inTheAir).toBeGreaterThan(20);
    expect(covered).toEqual([]);
});

test('belot: a card pointed at or touched does not cover the next one', async ({ page }) => {
    await signedIn(page);
    await page.route(`${API}/belot/state`, (route) => route.fulfill({ json: BELOT_TABLE }));
    const { push, subscribed } = await belotSocket(page);
    await page.goto('/play/belot');
    await expect.poll(subscribed).toBe(true);

    // A whole hand, all of it playable: where the cards lie closest.
    const hand = [
        ['SPADES', 'ACE'], ['SPADES', 'TEN'], ['SPADES', 'KING'], ['HEARTS', 'QUEEN'],
        ['HEARTS', 'JACK'], ['CLUBS', 'NINE'], ['CLUBS', 'EIGHT'], ['DIAMONDS', 'SEVEN'],
    ].map(([suit, rank]) => ({ suit, rank }));
    const me = BELOT_TABLE.yourSeat;
    push({
        ...BELOT_TABLE,
        starting: false,
        lastTrick: null,
        yourHand: hand,
        turn: { seat: me, startedAt: new Date().toISOString(), deadline: new Date(Date.now() + 60_000).toISOString() },
        play: { ...BELOT_TABLE.play, onTable: [], wonBy: null, toAct: me, yours: hand },
    });
    await expect(page.locator('.belot__held button')).toHaveCount(8, { timeout: 8000 });
    // Until the cards have been turned over: one on its edge covers nothing.
    await page.waitForTimeout(2500);
    expect(await coveredCorners(page)).toEqual([]);

    const card = page.locator('.belot__held').nth(3).locator('.pcard');
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + 12, box.y + 45);
    expect(await coveredCorners(page)).toEqual([]);

    // As a card let go of keeps the focus.
    await card.evaluate((each: HTMLElement) => each.focus({ focusVisible: false } as FocusOptions));
    expect(await coveredCorners(page)).toEqual([]);
});

// Small phones, a phone, a phone on its side, a short laptop and a desk.
for (const [width, height] of [[320, 568], [390, 664], [390, 844], [844, 390], [1280, 600], [1440, 900]]) {
    test(`belot: the cards on the table cover no name and no call at ${width}x${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await signedIn(page);
        await page.route(`${API}/belot/state`, (route) => route.fulfill({ json: BELOT_TABLE }));
        const { push, subscribed } = await belotSocket(page);
        await page.goto('/play/belot');
        await expect.poll(subscribed).toBe(true);

        const hand = [
            ['SPADES', 'ACE'], ['SPADES', 'TEN'], ['SPADES', 'KING'], ['HEARTS', 'QUEEN'],
            ['HEARTS', 'JACK'], ['CLUBS', 'NINE'], ['CLUBS', 'EIGHT'], ['DIAMONDS', 'SEVEN'],
        ].map(([suit, rank]) => ({ suit, rank }));
        push({
            ...BELOT_TABLE,
            starting: false,
            lastTrick: null,
            yourHand: hand,
            play: { ...BELOT_TABLE.play, onTable: BELOT_TABLE.lastTrick.cards, wonBy: null, yours: hand },
        });
        await expect(page.locator('.belot__played-card')).toHaveCount(4, { timeout: 8000 });
        await expect(page.locator('.belot__held')).toHaveCount(8);
        // Until the cards have landed.
        await page.waitForTimeout(1500);

        const seen = await page.evaluate(() => {
            const box = (each: Element) => each.getBoundingClientRect();
            const all = (selector: string) => [...document.querySelectorAll(selector)];
            const down = all('.belot__played-card .pcard').map(box);
            const hand = all('.belot__held .pcard').map(box);
            return {
                covered: all('.belot__plate, .belot__you, .belot__said').filter((each) => {
                    const it = box(each);
                    return down.some((card) => card.left < it.right - 1 && card.right > it.left + 1
                        && card.top < it.bottom - 1 && card.bottom > it.top + 1);
                }).map((each) => each.textContent),
                foot: Math.max(...hand.map((card) => card.bottom)) - innerHeight,
            };
        });
        expect(seen.covered).toEqual([]);
        // A phone held upright, unless it is a short one, shows your cards whole.
        if (width < 900 && height >= 620) expect(seen.foot).toBeLessThanOrEqual(1);
    });
}

test('belot: on a short phone your last call is beside your name, not on the pass button', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 553 });
    await signedIn(page);
    await page.route(`${API}/belot/state`, (route) => route.fulfill({ json: BELOT_TABLE }));
    const { push, subscribed } = await belotSocket(page);
    await page.goto('/play/belot');
    await expect.poll(subscribed).toBe(true);
    const me = BELOT_TABLE.yourSeat;
    push({
        ...BELOT_TABLE,
        starting: false,
        dealStatus: 'BIDDING',
        play: null,
        lastTrick: null,
        bidding: {
            toAct: me, highestBid: 'ALL_TRUMPS', bidder: me, doubling: 'NONE',
            said: [{ seat: me, kind: 'BID', contract: 'ALL_TRUMPS' }],
            yours: [{ kind: 'PASS', contract: null }],
        },
    });
    const said = page.locator('.belot__you > .belot__said');
    await expect(said).toBeVisible({ timeout: 8000 });
    await page.waitForTimeout(600);
    const bubble = (await said.boundingBox())!;
    const panel = (await page.locator('.belot__bidding').boundingBox())!;
    expect(bubble.y).toBeGreaterThanOrEqual(panel.y + panel.height);
    expect(bubble.x).toBeGreaterThanOrEqual(0);
});
