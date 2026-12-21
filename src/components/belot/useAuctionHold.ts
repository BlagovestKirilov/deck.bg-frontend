import { useEffect, useState } from 'react';
import { BelotBiddingView, BelotBidKind, BelotBidView, BelotSeatName, BelotState } from '../../types/belot.types';

/**
 * How long the table stays as the bidding left it before the hand goes on:
 * long enough to read the last "Пас" at the seat that said it, and the
 * auction around it, before cards start moving.
 */
export const AUCTION_HELD_MS = 1200;

/**
 * From one call to the next, when several arrive together: the length of its
 * recording and the breath after it (`utils/sounds`), and a little over, so
 * the next bubble appears as the next word starts and never before it.
 */
const CALL_TAKES_MS: Record<BelotBidKind, number> = {
    PASS: 950,
    CONTRA: 950,
    RECONTRA: 1100,
    BID: 1250,
};

/**
 * More calls than this in one update are not one player's and the passes
 * forced after it, but an auction caught up with - a socket that was down.
 * That is not said over again, call by call, to someone whose turn it is.
 */
const MOST_AT_ONCE = 3;

/** The order the table speaks in, one seat after another. */
const NEXT: Record<BelotSeatName, BelotSeatName> = { NORTH: 'WEST', WEST: 'SOUTH', SOUTH: 'EAST', EAST: 'NORTH' };

/** The table as it stood after one call, and how long it stays so. */
interface Moment {
    state: BelotState;
    ms: number;
}

const pass = (seat: BelotSeatName): BelotBidView => ({ seat, kind: 'PASS', contract: null });

/** The table with the bidding as far as `said`: no turn, so no clock runs and nobody can act on it. */
function after(state: BelotState, said: BelotBidView[], ms: number, doubling = state.bidding!.doubling): Moment {
    return { state: { ...state, turn: null, bidding: { ...state.bidding!, said, yours: [], doubling } }, ms };
}

/** Whether the call that closed this bidding was a recontra, and not a pass. */
function closedByRecontra(open: BelotBiddingView, live: BelotState): boolean {
    if (open.doubling !== 'CONTRA' || !live.play) return false;
    if (live.play.doubling) return live.play.doubling === 'RECONTRA';
    // An older server does not say. On всичко коз a pass closes nothing until
    // two have been said before it, so with fewer it can only be a recontra.
    const passedTwice = open.said.length > 1 && open.said.slice(-2).every((call) => call.kind === 'PASS');
    return open.highestBid === 'ALL_TRUMPS' && !passedTwice;
}

/**
 * What was said between two updates and is not in the second on its own:
 * nothing, for the ordinary one call an update.
 */
function saidBetween(seen: BelotState, live: BelotState): Moment[] {
    const open = seen.bidding;
    if (!open || live.status === 'FINISHED') return [];
    const sameDeal = live.dealNumber === seen.dealNumber;

    // Still bidding: a call, and the passes the server made for the seats it
    // left with nothing else to say. All but the last, which is `live` itself.
    if (sameDeal && live.dealStatus === 'BIDDING' && live.bidding) {
        const { said } = live.bidding;
        const added = said.length - open.said.length;
        if (added < 2 || added > MOST_AT_ONCE) return [];
        return said.slice(open.said.length, -1).map((call, i) =>
            after(live, said.slice(0, open.said.length + i + 1), CALL_TAKES_MS[call.kind]));
    }

    const contractMade = sameDeal && live.dealStatus === 'PLAYING';
    const allPassed = !sameDeal && live.dealStatus === 'BIDDING';
    if (!contractMade && !allPassed) return [];

    // The bidding closed. On a pass by whoever's turn it was - unless that was
    // a recontra on всичко коз, over which the other three can only pass. The
    // hand it opens says which.
    if (!closedByRecontra(open, live)) return [after(seen, [...open.said, pass(open.toAct)], AUCTION_HELD_MS)];

    const calls: BelotBidView[] = [{ seat: open.toAct, kind: 'RECONTRA', contract: null }];
    while (calls.length < 4) calls.push(pass(NEXT[calls[calls.length - 1].seat]));
    return calls.map((call, i) => after(
        seen,
        [...open.said, ...calls.slice(0, i + 1)],
        i === calls.length - 1 ? AUCTION_HELD_MS : CALL_TAKES_MS[call.kind],
        'RECONTRA',
    ));
}

/**
 * The bidding one call at a time, and its end held for a moment.
 *
 * A seat with nothing left to say is passed for by the server, in the same
 * update as the call before it. Both bubbles then went up together while the
 * two words were said one after the other, so the second was heard at a table
 * that had long shown it. Each call is shown on its own instead, for as long
 * as it takes to say.
 *
 * And the call that ends an auction never reaches the screen as a bid: the
 * state it brings is already the next stage — play, with the last three cards
 * dealt, or a fresh hand when all four passed. Everyone but the player who
 * passed saw the auction vanish and the cards arrive at once, and could not
 * tell what had happened. So the last state with the bidding open is shown a
 * little longer, with that call added at the seat that was due to speak. The
 * deal runs from the real state once it ends.
 *
 * Worked out while rendering rather than in an effect, so what comes next is
 * never drawn — not even for one frame, which would start its deal under the
 * held table.
 */
export function useAuctionHold(live: BelotState | null): BelotState | null {
    const [seen, setSeen] = useState(live);
    const [moments, setMoments] = useState<Moment[]>([]);

    if (live !== seen) {
        setSeen(live);
        if (!live || live.status === 'FINISHED') {
            if (moments.length > 0) setMoments([]);
        } else if (seen) {
            const between = saidBetween(seen, live);
            // Something new said while the last is still being shown: the
            // table it was said at takes its turn too.
            const waited = moments.length > 0 && !!seen.bidding
                && (live.dealNumber !== seen.dealNumber || live.bidding?.said.length !== seen.bidding.said.length);
            const more = waited ? [after(seen, seen.bidding!.said, CALL_TAKES_MS.PASS), ...between] : between;
            if (more.length > 0) setMoments([...moments, ...more]);
        }
    }

    const now = moments[0];
    useEffect(() => {
        if (!now) return undefined;
        const next = window.setTimeout(() => setMoments((left) => left.slice(1)), now.ms);
        return () => window.clearTimeout(next);
    }, [now]);

    return now?.state ?? live;
}
