import { t, tc } from '../i18n';
/**
 * How many times a player's time may run out in one game before the game is
 * lost: the third. The same in every game - santase and tabla
 * (`MAX_INACTIVITY` on the server), belot (`MISSED_TURNS_TO_FORFEIT`).
 */
export const MISSED_TURNS_ALLOWED = 3;

/**
 * Santase's and tabla's "still there?" card, after the timeout that raised
 * it: how many are left. Said every time, not only on the last, so nobody
 * learns the rule by losing to it.
 */
export function missedTurnsLeft(missed: number): string {
    const left = MISSED_TURNS_ALLOWED - missed;
    return tc('missed.left', left > 1 ? left : 1);
}

/**
 * Belot, where the table plays on: the bot played a turn for you. Counted
 * from what is left - a number of misses to go reads faster than a tally.
 */
export function playedForYou(missed: number): string {
    const left = MISSED_TURNS_ALLOWED - missed;
    return tc('missed.playedForYou', left > 1 ? left : 1);
}

/** Belot's last seconds of your turn, before the last miss. */
export function belotHurry(missed: number): string {
    return missed === 0
        ? t('missed.hurryFirst', { count: MISSED_TURNS_ALLOWED })
        : t('missed.hurry', { count: MISSED_TURNS_ALLOWED - missed });
}
