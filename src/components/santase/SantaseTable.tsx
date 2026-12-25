import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import BelotCardFace from '../belot/BelotCardFace';
import ContractMark from '../belot/ContractMark';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import Modal from '../ui/Modal';
import { Card, GameState, Suit } from '../../types/game.types';
import { playerName, t } from '../../i18n';

/**
 * The сантасе table, laid with the belot table's own things: its cards, its
 * fans, its paper score plate, its pile in the middle and its count of a hand.
 * The two games share one look because they share the classes it is made of;
 * what only сантасе has (the deck, the 66) is in santase.css.
 */

/** How long a card that has just arrived is still new: as long as its turn takes. */
const ARRIVING_MS = 1200;

/**
 * How long a deal's result stays up. The next deck is cut within eight seconds
 * of the deal ending, or by the server, so this leaves its cutter time to.
 */
const RESULT_SHOWN_MS = 3000;

/** A decided trick lies this long, its winning card ringed, before it is taken... */
export const TRICK_HELD_MS = 900;
/** ...and is this long turning over and sliding onto its taker's pile. */
export const TRICK_TAKEN_MS = 420;

/** The game score on paper, in two columns. */
export const ScorePlate: React.FC<{
    mine: number;
    theirs: number;
    opponent: string;
}> = ({ mine, theirs, opponent }) => (
    <div
        className="belot__score santase__score"
        role="group"
        aria-label={t('santase.score', { mine, theirs, name: playerName(opponent) ?? '' })}
    >
        <span className="belot__score-col">
            <span className="belot__side">{t('santase.me')}</span>
            <span className="belot__points">{mine}</span>
        </span>
        <span className="belot__score-col">
            <span className="belot__side">{t('santase.you')}</span>
            <span className="belot__points">{theirs}</span>
        </span>
    </div>
);

/** The opponent's hand: backs, fanned from above the glass. */
export const Backs: React.FC<{ cards: number; label: string }> = ({ cards, label }) => (
    <span className="belot__backs opponent-hand" role="img" aria-label={label}>
        {Array.from({ length: cards }, (_, i) => (
            <span
                key={i}
                className="card-back"
                style={{ '--fan-step': i - (cards - 1) / 2 } as React.CSSProperties}
            />
        ))}
    </span>
);

/** Your hand, on the arc a belot hand is held in. */
export const Hand: React.FC<{
    cards: Card[];
    /** The move is yours; otherwise every card is dimmed. */
    onTurn: boolean;
    /** Nothing may be played just now, though the cards stay lit. */
    locked: boolean;
    /** The suit of the 20 or 40 just called: its king and queen are ringed. */
    called: Suit | null;
    onPlay: (card: Card) => void;
}> = ({ cards, onTurn, locked, called, onPlay }) => {
    // When each card arrived, so only a new one is turned over: a class left
    // on a card restarts its turn whenever sorting moves it in the page.
    const arrived = useRef(new Map<string, number>());
    const now = Date.now();
    const held = new Set(cards.map((card) => card.id));
    arrived.current.forEach((_, id) => { if (!held.has(id)) arrived.current.delete(id); });
    held.forEach((id) => { if (!arrived.current.has(id)) arrived.current.set(id, now); });

    return (
        <div className="belot__cards santase-hand" data-count={cards.length} data-reaction-avoid>
            {cards.map((card, i) => {
                const step = i - (cards.length - 1) / 2;
                const at = arrived.current.get(card.id) ?? 0;
                const isNew = now - at < ARRIVING_MS;
                const turn = cards.slice(0, i).filter((other) => arrived.current.get(other.id) === at).length;
                const playable = onTurn && card.isPlayable;
                const ringed = called === card.suit && (card.rank === 'KING' || card.rank === 'QUEEN');
                return (
                    <span
                        key={card.id}
                        className={['belot__held', isNew ? 'is-dealt' : '', ringed ? 'is-called' : '']
                            .filter(Boolean).join(' ')}
                        style={{ '--fan-step': step, '--fan-arc': step * step, '--deal-i': turn } as React.CSSProperties}
                    >
                        <span className="belot__flip">
                            <BelotCardFace
                                card={card}
                                muted={!playable}
                                onPlay={playable && !locked ? () => onPlay(card) : undefined}
                            />
                            {isNew && <span className="card-back belot__flip-back" aria-hidden="true" />}
                        </span>
                    </span>
                );
            })}
        </div>
    );
};

