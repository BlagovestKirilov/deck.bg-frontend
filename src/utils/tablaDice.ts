import { TablaState } from '../types/tabla.types';

export interface DiceStanding {
    /** The values still on the table that cannot be played this turn. */
    blocked: number[];
    /** How many more dice can be played this turn. */
    playable: number;
}

/**
 * What the dice left on the table are still good for.
 *
 * Read off the server's own answer, never worked out from the board. A die with
 * no move right now is not blocked while both can still be played: the other
 * one, played first, opens the way for it.
 *
 * The opponent's legal moves are not sent, so when only one of their two dice
 * can be played, which one is known once they have played it.
 */
export function diceStanding(
    state: Pick<TablaState, 'remainingDice' | 'maxDiceUsable' | 'usedDiceCount' | 'legalHops'>,
): DiceStanding {
    const { remainingDice, maxDiceUsable, usedDiceCount, legalHops } = state;
    const playable = Math.min(remainingDice.length, Math.max(0, maxDiceUsable - usedDiceCount));

    if (playable === 0) return { blocked: remainingDice, playable };
    if (playable === remainingDice.length || legalHops.length === 0) return { blocked: [], playable };

    return {
        blocked: remainingDice.filter((die) => !legalHops.some((hop) => hop.die === die)),
        playable,
    };
}
