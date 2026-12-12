import React from 'react';
import CardLadder from './CardLadder';
import { GameRules } from './rulesTypes';

/** The English text of `belotRules.tsx` — the same rules, kept in step by hand. */
export const BELOT_RULES_EN: GameRules = {
    key: 'belot',
    name: 'Belot',
    docTitle: 'Belot rules — DECK.bg',
    intro:
        'Belot is played by four, two against two, with partners sitting opposite each other. ' +
        'The first pair to collect 151 points wins.',
    facts: [
        ['Players', '4, in two pairs'],
        ['Cards', '32, seven to ace'],
        ['Direction', 'counter-clockwise'],
        ['Game', 'to 151 points'],
    ],
    sections: [
        {
            id: 'razdavane',
            title: 'The deal',
            body: (
                <>
                    <p>
                        The player on the dealer's left cuts the deck. Everyone gets 3 cards, then 2 — five in
                        hand. Then comes the bidding, and after it the dealer gives 3 more cards each, so everyone
                        holds eight.
                    </p>
                    <p>If all four say “pass” in the first round, the cards are thrown in and the next player deals again.</p>
                </>
            ),
        },
        {
            id: 'obyavyavane',
            title: 'Bidding',
            body: (
                <>
                    <p>
                        The player on the dealer's right speaks first. Every bid must be higher than the last.
                        From lowest to highest:
                    </p>
                    <p className="rules-order">
                        <span>pass</span>
                        <span><b className="rules-suit">♣</b> clubs</span>
                        <span><b className="rules-suit rules-suit--red">♦</b> diamonds</span>
                        <span><b className="rules-suit rules-suit--red">♥</b> hearts</span>
                        <span><b className="rules-suit">♠</b> spades</span>
                        <span>no trumps</span>
                        <span>all trumps</span>
                    </p>
                    <p>Bidding ends after three passes in a row. The last bid becomes the game.</p>
                    <p>
                        An opponent of the last bid may say <b>contra</b> — the deal then counts double. The bidders
                        may answer with <b>re-contra</b> — four times. If someone bids higher after a contra, the
                        contra is gone.
                    </p>
                </>
            ),
        },
        {
            id: 'karti',
            title: 'Card order and points',
            body: (
                <>
                    <p>Trumps have an order of their own, with the jack and the nine at the top.</p>
                    <div className="ladders">
                        <CardLadder
                            caption="Trump"
                            suit="♥"
                            cards={[
                                { rank: 'J', points: 20 },
                                { rank: '9', points: 14 },
                                { rank: 'A', points: 11 },
                                { rank: '10', points: 10 },
                                { rank: 'K', points: 4 },
                                { rank: 'Q', points: 3 },
                                { rank: '8', points: 0 },
                                { rank: '7', points: 0 },
                            ]}
                        />
                        <CardLadder
                            caption="Plain suit"
                            suit="♠"
                            cards={[
                                { rank: 'A', points: 11 },
                                { rank: '10', points: 10 },
                                { rank: 'K', points: 4 },
                                { rank: 'Q', points: 3 },
                                { rank: 'J', points: 2 },
                                { rank: '9', points: 0 },
                                { rank: '8', points: 0 },
                                { rank: '7', points: 0 },
                            ]}
                        />
                    </div>
                    <ul>
                        <li>In a suit game the bid suit is trump and the other three are plain.</li>
                        <li>In “all trumps” all four suits are ordered as trump.</li>
                        <li>In “no trumps” there is no trump, and every point counts double — the ace is 22, the ten 20.</li>
                        <li>The last trick is worth 10 more points.</li>
                    </ul>
                    <p>
                        In all, a deal holds 162 points in a suit game, 258 in all trumps and 260 in no trumps.
                    </p>
                </>
            ),
        },
        {
            id: 'igra',
            title: 'Playing a trick',
            body: (
                <>
                    <ul>
                        <li>If you have the suit that was led, you must play it.</li>
                        <li>
                            When that suit is trump — or, in “all trumps”, any suit — you must also go higher: play
                            a card stronger than the strongest on the table, if you have one. This holds even if the
                            trick is your partner's.
                        </li>
                        <li>
                            If you do not have the suit and the trick is an opponent's, you must trump. If an
                            opponent has already trumped, you must play a higher trump if you have one.
                        </li>
                        <li>If the trick is your partner's, you need not trump.</li>
                        <li>If you have no higher trump, you may play any card.</li>
                        <li>In “no trumps” you only have to follow suit.</li>
                    </ul>
                </>
            ),
        },
        {
            id: 'anonsi',
            title: 'Announcements',
            body: (
                <>
                    <p>Announcements are made with your first card of the deal.</p>
                    <table className="rules-table">
                        <tbody>
                            <tr><th scope="row">Tierce — 3 cards in a row of one suit</th><td>20</td></tr>
                            <tr><th scope="row">Quarte — 4 in a row</th><td>50</td></tr>
                            <tr><th scope="row">Quinte — 5 or more in a row</th><td>100</td></tr>
                            <tr><th scope="row">Four tens, queens, kings or aces</th><td>100</td></tr>
                            <tr><th scope="row">Four nines</th><td>150</td></tr>
                            <tr><th scope="row">Four jacks</th><td>200</td></tr>
                            <tr><th scope="row">Belote — king and queen of trumps</th><td>20</td></tr>
                        </tbody>
                    </table>
                    <ul>
                        <li>
                            Only the pair with the strongest sequence scores sequences: the longer one, and at equal
                            length the one with the higher card. If they are still equal, nobody scores them.
                        </li>
                        <li>Fours of a kind are compared apart from sequences.</li>
                        <li>A card can be part of only one announcement — a four of a kind or a sequence.</li>
                        <li>
                            Belote is said when you play the first of the two cards. In “all trumps” there can be a
                            belote in every suit, but only when the card is played to a trick in that same suit.
                        </li>
                        <li>In “no trumps” there are no announcements.</li>
                    </ul>
                </>
            ),
        },
        {
            id: 'broene',
            title: 'Scoring a deal',
            body: (
                <>
                    <ul>
                        <li>
                            <b>Made</b> — the bidders have more points than the opponents. Each pair writes down its
                            points divided by 10 and rounded. A five rounds down: 85 is 8.
                        </li>
                        <li>
                            <b>Inside</b> — the bidders have fewer. The opponents write down all the points of the deal.
                        </li>
                        <li>
                            <b>Hanging</b> — the points are equal. The opponents write down theirs, and the bidders'
                            points are left hanging, to be taken by the pair that wins the next deal.
                        </li>
                        <li><b>Capot</b> — one pair takes all eight tricks and gets 90 more points.</li>
                        <li>
                            <b>Contra and re-contra</b> — whoever wins the deal writes down both pairs' points,
                            multiplied by 2 or by 4. The other pair writes nothing. On a tie nobody writes, and the
                            points hang — without being doubled.
                        </li>
                    </ul>
                </>
            ),
        },
        {
            id: 'kray',
            title: 'End of the game',
            body: (
                <ul>
                    <li>The game ends when a pair reaches 151 points. If both pass it, the higher score wins.</li>
                    <li>On an equal score over 151, one more deal is played.</li>
                    <li>You cannot go out with a capot: if 151 is reached with a capot, one more deal is played.</li>
                </ul>
            ),
        },
    ],
    house: (
        <ul>
            <li>You have 20 seconds for a bid or a card. If the time runs out, “pass” is said or a card is played for you.</li>
            <li>If your time runs out three times in one game, your pair loses.</li>
            <li>On your first card you choose which announcements to make — or to make none.</li>
            <li>If someone does not join within 10 seconds, everyone who joined wins, and whoever is missing gets nothing.</li>
            <li>Games against the computer and tables with friends do not count for rank.</li>
        </ul>
    ),
};
