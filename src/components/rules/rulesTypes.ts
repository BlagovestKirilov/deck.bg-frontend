import React from 'react';

export type RulesKey = 'belot' | 'santase' | 'tabla';

export interface RulesSection {
    /** The anchor, so a section can be linked to: /rules/belot#anons. */
    id: string;
    title: string;
    body: React.ReactNode;
}

/** One game's rule sheet. */
export interface GameRules {
    key: RulesKey;
    name: string;
    /** The browser tab and the search result: what someone typed to find it. */
    docTitle: string;
    /** What the game is, in two sentences: who plays, and how it is won. */
    intro: string;
    /** The few facts a newcomer asks first, as term and answer. */
    facts: [string, string][];
    sections: RulesSection[];
    /** How DECK.bg runs the game: clocks, missed turns, what counts for rank. */
    house: React.ReactNode;
}
