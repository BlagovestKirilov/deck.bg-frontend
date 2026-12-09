import { useEffect, useRef, useState } from 'react';
import '../../styles/match-intro.css';

export type IntroPlace = 'top' | 'bottom' | 'left' | 'right';

export interface IntroPlayer {
    name: string;
    /** Where their seat is at the table that is about to show. */
    place: IntroPlace;
    /** A word under the name: компютър, партньор. */
    note?: string;
    you?: boolean;
}

/** How long the names stay before they go to their seats: three seconds
    in all, with the way out. */
const HOLD_MS = 2700;
/** The way out, as the overlay's own transition in match-intro.css. */
const LEAVE_MS = 320;

function reducedMotion(): boolean {
    try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
        return false;
    }
}

/**
 * The moment between finding a game and the table: who is playing whom, each
 * name where that player's seat will be. It covers the table, never holds it
 * up — the game is live underneath and its clocks run — and a tap or any key
 * sends it away at once.
 */
export default function MatchIntro({ players, line, onDone }: {
    players: IntroPlayer[];
    /** Said between the names: срещу for two, the start of the game for four. */
    line: string;
    onDone: () => void;
}) {
    const [leaving, setLeaving] = useState(false);
    const finish = useRef(onDone);
    finish.current = onDone;

    useEffect(() => {
        const hold = window.setTimeout(() => setLeaving(true), reducedMotion() ? HOLD_MS + LEAVE_MS : HOLD_MS);
        return () => window.clearTimeout(hold);
    }, []);

    useEffect(() => {
        if (!leaving) return;
        const gone = window.setTimeout(() => finish.current(), reducedMotion() ? 0 : LEAVE_MS);
        return () => window.clearTimeout(gone);
    }, [leaving]);

    useEffect(() => {
        const skip = () => setLeaving(true);
        window.addEventListener('keydown', skip);
        return () => window.removeEventListener('keydown', skip);
    }, []);

    const four = players.length > 2;
    const said = four
        ? `${line}. ${players.map((p) => p.note ? `${p.name}, ${p.note}` : p.name).join('; ')}.`
        : `${players.find((p) => !p.you)?.name ?? ''} ${line} ${players.find((p) => p.you)?.name ?? ''}.`;

    return (
        <div
            className={`lobby match-intro${four ? ' match-intro--four' : ''}${leaving ? ' is-leaving' : ''}`}
            onPointerDown={() => setLeaving(true)}
            role="status"
            aria-live="polite"
        >
            <span className="sr-only">{said}</span>
            {players.map((p) => (
                <div key={p.place} className={`match-intro__player match-intro__player--${p.place}${p.you ? ' is-you' : ''}`} aria-hidden="true">
                    <span className="match-intro__name">{p.name}</span>
                    {p.note && <span className="match-intro__note">{p.note}</span>}
                </div>
            ))}
            <div className="match-intro__line" aria-hidden="true">
                <span>{line}</span>
            </div>
        </div>
    );
}
