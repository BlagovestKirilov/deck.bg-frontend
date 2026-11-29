import { GameKey, Rank } from './user.types';

/** The games a friend can be challenged to. Belot's private tables come later. */
export type ChallengeGame = 'SANTASE' | 'TABLA';

/** One friend as the list shows them. Mirrors the server's FriendView. */
export interface FriendView {
    username: string;
    /** True while they have a screen open. */
    online: boolean;
    /** The game they are in now, if any. */
    playing?: GameKey | null;
}

/** One game a friend has a rank in, and how many games they have won in it. */
export interface GameRankView {
    game: GameKey;
    rank: Rank;
    wins: number;
}

/**
 * GET /friends/{username}/ranks: the games a friend has a rank in, read only
 * when the friend is opened — best rank first, then most wins, then by game.
 * Empty when they have no rank yet anywhere.
 */
export interface FriendRanksResponse {
    username: string;
    games: GameRankView[];
}

/** A friend request waiting for an answer, and the other player in it. */
export interface FriendRequestView {
    id: string;
    username: string;
}

/** A challenge to a game, open until it is answered or runs out. */
export interface ChallengeView {
    id: string;
    from: string;
    to: string;
    game: ChallengeGame;
    /** ISO moment it runs out. */
    expiresAt: string;
}

/** GET /friends, and the answer to every change. */
export interface FriendsResponse {
    friends: FriendView[];
    incoming: FriendRequestView[];
    outgoing: FriendRequestView[];
    incomingChallenge?: ChallengeView | null;
    outgoingChallenge?: ChallengeView | null;
    /** The table of four this player is gathering, or is asked to and has not turned down. */
    table?: TableInviteView | null;
}

/**
 * Where a friend sits at a table of four, as the one gathering it sees it:
 * across, as their partner, or on either side, as an opponent.
 */
export type TableRole = 'PARTNER' | 'LEFT' | 'RIGHT';

/** A seat's answer so far. */
export type TableSeatStatus = 'INVITED' | 'ACCEPTED' | 'DECLINED';

export interface TableSeatView {
    role: TableRole;
    username: string;
    status: TableSeatStatus;
}

/** A belot table being gathered among friends; it starts once all three seats say yes. */
export interface TableInviteView {
    id: string;
    game: GameKey;
    host: string;
    seats: TableSeatView[];
    /** ISO moment it gives up waiting; given again whenever the host changes a seat. */
    expiresAt: string;
}

export type FriendEventType =
    | 'REQUEST'
    | 'ACCEPTED'
    | 'REMOVED'
    | 'CHALLENGE'
    | 'CHALLENGE_DECLINED'
    | 'CHALLENGE_CANCELLED'
    | 'CHALLENGE_EXPIRED'
    | 'GAME_STARTED'
    | 'PRESENCE'
    | 'SYNC'
    | 'TABLE_INVITE'
    | 'TABLE_UPDATED'
    | 'TABLE_DECLINED'
    | 'TABLE_CANCELLED'
    | 'TABLE_EXPIRED';

/** What happened among this player's friends, on /topic/friends/{username}. */
export interface FriendEvent {
    type: FriendEventType;
    from?: string;
    challenge?: ChallengeView;
    /** The game started, for GAME_STARTED: a challenge's, or a table's (BELOT). */
    game?: GameKey;
    gameId?: string;
}

/**
 * Players found by the start of their name. At most a few, and only when they
 * are all of them: `more` says there are more than fit, and then the list
 * holds only the name typed out in full, if there is one.
 */
export interface FriendSearchResponse {
    players: FriendSearchHit[];
    more: boolean;
}

/**
 * Where a player found by a search stands with the one searching. Friends are
 * never found: they are in the list already.
 */
export type FriendRelation = 'NONE' | 'SENT' | 'RECEIVED';

/** A player found by a search. */
export interface FriendSearchHit {
    username: string;
    relation: FriendRelation;
}

/** The game an accepted challenge started. */
export interface ChallengeAcceptedResponse {
    game: ChallengeGame;
    gameId: string;
}
