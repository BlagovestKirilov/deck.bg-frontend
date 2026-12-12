import React from 'react';
import { GameKey } from '../../types/user.types';
import { BelotArt, SantaseArt, TablaArt } from './GameArt';
import { t } from '../../i18n';

/** The games, as the hub and the admin page draw them: name, rule, picture, way in. */
export interface GameCard {
    key: GameKey;
    title: string;
    /** How the game is won. The title says which game it is; this says what
     *  you are trying to do, which is the part a newcomer does not know. */
    tagline: string;
    Art: React.FC;
    path: string;
}

/**
 * Title and tagline are read from the language files each time they are drawn
 * (getters), so every screen that lists the games follows the language without
 * a second list per language.
 */
export const GAMES: GameCard[] = [
    {
        key: 'BELOT',
        get title() { return t('games.BELOT.title'); },
        get tagline() { return t('games.BELOT.tagline'); },
        Art: BelotArt,
        path: '/play/belot',
    },
    {
        key: 'SANTASE',
        get title() { return t('games.SANTASE.title'); },
        get tagline() { return t('games.SANTASE.tagline'); },
        Art: SantaseArt,
        path: '/play/santase',
    },
    {
        key: 'TABLA',
        get title() { return t('games.TABLA.title'); },
        get tagline() { return t('games.TABLA.tagline'); },
        Art: TablaArt,
        path: '/play/tabla',
    },
];