/**
 * The two cards on the table, thrown one over the other from the side each was
 * played from. Once it is decided the winning card is ringed and on top; then
 * the two are squared up, turned face down and slid onto the pile of whoever
 * took them. A server that does not count tricks has no piles: there the two
 * are swept off to their taker's side, as at the belot table.
 */
export const Trick: React.FC<{
    mine?: Card;
    theirs?: Card;
    takenBy: 'you' | 'partner' | null;
    /** There are piles for it to go to. */
    piles: boolean;
    /** It is on its pile, which now shows it. */
    landed: boolean;
}> = ({ mine, theirs, takenBy, piles, landed }) => {
    // Whose card was down first lies under the other. Known only from having
    // seen it alone; opened with both down, yours is taken to be the answer.
    const theyLed = useRef(true);
    if (mine && !theirs) theyLed.current = false;
    if (theirs && !mine) theyLed.current = true;

    const down = [
        { place: 'partner' as const, card: theirs },
        { place: 'you' as const, card: mine },
    ];
    if (!theyLed.current) down.reverse();

    // Where the pile is depends on the screen, so the way there is measured
    // from the table itself, as the trick is decided.
    const trick = useRef<HTMLDivElement>(null);
    const toPile = piles && !!takenBy;
    useLayoutEffect(() => {
        const el = trick.current;
        const pile = document.querySelector(`.santase__pile--${takenBy}`);
        if (!toPile || !el || !pile) return;
        // Measuring makes the browser start the flight, with the way to the
        // last trick's pile still set: it was then painted going there, though
        // the way was put right a moment later. So it is held until it is set.
        el.style.animation = 'none';
        const from = el.getBoundingClientRect();
        const to = pile.getBoundingClientRect();
        const card = el.querySelector<HTMLElement>('.belot__played')!.offsetWidth;
        el.style.setProperty('--collect-x', `${to.left + to.width / 2 - from.left - from.width / 2}px`);
        el.style.setProperty('--collect-y', `${to.top + to.height / 2 - from.top - from.height / 2}px`);
        el.style.setProperty('--collect-scale', `${to.width / card}`);
        el.style.animation = '';
    }, [toPile, takenBy]);

    return (
        <div
            ref={trick}
            className={[
                'belot__trick',
                takenBy ? `is-collected belot__trick--to-${takenBy}` : '',
                toPile ? 'is-piled' : '',
                toPile && landed ? 'is-landed' : '',
            ].filter(Boolean).join(' ')}
            style={{ '--held-for': `${TRICK_HELD_MS}ms`, '--taken-for': `${TRICK_TAKEN_MS}ms` } as React.CSSProperties}
        >
            <div className="belot__played">
                {down.map(({ place, card }) => card && (
                    <span
                        key={card.id}
                        className={`belot__played-card belot__played-card--${place} ${takenBy === place ? 'is-taken' : ''}`}
                    >
                        <span className="santase__turn">
                            <BelotCardFace card={card} size="table" />
                            {toPile && <span className="card-back santase__turn-back" aria-hidden="true" />}
                        </span>
                    </span>
                ))}
            </div>
        </div>
    );
};

/**
 * The tricks a player has taken in this deal, face down beside them, a layer
 * for each. How many, and nothing of what is in them: counting to 66 is the
 * game. Before the first trick there is no pile, only its place - which is
 * where the first one is slid to.
 */
