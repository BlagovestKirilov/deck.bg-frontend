import React, { useEffect, useState } from 'react';
import { t, tc } from '../../i18n';

/** Seconds left until an invitation runs out, counted down once a second. */
export function useSecondsLeft(expiresAt: string | undefined): number {
    const left = () => (expiresAt ? Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000)) : 0);
    const [seconds, setSeconds] = useState(left);
    useEffect(() => {
        setSeconds(left());
        const timer = window.setInterval(() => setSeconds(left()), 1000);
        return () => window.clearInterval(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [expiresAt]);
    return seconds;
}

/**
 * What the ring shows inside: the seconds under a minute, the minutes started
 * above it — "2:59" does not fit in a ring a thumb wide, and to the minute is
 * close enough while there are minutes left.
 */
function shortTime(seconds: number): string {
    return seconds < 60 ? String(seconds) : t('common.minutesShort', { count: Math.ceil(seconds / 60) });
}

/**
 * Time running out, drawn as a ring that empties, with what is left inside
 * it: one thing to read, where a spinner and a count were two.
 */
export const CountdownRing: React.FC<{ seconds: number; total: number }> = ({ seconds, total }) => {
    const r = 15;
    const around = 2 * Math.PI * r;
    const left = Math.max(0, Math.min(1, seconds / total));
    return (
        <span className="countdown-ring" role="timer" aria-label={tc('common.secondsLeft', seconds)}>
            <svg viewBox="0 0 36 36" aria-hidden="true">
                <circle className="countdown-ring__track" cx="18" cy="18" r={r} />
                <circle
                    className="countdown-ring__left"
                    cx="18"
                    cy="18"
                    r={r}
                    strokeDasharray={around}
                    strokeDashoffset={around * (1 - left)}
                />
            </svg>
            <span className="countdown-ring__count tabular" aria-hidden="true">{shortTime(seconds)}</span>
        </span>
    );
};
