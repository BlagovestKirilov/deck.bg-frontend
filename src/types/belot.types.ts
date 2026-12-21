/**
 * Belot's wire shapes, mirrored by hand from the server's records.
 *
 * There is no codegen: `BelotStateResponse` and friends live in
 * `bg.deck.belot.model.response`, and `WireFormatSnapshotTest` pins their JSON
 * so a rename on that side fails there rather than here, silently.
 */

import { Rank } from './user.types';

export type BelotSuit = 'CLUBS' | 'DIAMONDS' | 'HEARTS' | 'SPADES';

export type BelotRank = 'SEVEN' | 'EIGHT' | 'NINE' | 'TEN' | 'JACK' | 'QUEEN' | 'KING' | 'ACE';

/** Where a player sits. Play runs counter-clockwise: north → west → south → east. */
export type BelotSeatName = 'NORTH' | 'WEST' | 'SOUTH' | 'EAST';

export type BelotTeam = 'NORTH_SOUTH' | 'EAST_WEST';

export type BelotContract = 'CLUBS' | 'DIAMONDS' | 'HEARTS' | 'SPADES' | 'NO_TRUMPS' | 'ALL_TRUMPS';

export type BelotDoubling = 'NONE' | 'CONTRA' | 'RECONTRA';

export type BelotBidKind = 'PASS' | 'BID' | 'CONTRA' | 'RECONTRA';

export type BelotGameStatus = 'WAITING' | 'PLAYING' | 'FINISHED';

export type BelotDealStatus = 'BIDDING' | 'PLAYING' | 'THROWN_IN' | 'FINISHED';

export interface BelotCard {
    suit: BelotSuit;
    rank: BelotRank;
}

export interface BelotSeatView {
    seat: BelotSeatName;
    team: BelotTeam;
    username: string;
    /** How many cards are still in that hand — a count, never the cards. */
    cardsLeft: number;
    /** Turns the table has had to play for them this game; the third gives it away. */
    missedTurns: number;
    /** The computer plays this seat: marked at the table. */
    bot?: boolean;
    /**
     * Waiting for a fourth, this player has said yes to computers in the free
     * seats; the table is filled once every person at it has. Absent from a
     * server from before the yes was asked of everyone.
     */
    wantsComputers?: boolean;
}

/** How a game ended early: given up, or left to run out. */
export type BelotForfeit = 'SURRENDER' | 'INACTIVITY' | 'NO_SHOW';

export interface BelotBidView {
    seat: BelotSeatName;
    kind: BelotBidKind;
    /** Named on a bid, null otherwise. */
    contract: BelotContract | null;
}

export interface BelotBiddingView {
    toAct: BelotSeatName;
    highestBid: BelotContract | null;
    bidder: BelotSeatName | null;
    doubling: BelotDoubling;
    said: BelotBidView[];
    /** What this player may say now. Empty when it is not their turn. */
    yours: BelotBidView[];
}

export interface BelotPlayedCard {
    seat: BelotSeatName;
    card: BelotCard;
}

export interface BelotPlayView {
    contract: BelotContract;
    declarer: BelotSeatName;
    /**
     * Whether it was doubled - and so which call closed the bidding, a pass or
     * a recontra. Absent from an older server.
     */
    doubling?: BelotDoubling;
    toAct: BelotSeatName;
    trickNo: number;
    /** The trick in progress, or the one just finished until somebody leads. */
    onTable: BelotPlayedCard[];
    /** Who took the trick on the table, once it is complete. */
    wonBy: BelotSeatName | null;
    /** What this player may play now. Empty when it is not their turn. */
    yours: BelotCard[];
    /**
     * With this player's first card: the ways they may announce their hand,
     * the richest first, nothing last. Empty otherwise. Absent from an older
     * server.
     */
    announcements?: BelotAnnouncement[];
    /** Of `yours`, the cards that would say a belote: the player is asked first. */
    beloteCards?: BelotCard[];
}

/** One way to announce the hand, sent back by its key with the first card. */
export interface BelotAnnouncement {
    key: string;
    declarations: BelotDeclarationView[];
}

/** A finished trick, and who took it. */
export interface BelotTrickView {
    /** Which hand it was the last trick of. */
    dealNumber: number;
    cards: BelotPlayedCard[];
    wonBy: BelotSeatName | null;
}

export type BelotDealResult = 'MADE' | 'INSIDE' | 'HANGING';