export const Pile: React.FC<{ of: 'you' | 'partner'; tricks: number; label: string }> = ({ of, tricks, label }) => {
    // A new deal takes the pile away with its last count still on it.
    const last = useRef(tricks);
    if (tricks > 0) last.current = tricks;
    const layers = tricks || last.current;

    return (
        <div
            className={`santase__pile santase__pile--${of} ${tricks ? '' : 'is-empty'}`}
            role={tricks ? 'img' : undefined}
            aria-label={tricks ? label : undefined}
            aria-hidden={tricks ? undefined : true}
            title={tricks ? label : undefined}
        >
            <span className="santase__pile-cards">
                {Array.from({ length: layers }, (_, i) => (
                    <span
                        key={i}
                        className="card-back"
                        style={{ '--layer': i, '--turn': `${PILE_TURNS[i % PILE_TURNS.length]}deg` } as React.CSSProperties}
                    />
                ))}
                {layers > 0 && (
                    <span
                        key={`count-${layers}`}
                        className="santase__left santase__pile-count"
                        style={{ '--layer': layers - 1 } as React.CSSProperties}
                    >
                        {layers}
                    </span>
                )}
            </span>
        </div>
    );
};

/** How each trick lies on the one before it: put down by hand, not stacked by a machine. */
const PILE_TURNS = [-4, 5, -1, 3, -6, 2];

/**
 * The deck with the trump under it. Once it is closed the trump is face down,
 * and its suit lies on the deck in place of the count: nobody draws any more,
 * so how many are left says nothing, and the suit still decides every trick.
 */
export const Deck: React.FC<{
    trump: Card;
    trumpName: string;
    left: number;
    closed: boolean;
    /** The trump is being turned up, as a new deal is laid down. */
    turning: boolean;
    /** The rest of the deck lies across the trump. */
    pile: boolean;
    /** You may swap the nine or close the deck now. */
    usable: boolean;
    onTrump: () => void;
    onPile: () => void;
}> = ({ trump, trumpName, left, closed, turning, pile, usable, onTrump, onPile }) => (
    <div className={`deck-cluster ${usable ? '' : 'is-idle'}`}>
        <div
            className={`trump-slot ${turning ? 'is-turning' : ''}`}
            role="img"
            aria-label={closed ? `${t('santase.closedDeck')}. ${trumpName}` : trumpName}
            onClick={usable ? onTrump : undefined}
        >
            {closed
                ? <span className="card-back santase__trump-back" />
                : <BelotCardFace card={trump} size="table" />}
        </div>
        {pile && (
            <div className="deck-pile" onClick={usable ? onPile : undefined}>
                {closed
                    ? <span className="santase__closed-suit" aria-hidden="true"><ContractMark contract={trump.suit} /></span>
                    : <span className="santase__left">{left}</span>}
            </div>
        )}
    </div>
);

/** Whose trick it is, kept for as long as its two cards are on the table. */
export function useTrickTaker(state: GameState | null): string | null {
    const taken = useRef<{ cards: string; by: string } | null>(null);
    if (!state?.playedCard || !state.opponentPlayedCard) return null;
    // The deal's result comes with the same two cards and no taker: forgotten
    // there, a pile already swept away came back under the result.
    const cards = `${state.playedCard.id}:${state.opponentPlayedCard.id}`;
    if (state.trickTakenBy) taken.current = { cards, by: state.trickTakenBy };
    return taken.current?.cards === cards ? taken.current.by : null;
}

export interface TricksTaken {
    mine: number;
    theirs: number;
    /** The trick on the table has reached its pile and is counted in it. */
    landed: boolean;
}

/**
 * How many tricks each has, as the piles show it: the one being taken is
 * counted when it lands, not when the server says so. Null from a server that
 * does not send them.
 */
