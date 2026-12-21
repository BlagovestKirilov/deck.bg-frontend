import React from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { BelotState, BelotTeam } from '../../types/belot.types';
import { playerName, t, tc } from '../../i18n';
import { useAuthContext } from '../../context/AuthContext';
import GuestInvite from '../lobby/GuestInvite';

interface Props {
    state: BelotState;
    ourTeam: BelotTeam;
    onLeave: () => void;
    onAgain: () => void;
}

/**
 * The end of a game, once a pair passes 151.
 *
 * Says who won and by what, and nothing else: the score sheet is one tap
 * away behind it, and a player who has just lost does not need the hand-by-
 * hand put in front of them.
 *
 * A loss is not an error. It is told in the same voice as a win, without the
 * red an error would wear — the only difference is which number is larger.
 */
const BelotResult: React.FC<Props> = ({ state, ourTeam, onLeave, onAgain }) => {
    const { isGuest } = useAuthContext();
    const you = state.seats.find((seat) => seat.seat === state.yourSeat)?.username ?? null;
    // A table someone never came to is won by everyone who did come — your
    // partner staying away is not held against you.
    const won = state.forfeit === 'NO_SHOW'
        ? cameToNoShow(state, you)
        : state.winnerTeam === ourTeam;
    const ours = ourTeam === 'NORTH_SOUTH' ? state.northSouthScore : state.eastWestScore;
    const theirs = ourTeam === 'NORTH_SOUTH' ? state.eastWestScore : state.northSouthScore;

    // Your partner gave the game away: the table is lost, but your record takes
    // it as a win, so "you lost" over "it counts as a win" would contradict
    // itself. The heading says only that it is over.
    const partnerGaveUp = !won && !!state.forfeit && !!state.forfeitedBy && state.forfeitedBy !== you;
    // Someone did not come to the table: the game ended before the first
    // cut, so it has no score, and everyone who came won it.
    const noShow = state.forfeit === 'NO_SHOW' ? noShowSaid(state, you, won) : null;
    const verdict = noShow ? noShow.verdict
        : won ? t('belot.won') : partnerGaveUp ? t('belot.over') : t('belot.lost');
    const reason = noShow ? noShow.reason : forfeitReason(state, you, won);

    // Who sat on each side, you first on yours: the game was played against
    // two people, and a result that names them reads like that game rather
    // than a scoreboard. Santase and tabla say it the same way.
    const team = (side: BelotTeam) => state.seats
        .filter((seat) => seat.team === side)
        .map((seat) => seat.username)
        .sort((one, other) => Number(other === you) - Number(one === you));
    const usNames = team(ourTeam);
    const themNames = team(ourTeam === 'NORTH_SOUTH' ? 'EAST_WEST' : 'NORTH_SOUTH');
    const versus = partnerGaveUp || noShow ? null : versusLine(usNames, themNames, you, won);

    return (
        <Modal
            label={verdict}
            closeButton={false}
            initialFocus="dialog"
            onClose={onLeave}
            width="narrow"
            className={`game-result ${won ? 'game-result--won' : 'game-result--lost'}`}
            actions={
                // Another game here means the open queue, among strangers: a
                // table of friends is gathered again from the friends list.
                state.friendly ? (
                    <Button variant={won ? 'gold' : 'secondary'} onClick={onLeave}>{t('belot.toGames')}</Button>
                ) : (
                    <>
                        <Button variant="ghost" onClick={onLeave}>{t('belot.toGames')}</Button>
                        <Button variant={won ? 'gold' : 'secondary'} onClick={onAgain}>{t('belot.again')}</Button>
                    </>
                )
            }
        >
            <h2 className="game-result__verdict">{verdict}</h2>
            {versus && <p className="game-result__versus">{versus}</p>}
            {reason && <p className="game-result__reason">{reason}</p>}
            {(state.friendly || state.seats.some((seat) => seat.bot)) && (
                <p className="game-result__reason">
                    {!state.friendly ? t('game.botRanked')
                        : state.seats.some((seat) => seat.bot) ? t('belot.botTable')
                        : t('belot.friendly')}
                </p>
            )}
            {/* The two columns of the sheet, closed: the last thing a player
                sees is the shape they have been reading all game. */}
            {!noShow && <p className="game-result__score">
                <span className="game-result__side game-result__side--ours">
                    <span className="game-result__points">{ours}</span>
                    <Names names={usNames} />
                </span>
                <span className="game-result__rule" aria-hidden="true" />
                <span className="game-result__side">
                    <span className="game-result__points">{theirs}</span>
                    <Names names={themNames} />
                </span>
            </p>}
            {isGuest && <GuestInvite variant="result" game={{ id: state.gameId, won }} />}
        </Modal>
    );
};