/** One line of the score sheet: a hand that has been played and counted. */
export interface BelotDealRow {
    dealNumber: number;
    contract: BelotContract;
    declarer: BelotSeatName;
    /** The side that called it — which column the contract is printed in. */
    callerTeam: BelotTeam;
    doubling: BelotDoubling;
    /** Card points taken. Different from what was written down, deliberately. */
    callerPoints: number | null;
    opponentPoints: number | null;
    /**
     * What the announcements were worth, counted out of the card points they
     * are already inside. A терца is called at the table and then disappears
     * into a total, and it is the hand a player asks about afterwards.
     */
    callerDeclarations: number;
    opponentDeclarations: number;
    callerScore: number | null;
    opponentScore: number | null;
    result: BelotDealResult;
    /** The side that took every trick (капо), or null. Its 90 is inside its points. */
    capotBy: BelotTeam | null;
    /**
     * Points left hanging by earlier hands that this hand paid out, to the
     * side that won it (the callers if made, the others if вътре). Already
     * inside that side's score. Absent from a server older than this field.
     */
    carriedIn?: number;
    /** On a hand that hung: everything now waiting for the next hand. */
    leftHanging?: number;
}

/**
 * Who the table is waiting for, and until when.
 *
 * `deadline` is an ISO moment rather than a number of seconds: a tab that was
 * asleep in the background wakes up counting towards the same instant the
 * server is, instead of resuming a countdown that stopped when it slept.
 */
export interface BelotTurnView {
    seat: BelotSeatName;
    /** When the turn started: with the deadline, how much of it is gone. */
    startedAt: string | null;
    deadline: string | null;
}

export type BelotDeclarationKind = 'TERZ' | 'QUARTE' | 'QUINTE' | 'CARRE' | 'BELOTE';

/** Something a player holds that is worth announcing. */
export interface BelotDeclarationView {
    seat: BelotSeatName;
    kind: BelotDeclarationKind;
    suit: BelotSuit;
    topRank: BelotRank;
    points: number;
}

/**
 * What the table announced this deal, and what it came to.
 *
 * Both sides are listed but usually only one scores: the better sequence
 * cancels the other's outright, which is the rule players argue about.
 */
export interface BelotDeclarationsView {
    shown: BelotDeclarationView[];
    northSouthPoints: number;
    eastWestPoints: number;
}

/** One seat's view of the table — the only private part is `yourHand`. */
export interface BelotState {
    gameId: string;
    status: BelotGameStatus;
    /** A private table of friends: it moves no rating. Absent from servers before it was sent. */
    friendly?: boolean;
    /** The game waits for everyone to be at the table: the intro is up and no clock runs. Absent from servers before it was sent. */
    starting?: boolean;
    /** Who did not come to the table in time, which ended the game before it began. Absent or null when everyone came. */
    noShow?: string[] | null;
    /** Who took the game, once a pair passes 151 - or the pair that was all there when someone did not come. Null for a table nobody won. */
    winnerTeam: BelotTeam | null;
    /** How the game ended early, if it did; null for one played to its end. */
    forfeit: BelotForfeit | null;
    /** Whose doing that was. */
    forfeitedBy: string | null;
    serverSeedHash: string;
    seats: BelotSeatView[];
    yourSeat: BelotSeatName | null;
    dealNumber: number | null;
    dealerSeat: BelotSeatName | null;
    dealStatus: BelotDealStatus | null;
    yourHand: BelotCard[];
    bidding: BelotBiddingView | null;
    play: BelotPlayView | null;
    turn: BelotTurnView | null;
    /** What was announced this deal, once the first trick is complete. */
    declarations: BelotDeclarationsView | null;
    /** Every hand counted so far, oldest first. */
    sheet: BelotDealRow[];
    /**
     * The last trick of the newest hand on the sheet, or null if it was not
     * played out. The card that ends a hand also deals the next one, so that
     * trick never reaches `play`; this is the only way to see it fall.
     */
    lastTrick: BelotTrickView | null;
    /** Where the hand being bid for was cut; null while it waits to be cut. */
    cutAt: number | null;
    northSouthScore: number;
    eastWestScore: number;
    hangingPoints: number;
}

/**
 * A player's belot record.
 *
 * Same shape as a santase or табла record, and on the same rank ladder: a
 * belot result moves both partners of a pair equally, and the badge it earns
 * means what it means everywhere else. The rating behind it is not sent —
 * players are shown where they stand, not the number that decided it.
 */
export interface BelotProfile {
    games: number;
    wins: number;
    losses: number;
    rank: Rank;
    /** Games still needed before a rank is given at all. */
    placementGamesRemaining: number;
}
