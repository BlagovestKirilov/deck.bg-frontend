import { useEffect, useState } from 'react';

/** Whole seconds from now until that moment, never less than none. */
const secondsUntil = (deadline: string): number =>
    Math.max(0, Math.ceil((new Date(deadline).getTime() - Date.now()) / 1000));

/**
 * Seconds left until a moment the server named, or null when there is none.
 *
 * Counts towards a timestamp rather than down from a duration. A phone that
 * locks stops running timers; on waking, a countdown resumes where it paused
 * and is wrong by however long the screen was off, while a clock that reads
 * the wall against a fixed instant is simply right again.
 *
 * The count is kept with the deadline it was read for. A new deadline is
 * counted from its very first render: the seconds left of the one before it
 * passed for its own there, so whoever spoke first after a cut was warned -
 * and their phone buzzed - that a turn just begun was running out.
 */
export function useCountdown(deadline: string | null | undefined): number | null {
    const [read, setRead] = useState<{ deadline: string; left: number } | null>(null);

    useEffect(() => {
        if (!deadline) return undefined;

        // The same second twice changes nothing on the screen, so it is not
        // a new state: the table is drawn again once a second, not twice.
        const tick = () => {
            const left = secondsUntil(deadline);
            setRead((last) => (last?.deadline === deadline && last.left === left ? last : { deadline, left }));
        };

        tick();
        const id = setInterval(tick, 500);
        return () => clearInterval(id);
    }, [deadline]);

    if (!deadline) return null;
    return read?.deadline === deadline ? read.left : secondsUntil(deadline);
}
