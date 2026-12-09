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
    return left > 1 ? `Остават ти ${left} пропуска.` : 'Това е последният ти пропуск.';
}

/**
 * Belot, where the table plays on: the bot played a turn for you. Counted
 * from what is left - a number of misses to go reads faster than a tally.
 */
export function playedForYou(missed: number): string {
    const left = MISSED_TURNS_ALLOWED - missed;
    return left > 1
        ? `Ботът изигра вместо теб. Още ${left} пропуска и губиш играта.`
        : 'Ботът изигра вместо теб. При следващ пропуск губиш играта.';
}

/** Belot's last seconds of your turn, before the last miss. */
export function belotHurry(missed: number): string {
    return missed === 0
        ? `Изиграй, иначе ботът ще играе вместо теб. При ${MISSED_TURNS_ALLOWED} пропуснати хода губиш играта.`
        : `Изиграй, иначе ботът ще играе вместо теб. Още ${MISSED_TURNS_ALLOWED - missed} пропуска и губиш играта.`;
}
