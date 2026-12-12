import { t } from '../../i18n';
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
            title: t('noShow.wonTitle'),
            line: t('noShow.wonLine', { opponent }),
            note: friendly ? t('noShow.friendly') : t('noShow.counts'),
            won: true,
        };
    }
    if (!youCame && theyCame) {
        return {
            title: t('noShow.overTitle'),
            line: t('noShow.overLine'),
            note: t('noShow.overNote'),
            won: false,
        };
    }
    return {
        title: t('noShow.cancelTitle'),
        line: t('noShow.cancelLine'),
        note: t('noShow.cancelNote'),
        won: false,
    };
}
