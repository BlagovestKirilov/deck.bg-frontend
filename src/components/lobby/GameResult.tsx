import React from 'react';
import Button from '../ui/Button';
import Modal from '../ui/Modal';
import { playerName, t } from '../../i18n';

/**
 * The end of a game, on the plate a belot game ends on: who won, against
 * whom, and the score in its two columns, you on the left. A loss is told in
 * the same voice as a win, without the red an error would wear.
 */
const GameResult: React.FC<{
    won: boolean;
    verdict: string;
    /** Against whom, or how it ended. */
    line: string;
    note?: string;
    /** Left out when the game keeps none, or ended before it began. */
    score?: { mine: number; theirs: number };
    /** The two names under the score. */
    me: string;
    opponent: string;
    onLeave: () => void;
    children?: React.ReactNode;
}> = ({ won, verdict, line, note, score, me, opponent, onLeave, children }) => (
    <Modal
        label={verdict}
        closeButton={false}
        initialFocus="dialog"
        width="narrow"
        className={`belot game-result ${won ? 'game-result--won' : 'game-result--lost'}`}
        onClose={onLeave}
        dismissOnScrim={false}
        actions={<Button variant={won ? 'gold' : 'secondary'} onClick={onLeave}>{t('game.toStart')}</Button>}
    >
        <h2 className="game-result__verdict">{verdict}</h2>
        <p className="game-result__versus">{line}</p>
        {note && <p className="game-result__reason">{note}</p>}
        {score && (
            <p className="game-result__score">
                <span className="game-result__side game-result__side--ours">
                    <span className="game-result__points">{score.mine}</span>
                    <span className="game-result__who"><span className="truncate">{playerName(me)}</span></span>
                </span>
                <span className="game-result__rule" aria-hidden="true" />
                <span className="game-result__side">
                    <span className="game-result__points">{score.theirs}</span>
                    <span className="game-result__who"><span className="truncate">{playerName(opponent)}</span></span>
                </span>
            </p>
        )}
        {children}
    </Modal>
);

export default GameResult;