export function useTricksTaken(state: GameState | null, takenBy: string | null, username: string): TricksTaken | null {
    const cards = state && takenBy ? `${state.playedCard?.id}:${state.opponentPlayedCard?.id}` : null;
    const [landed, setLanded] = useState<string | null>(null);
    const before = useRef<{ cards: string; first: number; second: number } | null>(null);

    useEffect(() => {
        if (!cards) return;
        const timer = window.setTimeout(() => setLanded(cards), TRICK_HELD_MS + TRICK_TAKEN_MS);
        return () => window.clearTimeout(timer);
    }, [cards]);

    if (!state || state.firstPlayerTricks === undefined || state.secondPlayerTricks === undefined) return null;
    let first = state.firstPlayerTricks;
    let second = state.secondPlayerTricks;
    const isDown = !!cards && landed === cards;
    if (cards) {
        // The deal's result comes with the last trick still out and already
        // counted: the count from before it is the one it is added to.
        if (before.current?.cards !== cards) before.current = { cards, first, second };
        const byFirst = takenBy === state.firstPlayerUsername;
        first = before.current.first + (isDown && byFirst ? 1 : 0);
        second = before.current.second + (isDown && !byFirst ? 1 : 0);
    }
    const iAmFirst = state.firstPlayerUsername === username;
    return { mine: iAmFirst ? first : second, theirs: iAmFirst ? second : first, landed: isDown };
}

export interface DealOver {
    winner: string;
    p1Name: string;
    p1Score: number;
    p2Name: string;
    p2Score: number;
    /** The game points the deal gave its winner: 1, 2 or 3. */
    gained: number;
}

/** The count of a deal, on the plate a belot hand is counted on. Takes itself away. */
export const DealResult: React.FC<{ result: DealOver; me: string; onClose: () => void }> = ({ result, me, onClose }) => {
    // The table re-renders under it, and each time hands over a new onClose:
    // the count is timed from when it came up, not from the last of those.
    const close = useRef(onClose);
    close.current = onClose;
    useEffect(() => {
        const timer = window.setTimeout(() => close.current(), RESULT_SHOWN_MS);
        return () => window.clearTimeout(timer);
    }, []);

    const won = result.winner === me;
    const iAmFirst = result.p1Name === me;
    const mine = iAmFirst ? result.p1Score : result.p2Score;
    const theirs = iAmFirst ? result.p2Score : result.p1Score;

    return (
        <Modal
            label={t('santase.dealOver')}
            closeButton={false}
            initialFocus="dialog"
            width="narrow"
            className="hand-result"
            onClose={onClose}
            actions={<Button variant="ghost" onClick={onClose}>{t('game.continue')}</Button>}
        >
            <div className="hand-result__body">
                <p className="hand-result__called">
                    <span className="belot__said hand-result__contract">
                        <Icon name={won ? 'trophy' : 'flag'} size={18} />
                        {won ? t('santase.youTook') : t('santase.theyTook', { name: result.winner })}
                    </span>
                </p>
                <div className="hand-result__grid">
                    <span aria-hidden="true" />
                    <span className="hand-result__head">{t('santase.me')}</span>
                    <span className="hand-result__head hand-result__head--theirs">{t('santase.you')}</span>

                    <span className="hand-result__label">{t('santase.points')}</span>
                    <span className="hand-result__cell">{mine}</span>
                    <span className="hand-result__cell hand-result__cell--theirs">{theirs}</span>

                    {result.gained > 0 && (
                        <>
                            <span className="hand-result__rule" aria-hidden="true" />
                            <span className="hand-result__label hand-result__label--written">{t('santase.toGame')}</span>
                            <span className="hand-result__cell hand-result__cell--written">{won ? result.gained : 0}</span>
                            <span className="hand-result__cell hand-result__cell--written hand-result__cell--theirs">
                                {won ? 0 : result.gained}
                            </span>
                        </>
                    )}
                </div>
                <span
                    className="hand-result__fuse"
                    style={{ '--shown-for': `${RESULT_SHOWN_MS}ms` } as React.CSSProperties}
                    aria-hidden="true"
                />
            </div>
        </Modal>
    );
};
