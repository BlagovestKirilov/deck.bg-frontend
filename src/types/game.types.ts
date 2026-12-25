export type Suit = 'SPADES' | 'HEARTS' | 'DIAMONDS' | 'CLUBS';
export type Rank = 'ACE' | 'TEN' | 'KING' | 'QUEEN' | 'JACK' | 'NINE';

export interface Card {
    id: string;
    suit: Suit;
    rank: Rank;
    points: number;
    isPlayable: boolean;
    isLastDrawn?: boolean;
}

export interface GameState {
    gameId: string;
    firstPlayerUsername: string;
    secondPlayerUsername: string;
    firstPlayerResult: number;
    secondPlayerResult: number;
    /** The tricks each has taken in this deal; how many points are in them is never sent. Absent from servers before it was. */
    firstPlayerTricks?: number;
    secondPlayerTricks?: number;
    isOnTurn: boolean;
    deck: Card[];
    playedCard?: Card;
    opponentPlayedCard?: Card;
    trumpCard?: Card;
    remainingCardsCount: number;
    isClosed: boolean;
    winnerUsername?: string;
    trickWinnerUsername?: string;
    /** Who takes the trick whose two cards are on the table, sent with those two cards. */
    trickTakenBy?: string;
    trickFirstPlayerScore?: number;
    trickSecondPlayerScore?: number;
    bonus?: number;
    opponentPlayerBonus?: number;
    opponentPlayerCardsCount?: number;
    status?: 'WAITING' | 'GAME_STARTED';
    surrenderPlayerUsername?: string;
    inactivityCount?: number;
    nextMoveTimeInSeconds?: number;
    /** The opponent's turn while it is theirs: when it began and when it runs out (ISO). */
    opponentTurnStartedAt?: string;
    opponentDeadline?: string;
    /** The opponent is the computer: marked at the table. */
    opponentBot?: boolean;
    /** The game counts for nobody's rank: a challenge between friends, or practice against the computer. */
    friendly?: boolean;
    /** The game waits for everyone to be at the table: the intro is up and no clock runs. Absent from servers before it was sent. */
    starting?: boolean;
    /** Who did not come to the table in time, which ended the game before it began. Absent when everyone came. */
    noShow?: string[];
    /** The deal's deck waits to be cut by the player on turn, who leads it; nothing may be played yet. */
    awaitingCut?: boolean;
    /** Where it was cut, once it is. */
    cutAt?: number;
    /** Which deal of the game this is, from 1. */
    dealNumber?: number;
    /** The cutter's clock while the deck waits to be cut (ISO): the server cuts when it runs out. */
    cutStartedAt?: string;
    cutDeadline?: string;
}

/**
 * The answer to "am I already in a game?" — `/santase/active`, `/tabla/active`.
 * The same shape the search topic sends when a game starts: 200 with this when
 * there is a game, 204 with no body when there is none.
 */
export interface ActiveGameResponse {
    status: 'GAME_STARTED';
    gameId: string;
}
