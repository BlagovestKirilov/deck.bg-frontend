import { ReactionCode } from '../utils/reactions';
import apiClient from './apiClient';
import { track } from './analytics';
import { isGuestSession } from './siteStatus';
import { BelotBidKind, BelotCard, BelotContract, BelotProfile, BelotState } from '../types/belot.types';

/**
 * Belot. Every call answers 202 with an empty body: what the player is waiting
 * for arrives on the socket, at `/topic/belot/{username}`.
 *
 * Unlike сантасе and табла there is no search topic — the state itself is the
 * answer to searching, because a table is found and a hand dealt in the same
 * breath.
 */
export const belotService = {
    /** Sit down: at the table this player already has, or at one short of four. */
    search: () => {
        track('search', { game: 'belot' });
        return apiClient.post('/belot/search');
    },

    /**
     * A table with the computer at it: practice - you and three computers -
     * or, with `fill`, the table you are waiting at with its free seats taken
     * by computers. Neither counts for the rank. The state is the answer.
     */
    searchBot: (fill: boolean) => {
        track('bot_game', { game: 'belot', fill, guest: isGuestSession() });
        return apiClient.post('/belot/search-bot', null, { params: { fill } });
    },

    /**
     * This seat's view: 200 with it, also sent on the socket, or 204 at no
     * table. A server from before the view was in the answer says 202 and
     * sends it on the socket only.
     */
    getState: () => apiClient.get<BelotState | ''>('/belot/state'),

    bid: (kind: BelotBidKind, contract?: BelotContract) =>
        apiClient.post('/belot/bid', { kind, contract: contract ?? null }),

    /**
     * A card, with what is said as it is played: `announce`, the key of the
     * announcement chosen with the first card; `belote: false` to play a
     * belote card without saying it. Left out, the server announces the
     * richest and says every belote.
     */
    play: (card: BelotCard, said?: { announce?: string; belote?: boolean }) =>
        apiClient.post('/belot/play', { card, ...said }),

    /**
     * The clock on screen has reached nought. The server acts for whoever ran
     * out straight away instead of on its next sweep, and ignores the call if
     * its own deadline has not passed.
     */
    timeout: () => apiClient.post('/belot/timeout'),
    /** This screen is connected and has shown who sits where. */
    ready: () => apiClient.post('/belot/ready'),

    /** Cut the deck at this card, counted from the top, when it is yours to cut. */
    cut: (at: number) => apiClient.post('/belot/cut', { at }),

    /**
     * Get up from a table still waiting for its fourth player — back to the
     * games. A table already being played is not left this way.
     */
    leave: () => apiClient.post('/belot/leave'),

    /**
     * Give up the game: it goes to the other pair, costs whoever gave up twice
     * the rating, and counts as a win for their partner.
     *
     * Safe to call twice: a table that is already over is left alone.
     */
    surrender: () => apiClient.post('/belot/surrender'),
    /** A reaction to the table; all four see it. */
    react: (reaction: ReactionCode) => apiClient.post('/belot/react', { reaction }),

    /**
     * This player's belot record.
     *
     * Its own endpoint: belot keeps its own tables, so the profile page and
     * the lobby ask both sides and put the answers together.
     */
    profile: (signal?: AbortSignal) =>
        apiClient.get<BelotProfile>('/belot/profile', { signal }).then((response) => response.data),
};
