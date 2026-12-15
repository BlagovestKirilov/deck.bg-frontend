import { ReactionCode } from '../utils/reactions';
import apiClient from './apiClient';
import { track } from './analytics';
import { isGuestSession } from './siteStatus';
import { ActiveGameResponse } from '../types/game.types';

/**
 * Обикновена табла. Same shape as gameService: every call returns 202 with an
 * empty body and the real state arrives over STOMP.
 */
export const tablaService = {
    searchGame: () => {
        track('search', { game: 'tabla' });
        return apiClient.post('/tabla/search');
    },
    /** Leaves the queue. */
    cancelSearch: () => apiClient.post('/tabla/cancel-search'),

    /**
     * A game against the computer: practice, which counts for nothing, or -
     * `ranked`, offered after a search nobody answered - one that counts for
     * the rank. The game is announced on the search topic, as a found
     * opponent is.
     */
    searchBot: (ranked: boolean) => {
        track('bot_game', { game: 'tabla', ranked, guest: isGuestSession() });
        return apiClient.post('/tabla/search-bot', null, { params: { ranked } });
    },

    getInitialState: () => apiClient.get('/tabla/state'),

    /**
     * The game this player is already in: 200 with its id, or 204. A server
     * from before the id was in the answer says 202 and sends the id on the
     * search topic instead.
     */
    getActiveGame: () => apiClient.get<ActiveGameResponse | ''>('/tabla/active'),

    /** This player's die of the opening roll — who starts. */
    openingThrow: () => apiClient.post('/tabla/opening-throw'),
    roll: () => apiClient.post('/tabla/roll'),

    /** `from` is 1..24, or 25 for the bar. The destination is derived server-side. */
    move: (from: number, die: number) => apiClient.post('/tabla/move', { from, die }),

    undo: () => apiClient.post('/tabla/undo'),

    confirm: () => apiClient.post('/tabla/confirm'),

    surrender: () => apiClient.post('/tabla/surrender'),
    /** A reaction to the table; both players see it. */
    react: (reaction: ReactionCode) => apiClient.post('/tabla/react', { reaction }),

    inactivity: () => apiClient.post('/tabla/inactivity'),
    /** This screen is connected and has shown who is playing whom. */
    ready: () => apiClient.post('/tabla/ready'),

    extendTime: () => apiClient.post('/tabla/extend-time'),
};