/** A side's two players under its score, one name a line. */
const Names: React.FC<{ names: string[] }> = ({ names }) => (
    <span className="game-result__who">
        {names.map((name) => <span key={name} className="truncate">{playerName(name)}</span>)}
    </span>
);

/**
 * Against whom, by name: "Ти и gosho победихте ivan и ninja2011", or
 * "загубихте от" them. Someone watching rather than seated is told it about
 * the side whose result this is.
 */
function versusLine(us: string[], them: string[], you: string | null, won: boolean): string {
    const and = t('belot.and');
    const theirs = them.join(and);
    const partner = us.filter((name) => name !== you).join(and);
    const ours = you ? t('belot.youAnd', { partner }) : us.join(and);
    if (you) return won ? t('belot.weBeat', { ours, theirs }) : t('belot.weLost', { ours, theirs });
    return won ? t('belot.theyBeat', { ours, theirs }) : t('belot.theyLost', { ours, theirs });
}

/**
 * A table someone did not come to, said to each of the four in their own
 * terms. The pair that was all there won; everyone else - whoever did not
 * come and their partner - is given nothing. With someone missing from both
 * pairs, nobody won.
 */
function absentOf(state: BelotState): string[] {
    return state.noShow ?? (state.forfeitedBy ? [state.forfeitedBy] : []);
}

/** You were at the table when the others were waited for, and someone was not. */
function cameToNoShow(state: BelotState, you: string | null): boolean {
    const absent = absentOf(state);
    return !!you && absent.length > 0 && !absent.includes(you);
}

function noShowSaid(state: BelotState, you: string | null, won: boolean): { verdict: string; reason: string } {
    const absent = absentOf(state);
    const others = absent.filter((name) => name !== you);
    const who = others.join(t('belot.and'));
    const yourSeat = state.seats.find((seat) => seat.seat === state.yourSeat);
    const partnerMissing = !!yourSeat && state.seats.some((seat) =>
        seat.team === yourSeat.team && seat.username !== you && absent.includes(seat.username));

    if (won && partnerMissing) {
        return { verdict: t('belot.win'), reason: tc('belot.noShowWinMine', others.length, { who }) };
    }
    if (won) {
        return { verdict: t('belot.won'), reason: tc('belot.noShowWin', others.length, { who }) };
    }
    if (you && absent.includes(you)) {
        return { verdict: t('belot.over'), reason: t('belot.noShowYou') };
    }
    return { verdict: t('belot.cancelled'), reason: t('belot.noShowNobody') };
}

/**
 * Why a game ended before its last hand, said to each of the four in their
 * own terms. A surrender and three missed turns end the same way: whoever
 * gave the game away loses twice the rating, and their partner — who did
 * nothing wrong — is given the win. Both of those are said, to the two they
 * happen to.
 */
function forfeitReason(state: BelotState, you: string | null, won: boolean): string | null {
    const who = state.forfeitedBy;
    if (!state.forfeit || !who) return null;
    const ranOut = state.forfeit === 'INACTIVITY';

    if (who === you) {
        const told = ranOut
            ? t('belot.youRanOut')
            : t('belot.youGaveUp');
        return state.friendly ? told : told + t('belot.doubleLoss');
    }
    const what = ranOut ? t('belot.theyRanOut', { who }) : t('belot.theyGaveUp', { who });
    // A friendly table keeps no record, so there is no win to be given.
    if (state.friendly) return won ? t('belot.yours', { what }) : t('belot.plain', { what });
    // Their partner is told the one thing that matters to them: it does not
    // count against them, their record takes it as a win.
    return won
        ? t('belot.yours', { what })
        : t('belot.countsWin', { what });
}

export default BelotResult;
