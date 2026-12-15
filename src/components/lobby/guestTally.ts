/**
 * What a guest has played this visit: games finished and won against the
 * computer. Kept on this device only - a guest's games count for no record,
 * so this is the one place they are counted - and only so the invitation to
 * register waits until the guest has had a game worth coming back for.
 *
 * One guest at a time: the tally names the guest it belongs to, and a new
 * guest (or none) starts from nothing.
 */
const KEY = 'guestTally';

/** Games remembered by id, so a result shown twice is counted once. */
const REMEMBERED = 20;

export interface GuestTally {
    games: number;
    wins: number;
}

interface Stored extends GuestTally {
    username: string;
    counted: string[];
}

function read(username: string): Stored {
    try {
        const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null;
        if (stored && stored.username === username) return stored;
    } catch {
        // A damaged entry is a fresh start.
    }
    return { username, games: 0, wins: 0, counted: [] };
}

export function guestTally(username: string): GuestTally {
    const { games, wins } = read(username);
    return { games, wins };
}

/** Counts a finished game once, however often its result is drawn. */
export function countGuestGame(username: string, gameId: string, won: boolean): GuestTally {
    const stored = read(username);
    if (!stored.counted.includes(gameId)) {
        stored.games += 1;
        if (won) stored.wins += 1;
        stored.counted = [...stored.counted, gameId].slice(-REMEMBERED);
        localStorage.setItem(KEY, JSON.stringify(stored));
    }
    return { games: stored.games, wins: stored.wins };
}

export function forgetGuestTally(): void {
    localStorage.removeItem(KEY);
}

/** The first win, or the third game: soon enough to matter, late enough to have liked it. */
export const GAMES_BEFORE_INVITE = 3;

export function inviteDue({ games, wins }: GuestTally): boolean {
    return wins >= 1 || games >= GAMES_BEFORE_INVITE;
}
