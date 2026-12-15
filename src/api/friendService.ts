import apiClient from './apiClient';
import { track } from './analytics';
import {
    ChallengeAcceptedResponse, ChallengeGame, FriendRanksResponse, FriendSearchResponse, FriendsResponse, TableRole,
} from '../types/friends.types';

/**
 * Friends and challenges. Every change answers with the page as it now
 * stands, so the screen never asks twice.
 */
export const friendService = {
    page: async (signal?: AbortSignal): Promise<FriendsResponse> =>
        (await apiClient.get<FriendsResponse>('/friends', { signal })).data,

    /** A friend's record at every game: asked for only when the friend is opened. */
    ranks: async (username: string, signal?: AbortSignal): Promise<FriendRanksResponse> =>
        (await apiClient.get<FriendRanksResponse>(`/friends/${encodeURIComponent(username)}/ranks`, { signal })).data,

    search: async (typed: string, signal?: AbortSignal): Promise<FriendSearchResponse> =>
        (await apiClient.get<FriendSearchResponse>('/friends/search', { params: { q: typed }, signal })).data,

    request: async (username: string): Promise<FriendsResponse> =>
        (await apiClient.post<FriendsResponse>('/friends/requests', { username })).data,

    accept: async (id: string): Promise<FriendsResponse> =>
        (await apiClient.post<FriendsResponse>(`/friends/requests/${id}/accept`)).data,

    decline: async (id: string): Promise<FriendsResponse> =>
        (await apiClient.post<FriendsResponse>(`/friends/requests/${id}/decline`)).data,

    remove: async (username: string): Promise<FriendsResponse> =>
        (await apiClient.delete<FriendsResponse>(`/friends/${encodeURIComponent(username)}`)).data,

    challenge: async (username: string, game: ChallengeGame): Promise<FriendsResponse> => {
        const { data } = await apiClient.post<FriendsResponse>('/friends/challenges', { username, game });
        track('challenge_sent', { game: game.toLowerCase() });
        return data;
    },

    acceptChallenge: async (id: string): Promise<ChallengeAcceptedResponse> =>
        (await apiClient.post<ChallengeAcceptedResponse>(`/friends/challenges/${id}/accept`)).data,

    declineChallenge: async (id: string): Promise<FriendsResponse> =>
        (await apiClient.post<FriendsResponse>(`/friends/challenges/${id}/decline`)).data,

    cancelChallenge: async (id: string): Promise<FriendsResponse> =>
        (await apiClient.delete<FriendsResponse>(`/friends/challenges/${id}`)).data,

    /** Gathers a belot table: three friends asked to the seats around you. */
    gatherTable: async (partner: string, left: string, right: string): Promise<FriendsResponse> => {
        const { data } = await apiClient.post<FriendsResponse>('/friends/tables', { game: 'BELOT', partner, left, right });
        track('table_invite', { game: 'belot' });
        return data;
    },

    acceptTable: async (id: string): Promise<FriendsResponse> =>
        (await apiClient.post<FriendsResponse>(`/friends/tables/${id}/accept`)).data,

    /** Turns down a seat, or gets up from one taken earlier. */
    declineTable: async (id: string): Promise<FriendsResponse> =>
        (await apiClient.post<FriendsResponse>(`/friends/tables/${id}/decline`)).data,

    /** Gives a seat nobody has taken to another friend: the host's alone. */
    replaceSeat: async (id: string, role: TableRole, username: string): Promise<FriendsResponse> =>
        (await apiClient.put<FriendsResponse>(`/friends/tables/${id}/seats`, { role, username })).data,

    /** Gives up the table: the host's; anyone else just gets up. */
    cancelTable: async (id: string): Promise<FriendsResponse> =>
        (await apiClient.delete<FriendsResponse>(`/friends/tables/${id}`)).data,
};
