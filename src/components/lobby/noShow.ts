/**
 * What the result says when a two-player game ended before it began because
 * someone did not come to the table in time. Santase and табла say it the
 * same way.
 *
 * Whoever came wins; whoever did not is given nothing - no loss, no change to
 * their rank. If nobody came, the game is called off for both.
 */
export interface NoShowWords {
    /** The dialog's title. */
    title: string;
    /** What happened, in one line. */
    line: string;
    /** What it does to the rank. */
    note: string;
    /** Worn as a win: the trophy, not the flag. */
    won: boolean;
}

export function noShowWords(
    absent: string[] | null | undefined,
    you: string | null,
    opponent: string,
    friendly: boolean,
): NoShowWords | null {
    if (!absent || absent.length === 0) return null;
    const youCame = !you || !absent.includes(you);
    const theyCame = !absent.includes(opponent);

    if (youCame && !theyCame) {
        return {
            title: 'Победа!',
            line: `${opponent} не влезе в играта.`,
            note: friendly ? 'Приятелска игра: не влияе на ранга.' : 'Победата се брои за ранга ти.',
            won: true,
        };
    }
    if (!youCame && theyCame) {
        return {
            title: 'Играта приключи',
            line: 'Не влезе в играта навреме.',
            note: 'Не ти се брои загуба.',
            won: false,
        };
    }
    return {
        title: 'Играта е отменена',
        line: 'Никой не влезе в играта навреме.',
        note: 'Не се брои за никого.',
        won: false,
    };
}
