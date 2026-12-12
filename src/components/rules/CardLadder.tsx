import React from 'react';
import { t, TKey } from '../../i18n';

export interface LadderCard {
    rank: string;
    points: number;
}

interface CardLadderProps {
    /** What this order is, said once above it: „Коз“, „Некоз“. */
    caption: string;
    suit: '♠' | '♥' | '♦' | '♣';
    /** Strongest first. */
    cards: LadderCard[];
}

/**
 * The cards of one suit laid out strongest first, each with what it counts
 * underneath — the order a player has to learn, shown with the faces they
 * will hold rather than spelled out in words.
 *
 * Read aloud as a plain list: "Вале, 20 точки", so the picture costs a screen
 * reader nothing.
 */
const CardLadder: React.FC<CardLadderProps> = ({ caption, suit, cards }) => {
    const red = suit === '♥' || suit === '♦';
    return (
        <figure className="ladder">
            <figcaption className="ladder__caption">{caption}</figcaption>
            <ol className="ladder__cards">
                {cards.map(({ rank, points }) => (
                    <li key={rank} className="ladder__slot">
                        <span className={`ladder__card${red ? ' ladder__card--red' : ''}`} aria-hidden="true">
                            <span className="ladder__rank">{rank}</span>
                            <span className="ladder__suit">{suit}</span>
                        </span>
                        <span className="ladder__points">
                            <span className="sr-only">{rankName(rank)}, </span>
                            {points}
                            <span className="sr-only">{t('rules.points')}</span>
                        </span>
                    </li>
                ))}
            </ol>
        </figure>
    );
};

const RANKS = ['A', 'K', 'Q', 'J', '10', '9', '8', '7'];
const rankName = (rank: string): string => (RANKS.includes(rank) ? t(`rules.rank.${rank}` as TKey) : rank);

export default CardLadder;
