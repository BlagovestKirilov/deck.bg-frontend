import { useCallback, useEffect, useRef, useState } from 'react';

const SEEN_KEY = 'matchIntroSeen';

function seen(gameId: string): boolean {
    try {
        return sessionStorage.getItem(SEEN_KEY) === gameId;
    } catch {
        return false;
    }
}

function markSeen(gameId: string) {
    try {
        sessionStorage.setItem(SEEN_KEY, gameId);
    } catch {
        // Storage blocked: it is still shown only once on this screen.
    }
}

/**
 * Whether to show who is at the table, for a game this screen has just found.
 *
 * Only a game that arrives after a search started here: opening the screen on
 * a game already under way, or reloading in the middle of one, goes straight
 * to the table. Shown once per game, a reload included.
 */
export function useMatchIntro(gameId: string | null | undefined, searching: boolean) {
    const searched = useRef(false);
    const [showing, setShowing] = useState<string | null>(null);

    if (searching) searched.current = true;

    useEffect(() => {
        if (!gameId || !searched.current) return;
        searched.current = false;
        if (seen(gameId)) return;
        markSeen(gameId);
        setShowing(gameId);
    }, [gameId]);

    const done = useCallback(() => setShowing(null), []);
    return { show: showing !== null && showing === gameId, done };
}
