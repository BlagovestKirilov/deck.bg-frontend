import React from 'react';
import CardLadder from './CardLadder';
import { GameRules } from './rulesTypes';

/** The English text of `santaseRules.tsx` — the same rules, kept in step by hand. */
export const SANTASE_RULES_EN: GameRules = {
    key: 'santase',
    name: 'Santase',
    docTitle: 'Santase (66) rules — DECK.bg',
    intro:
        'Santase, or 66, is played by two with 24 cards. Each deal is a race to 66 points, ' +
        'and the game goes to the first to collect 11 game points.',
    facts: [
        ['Players', '2'],
        ['Cards', '24, nine to ace'],
        ['Deal', 'to 66 points'],
        ['Game', 'to 11 game points'],
    ],
    sections: [
        {
            id: 'razdavane',
            title: 'The deal',
            body: (
                <>
                    <p>
                        Before every deal the deck is cut by the player who will lead: in the first deal
                        that is decided by lot, after that it is the loser of the previous deal.
                    </p>
                    <p>
                        Each player gets 6 cards, in two lots of 3. The next card is turned up — its suit is
                        trump — and stays under the deck.
                    </p>
                </>
            ),
        },
        {
            id: 'karti',
            title: 'Card order and points',
            body: (
                <>
                    <CardLadder
                        caption="In every suit"
                        suit="♠"
                        cards={[
                            { rank: 'A', points: 11 },
                            { rank: '10', points: 10 },
                            { rank: 'K', points: 4 },
                            { rank: 'Q', points: 3 },
                            { rank: 'J', points: 2 },
                            { rank: '9', points: 0 },
                        ]}
                    />
                    <p>Any trump beats any card of another suit. The deck holds 120 points in all.</p>
                </>
            ),
        },
        {
            id: 'igra',
            title: 'Play while the deck is open',
            body: (
                <>
                    <p>
                        The player on lead plays any card. While there are cards in the deck, the opponent
                        may answer with whatever they like — they need not follow suit or trump.
                    </p>
                    <p>
                        The trick goes to the higher card of the suit led, or to a trump. Whoever took it
                        draws from the deck first and leads the next trick.
                    </p>
                </>
            ),
        },
        {
            id: 'zatvoreno',
            title: 'Closed or empty deck',
            body: (
                <>
                    <p>Once the deck is closed or runs out, the rules turn strict:</p>
                    <ul>
                        <li>you must follow suit, and beat the card if you can;</li>
                        <li>if you cannot follow suit, you must trump;</li>
                        <li>if you have no trump either, play any card.</li>
                    </ul>
                </>
            ),
        },
        {
            id: 'anonsi',
            title: '20 and 40',
            body: (
                <>
                    <p>
                        If you are on lead and hold the king and queen of one suit, you can announce them by
                        playing one of the two. A pair in a plain suit is 20, in trumps 40. The points count at once.
                    </p>
                    <p>Nothing can be announced on the first lead of a deal.</p>
                </>
            ),
        },
        {
            id: 'devetka',
            title: 'Swapping the nine',
            body: (
                <p>
                    If you hold the nine of trumps, you can swap it for the card turned up under the deck when you
                    are on lead. Not on the first lead of a deal, and not when only two cards are left in the deck.
                </p>
            ),
        },
        {
            id: 'zatvaryane',
            title: 'Closing',
            body: (
                <p>
                    When you are on lead you can close the deck — with the same limits as swapping the nine.
                    From then on nobody draws and the strict rules apply. If you reach 66, you win the deal as
                    usual. If you do not, the opponent gets 3 game points.
                </p>
            ),
        },
        {
            id: 'broene',
            title: 'Calling 66 and scoring',
            body: (
                <>
                    <p>
                        When you are on lead with 66 points or more, you call “66” and the deal ends. You get:
                    </p>
                    <table className="rules-table">
                        <tbody>
                            <tr><th scope="row">The opponent has no trick</th><td>3</td></tr>
                            <tr><th scope="row">The opponent has under 33 points</th><td>2</td></tr>
                            <tr><th scope="row">The opponent has 33 or more</th><td>1</td></tr>
                        </tbody>
                    </table>
                    <ul>
                        <li>If you call “66” without having it, the opponent gets 3 game points.</li>
                        <li>If the opponent closed the deck and you reach 66 before them, you get 3.</li>
                        <li>
                            If the cards run out and nobody has called “66”, the deal goes to whoever took the last
                            trick and is scored by the table.
                        </li>
                    </ul>
                </>
            ),
        },
        {
            id: 'kray',
            title: 'End of the game',
            body: (
                <p>
                    The first to collect 11 game points, at least 2 ahead of the opponent, wins. If the lead is
                    smaller, play goes on.
                </p>
            ),
        },
    ],
    house: (
        <ul>
            <li>You have 20 seconds a turn. Then “Still there?” appears and you get 10 more.</li>
            <li>If your time runs out three times in one game, you lose.</li>
            <li>If you do not cut the deck within 8 seconds, it is cut for you.</li>
            <li>If the opponent does not join within 10 seconds, you win. If you do not join, it is not counted as a loss.</li>
            <li>Practice games against the computer and games with a friend do not count for rank.</li>
        </ul>
    ),
};
