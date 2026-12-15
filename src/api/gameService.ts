import { ReactionCode } from '../utils/reactions';
import apiClient from './apiClient';
import { track } from './analytics';
import { isGuestSession } from './siteStatus';
import { ActiveGameResponse } from '../types/game.types';

export const gameService = {
    searchGame: () => {
        track('search', { game: 'santase' });
        return apiClient.post('/santase/search');
    },

    /** Leaves the queue. */
    cancelSearch: () => apiClient.post('/santase/cancel-search'),

    /**
     * A game against the computer: practice, which counts for nothing, or -
     * `ranked`, offered after a search nobody answered - one that counts for
     * the rank. The game is announced on the search topic, as a found
     * opponent is.
     */
    searchBot: (ranked: boolean) => {
        track('bot_game', { game: 'santase', ranked, guest: isGuestSession() });
        return apiClient.post('/santase/search-bot', null, { params: { ranked } });
    },

    /** Cut the deck of a new deal, when this player leads it: `at` 2..22 of the 24. */
    cut: (at: number) =>
        apiClient.post('/santase/cut', {at}),

    playCard: (cardId: string) =>
        apiClient.post('/santase/play-card', {cardId}),

    announce: (cardId: string) =>
        apiClient.post('/santase/announce', {cardId}),

    replaceCard: () =>
        apiClient.post('/santase/replace-card'),

    closeDeck: () =>
        apiClient.post('/santase/close-deck'),

    finishDeal: () =>
        apiClient.post('/santase/finish-deal'),

    getInitialState: () =>
        apiClient.get(`/santase/state`),

    /**
     * The game this player is already in: 200 with its id, or 204. A server
     * from before the id was in the answer says 202 and sends the id on the
     * search topic instead.
     */
    getActiveGame: () =>
        apiClient.get<ActiveGameResponse | ''>('/santase/active'),

    surrender: () =>
        apiClient.post(`/santase/surrender`),

    /** A reaction to the table; both players see it. */
    react: (reaction: ReactionCode) =>
        apiClient.post('/santase/react', { reaction }),

    /** This screen is connected and has shown who is playing whom. */
    ready: () => apiClient.post('/santase/ready'),

    inactivity: () =>
        apiClient.post('/santase/inactivity'),

    extendTime: () =>
        apiClient.post('/santase/extend-time')
};