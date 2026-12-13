import React, { useEffect, useRef, useState } from 'react';
import '../../styles/match-intro.css';
import { playerName } from '../../i18n';

export type IntroPlace = 'top' | 'bottom' | 'left' | 'right';

export interface IntroPlayer {
    name: string;
    /** Where their seat is at the table that is about to show. */
    place: IntroPlace;
    /** A word under the name: компютър, партньор. */
    note?: string;
    you?: boolean;
}

/**
 * How long the names are shown before this screen says it is at the table:
 * with the way out, the intro's three seconds.
 */
const SHOWN_MS = 2700;
/** The way out, as the overlay's own transition in match-intro.css. */
const LEAVE_MS = 320;
/**
 * A server that stopped holding the game without saying so - it restarted -
 * sends nothing more. The table is shown regardless after this long; the
 * server itself gives up waiting for a missing player well before.
 */
const GIVE_UP_MS = 20_000;
/**
 * How long the server waits for everyone before it ends the game for whoever
 * has not come: StartGate.LONGEST. Counted here from when the intro opened,
 * which is when the game was found - close enough for the line to burn down by.
 */
const NO_SHOW_MS = 10_000;

function reducedMotion(): boolean {
    try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
        return false;
    }
}

/**
 * The moment between finding a game and the table: who is playing whom, each
 * name where that player's seat will be.
 *
 * The game does not start under it. Once the names have been shown and the
 * screen is connected, it tells the server it is at the table; the server
 * starts the game when every player has, and only then does the intro leave.
 * Nothing can be played before - so it cannot be skipped either.
 */
export default function MatchIntro({ players, line, waitingLine, waitingNote, starting, connected, onReady, onDone }: {
    players: IntroPlayer[];
    /** Said between the names: срещу for two, the start of the game for four. */
    line: string;
    /** Said instead once this screen is ready and the others are not yet. */
    waitingLine: string;
    /** Under it while waiting: what happens to whoever does not come. */
    waitingNote: string;
    /** The server still holds the game. */
    starting: boolean;
    /** The game's socket is up: this screen will hear the start. */
    connected: boolean;
    onReady: () => Promise<unknown>;
    onDone: () => void;
}) {
    const [shown, setShown] = useState(false);
    const [gaveUp, setGaveUp] = useState(false);
    const opened = useRef(Date.now());
    const told = useRef(false);
    const finish = useRef(onDone);
    finish.current = onDone;
    const ready = useRef(onReady);
    ready.current = onReady;

    useEffect(() => {
        const t = window.setTimeout(() => setShown(true), SHOWN_MS);
        const g = window.setTimeout(() => setGaveUp(true), GIVE_UP_MS);
        return () => {
            window.clearTimeout(t);
            window.clearTimeout(g);
        };
    }, []);

    // At the table: the names have been seen, and the start will be heard.
    useEffect(() => {
        if (!shown || !connected || told.current) return;
        told.current = true;
        ready.current().catch(() => {
            // Not heard: let it be said again on the next connection.
            told.current = false;
        });
    }, [shown, connected]);

    const leaving = (shown && !starting) || gaveUp;

    useEffect(() => {
        if (!leaving) return;
        const gone = window.setTimeout(() => finish.current(), reducedMotion() ? 0 : LEAVE_MS);
        return () => window.clearTimeout(gone);
    }, [leaving]);

    const four = players.length > 2;
    const said = four
        ? `${line}. ${players.map((p) => p.note ? `${playerName(p.name)}, ${p.note}` : playerName(p.name)).join('; ')}.`
        : `${playerName(players.find((p) => !p.you)?.name) ?? ''} ${line} ${playerName(players.find((p) => p.you)?.name) ?? ''}.`;
    const waiting = shown && starting && !gaveUp;
    // While waiting, the seam burns down to the word: the time the others
    // have left to come.
    const [left, setLeft] = useState(NO_SHOW_MS);
    useEffect(() => {
        if (waiting) setLeft(Math.max(0, NO_SHOW_MS - (Date.now() - opened.current)));
    }, [waiting]);

    return (
        <div
            className={`lobby match-intro${four ? ' match-intro--four' : ''}${leaving ? ' is-leaving' : ''}`}
            role="status"
            aria-live="polite"
        >
            <span className="sr-only">{waiting ? `${waitingLine} ${waitingNote}` : said}</span>
            {players.map((p) => (
                <div key={p.place} className={`match-intro__player match-intro__player--${p.place}${p.you ? ' is-you' : ''}`} aria-hidden="true">
                    <span className="match-intro__name">{playerName(p.name)}</span>
                    {p.note && <span className="match-intro__note">{p.note}</span>}
                </div>
            ))}
            <div
                className={`match-intro__line${waiting ? ' is-waiting' : ''}`}
                style={{ '--wait-left': `${left}ms` } as React.CSSProperties}
                aria-hidden="true"
            >
                <span key={waiting ? 'waiting' : 'line'}>{waiting ? waitingLine : line}</span>
            </div>
            {waiting && <p className="match-intro__warn" aria-hidden="true">{waitingNote}</p>}
        </div>
    );
}
