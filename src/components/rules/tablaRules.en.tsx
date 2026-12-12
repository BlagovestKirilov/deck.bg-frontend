import React from 'react';
import TablaBoard from './TablaBoard';
import { GameRules } from './rulesTypes';

/** The English text of `tablaRules.tsx` — the same rules, kept in step by hand. */
export const TABLA_RULES_EN: GameRules = {
    key: 'tabla',
    name: 'Backgammon',
    docTitle: 'Backgammon rules — DECK.bg',
    intro:
        'Backgammon is played by two, each with 15 checkers and two dice. ' +
        'The first to bear all their checkers off the board wins.',
    facts: [
        ['Players', '2'],
        ['Checkers', '15 each'],
        ['Dice', '2'],
        ['Game', 'one, no doubling'],
    ],
    sections: [
        {
            id: 'nachalo',
            title: 'Starting position',
            body: (
                <>
                    <TablaBoard />
                    <p>
                        Each player has 2 checkers on point 24, 5 on point 13, 3 on point 8 and 5 on point 6,
                        counted from their own home.
                    </p>
                </>
            ),
        },
        {
            id: 'parvi',
            title: 'Who starts',
            body: (
                <p>
                    Each player throws one die. The higher throw starts and plays those two dice. On equal
                    throws both throw again.
                </p>
            ),
        },
        {
            id: 'hod',
            title: 'A turn',
            body: (
                <>
                    <p>
                        You roll two dice and move checkers forward by the number on each die — separately.
                        You may play both dice with the same checker.
                    </p>
                    <p>On a double — say 4 and 4 — you play the number four times.</p>
                    <p>A checker may land on:</p>
                    <ul>
                        <li>an empty point;</li>
                        <li>a point with your own checkers;</li>
                        <li>a point with a single opposing checker — which you then hit.</li>
                    </ul>
                    <p>A point with two or more opposing checkers is closed.</p>
                </>
            ),
        },
        {
            id: 'zadalzheniya',
            title: 'Which dice you must play',
            body: (
                <ul>
                    <li>If you can play both dice, you must play both.</li>
                    <li>If you can play only one, play the higher when it is possible.</li>
                    <li>If you cannot play either, the turn passes.</li>
                </ul>
            ),
        },
        {
            id: 'udaren',
            title: 'A hit checker',
            body: (
                <p>
                    A hit checker goes to the bar — the middle of the board. While you have a checker on the bar
                    you cannot move anything else: first it must enter the opponent's home, on the point the die shows.
                </p>
            ),
        },
        {
            id: 'izvazhdane',
            title: 'Bearing off',
            body: (
                <>
                    <p>You start bearing off only once all fifteen checkers are in your home — the last six points.</p>
                    <ul>
                        <li>A die bears off a checker from the point with the same number.</li>
                        <li>
                            If the die is higher than your farthest occupied point, you bear off from that point.
                        </li>
                        <li>Otherwise you must move a checker inside your home.</li>
                    </ul>
                    <p>If one of your checkers is hit meanwhile, you stop bearing off until it is back home.</p>
                </>
            ),
        },
        {
            id: 'kray',
            title: 'End of the game',
            body: (
                <p>
                    The first to bear off all 15 checkers wins. One game is played — there is no double win
                    (gammon) and no doubling cube.
                </p>
            ),
        },
    ],
    house: (
        <ul>
            <li>You have 30 seconds a turn. Then “Still there?” appears and you get 10 more.</li>
            <li>If your time runs out three times in one game, you lose.</li>
            <li>Until you confirm a move you can take it back and play it again.</li>
            <li>If the opponent does not join within 10 seconds, you win. If you do not join, it is not counted as a loss.</li>
            <li>Practice games against the computer and games with a friend do not count for rank.</li>
        </ul>
    ),
};
