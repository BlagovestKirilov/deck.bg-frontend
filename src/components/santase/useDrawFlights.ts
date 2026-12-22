import { useLayoutEffect, useRef, useState } from 'react';
import { GameState } from '../../types/game.types';
import { playDealSound } from '../../utils/sounds';

/** How long a drawn card takes from the deck to its hand. */
const DRAW_FLY_MS = 420;
/** The loser of the trick draws this long after the winner. */
const SECOND_DRAW_MS = 300;

interface Box { x: number; y: number; w: number; h: number }

/** What of a draw is still in the air: your new card, and the opponent's, held back until they land. */
export interface DrawHeld {
    /** The id of your drawn card while it is flying to you. */
    mine: string | null;
    /** The opponent's drawn card is still flying. */
    theirs: boolean;
}

function reducedMotion(): boolean {
    return typeof window !== 'undefined'
        && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function boxOf(el: Element | null): Box | null {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
}

/**
 * Flies a card from where it was taken to the hand it goes to. Laid on the
 * table, so it passes under the names, but placed in viewport coordinates; a
 * card back, sized as the card it was taken from, on its side when it was the
 * trump.
 */
function fly(from: Box, to: Box, sideways: boolean): void {
    const el = document.createElement('span');
    el.className = 'card-back santase-draw';
    const w = sideways ? from.h : from.w;
    const h = sideways ? from.w : from.h;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    el.style.left = `${from.x - w / 2}px`;
    el.style.top = `${from.y - h / 2}px`;
    el.style.transform = sideways ? 'rotate(90deg)' : 'none';
    (document.querySelector('.belot__table') ?? document.body).appendChild(el);
    void el.offsetWidth;
    el.style.transition = `transform ${DRAW_FLY_MS}ms cubic-bezier(.3, .6, .3, 1), opacity ${DRAW_FLY_MS}ms ease-in`;
    el.style.transform = `translate(${to.x - from.x}px, ${to.y - from.y}px) rotate(0deg) scale(0.9)`;
    el.style.opacity = '0.4';
    window.setTimeout(() => el.remove(), DRAW_FLY_MS + 60);
}

/**
 * The two cards drawn after a trick, taken from the deck one after the other:
 * the trick's winner first, then the other - and the last two, the top card
 * to the winner and the trump to the other. Each card is kept out of its hand
 * until it lands there, where yours turns over as it always has.
 *
 * Measured from the table as it was before the draw: when the deck is drawn
 * out, its place is gone from the screen by the time this runs.
 *
 * @param state  the table now
 * @param paused a deal is being played out: its cards are not draws
 */
export function useDrawFlights(state: GameState | null, paused: boolean, username: string): DrawHeld {
    const [held, setHeld] = useState<DrawHeld>({ mine: null, theirs: false });
    const before = useRef<{ state: GameState; deck: Box | null; trump: Box | null } | null>(null);

    useLayoutEffect(() => {
        const prev = before.current;
        const deck = boxOf(document.querySelector('.deck-pile'));
        const trump = boxOf(document.querySelector('.trump-slot'));
        before.current = state ? {
            state,
            // Kept from the last time they were there: a deck drawn out is gone now.
            deck: deck ?? prev?.deck ?? null,
            trump: trump ?? prev?.trump ?? null,
        } : null;
        if (!state || !prev || paused || reducedMotion()) return;
        const was = prev.state;
        const drew = was.gameId === state.gameId
            && (was.dealNumber ?? 0) === (state.dealNumber ?? 0)
            && !state.isClosed
            && was.remainingCardsCount - state.remainingCardsCount === 2;
        if (!drew || !prev.deck) return;

        // The winner of the trick leads the next, and drew first.
        const iWon = state.isOnTurn;
        const lastTwo = was.remainingCardsCount === 2;
        const mine = state.deck.find((card) => !was.deck.some((old) => old.id === card.id)) ?? null;
        const myHand = boxOf(document.querySelector('.santase-hand'));
        const theirHand = boxOf(document.querySelector('.opponent-hand'));
        if (!myHand || !theirHand) return;

        const firstFrom = prev.deck;
        const secondFrom = lastTwo && prev.trump ? prev.trump : prev.deck;
        const draws = [
            { to: iWon ? myHand : theirHand, from: firstFrom, sideways: false, mineLands: iWon },
            { to: iWon ? theirHand : myHand, from: secondFrom, sideways: lastTwo, mineLands: !iWon },
        ];

        setHeld({ mine: mine?.id ?? null, theirs: true });
        draws.forEach((draw, i) => {
            const leaves = i * SECOND_DRAW_MS;
            window.setTimeout(() => {
                fly(draw.from, draw.to, draw.sideways);
                playDealSound();
            }, leaves);
            window.setTimeout(() => setHeld((now) => draw.mineLands
                ? { ...now, mine: null }
                : { ...now, theirs: false }), leaves + DRAW_FLY_MS);
        });
        // Keyed on the table changing; the boxes are read as it is drawn.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state]);

    // A new game, or a username change, starts with nothing in the air.
    useLayoutEffect(() => {
        setHeld({ mine: null, theirs: false });
    }, [state?.gameId, username]);

    return held;
}
