import { t, TKey } from '../i18n';

const RANKS = ['ACE', 'TEN', 'KING', 'QUEEN', 'JACK', 'NINE', 'EIGHT', 'SEVEN'];
const SUITS = ['SPADES', 'HEARTS', 'DIAMONDS', 'CLUBS'];

/** A rank in words — "Асо", "Ace" — or the code itself if it is not one. */
export const rankWord = (rank: string): string =>
    RANKS.includes(rank) ? t(`card.rank.${rank}` as TKey) : rank;

/** A suit in words — "пика", "spades" — or nothing if it is not one. */
export const suitWord = (suit: string): string =>
    SUITS.includes(suit) ? t(`card.suit.${suit}` as TKey) : '';

/** "Асо пика" / "Ace of spades": a card said in words, for a screen reader. */
export const cardName = (rank: string, suit: string): string =>
    t('card.name', { rank: rankWord(rank), suit: suitWord(suit) }).trim();
