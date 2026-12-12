import React from 'react';
import { BelotDeclarationKind, BelotSeatName, BelotState } from '../../types/belot.types';
import { Sound } from '../../utils/sounds';
import { t } from '../../i18n';

/**
 * What each one is called out as at a table.
 *
 * Not the textbook names: a Bulgarian table says терца, 50, 100, каре and
 * белот, and those are what a player is listening for. The lengths of the
 * sequences are how the engine thinks about them, not how anyone says them.
 */
const KINDS: BelotDeclarationKind[] = ['TERZ', 'QUARTE', 'QUINTE', 'CARRE', 'BELOTE'];
const kindWord = (kind: BelotDeclarationKind): string => t(`belot.kind.${kind}`);
const kindOf = (word: string): BelotDeclarationKind | undefined => KINDS.find((each) => kindWord(each) === word);

/** The recording of each, said the way the word above is. */
const KIND_SOUND: Record<BelotDeclarationKind, Sound> = {
    TERZ: 'terz',
    QUARTE: 'quarte',
    QUINTE: 'quinte',
    CARRE: 'carre',
    BELOTE: 'belote',
};

/** The recording for an announcement as it is shown, or none for a word that has none. */
export function soundOfAnnouncement(word: string): Sound | undefined {
    const kind = kindOf(word);
    return kind && KIND_SOUND[kind];
}

/**
 * Two of the same, said the way the table says it: "Две карета", not
 * "Каре + Каре". Eight cards hold two of a kind at most.
 */
const twoOf = (word: string): string | undefined => {
    const kind = kindOf(word);
    return kind && t(`belot.two.${kind}`);
};

/**
 * What a seat said, as one phrase: each kind once, a pair of the same in
 * the plural, in the order they were said — "Две терци + Белот".
 */
export function spoken(words: string[]): string {
    const counted = new Map<string, number>();
    words.forEach((word) => counted.set(word, (counted.get(word) ?? 0) + 1));
    return [...counted].map(([word, count]) => (count > 1 ? twoOf(word) ?? `${count} × ${word}` : word)).join(' + ');
}

/**
 * Who announced what, in the order the server listed it.
 *
 * Kept per seat rather than as one list, because an announcement belongs to
 * the player who made it: it is said out loud and the table hears it from
 * that chair.
 */
export function announcementsBySeat(state: BelotState): Map<BelotSeatName, string[]> {
    const bySeat = new Map<BelotSeatName, string[]>();

    state.declarations?.shown.forEach((declaration) => {
        const said = bySeat.get(declaration.seat) ?? [];
        said.push(kindWord(declaration.kind));
        bySeat.set(declaration.seat, said);
    });

    return bySeat;
}

/**
 * What one seat announced, next to that seat.
 *
 * Only what was said — "терца", not "терца in diamonds up to the king, worth
 * twenty, cancelled". At a table you announce that you have one and the table
 * takes your word for it; which of two terces is the better one is settled
 * when the cards are down, and the sheet has it afterwards. Showing the
 * winner mid-hand gave away both the answer and the cards behind it.
 */
const Announced: React.FC<{ said?: string[] }> = ({ said }) => {
    if (!said || said.length === 0) {
        return null;
    }

    // One bubble for everything said in the same breath, keyed on what it
    // says, so a second announcement pops in fresh rather than changing the
    // words inside a bubble that is already fading.
    const words = spoken(said);
    return (
        <span key={words} className="belot__said belot__said--announce" role="status">
            {words}
        </span>
    );
};

export default Announced;
