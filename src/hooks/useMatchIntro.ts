import { useCallback, useState } from 'react';

/**
 * Whether to show who is at the table: for as long as the server holds the
 * new game for its players, and on until the intro has finished leaving.
 *
 * Any way into a game that is still starting shows it — a search, a friend's
 * challenge, a reload in the middle of the intro — because that screen has to
 * say it is at the table before anything can be played.
 */
export function useMatchIntro(gameId: string | null | undefined, starting: boolean | undefined) {
    const [showing, setShowing] = useState<string | null>(null);
    const [finished, setFinished] = useState<string | null>(null);

    // Set while rendering, not in an effect: the table must never be drawn
    // for a frame without the intro over it.
    if (gameId && starting && showing !== gameId && finished !== gameId) {
        setShowing(gameId);
    }

    const done = useCallback(() => {
        setFinished(showing);
        setShowing(null);
    }, [showing]);

    return { show: !!gameId && showing === gameId, done };
}
