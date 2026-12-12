import React from 'react';
import Modal from '../ui/Modal';
import { BelotDealRow, BelotState, BelotTeam } from '../../types/belot.types';
import { ContractMark } from './ContractMark';
import { t } from '../../i18n';

interface Props {
    state: BelotState;
    onClose: () => void;
}

/**
 * The score sheet, drawn as the sheet of paper it is.
 *
 * Two ruled columns, ours and theirs, a line per hand. The contract is
 * printed in the column of the side that called it, so who called what is
 * read from where it sits rather than from an arrow or a label — which is
 * how it is read on the paper version.
 *
 * Under each figure is what the cards were actually worth. Written points
 * and card points are different numbers, and the gap between them is what
 * every argument at a belot table is about.
 */
const BelotScoreSheet: React.FC<Props> = ({ state, onClose }) => {
    const ours = teamOf(state);
    const rows = state.sheet;

    return (
        <Modal title={t('belot.sheetTitle')} onClose={onClose} width="narrow">
            <div className="sheet">
                {rows.length === 0 ? (
                    <p className="sheet__empty">{t('belot.sheetEmpty')}</p>
                ) : (
                    <>
                        <div className="sheet__grid">
                            <span className="sheet__head" aria-hidden="true" />
                            <span className="sheet__head sheet__head--named">{t('belot.we')}</span>
                            <span className="sheet__head sheet__head--named sheet__head--theirs">{t('belot.they')}</span>

                            {rows.map((row) => (
                                <Line key={row.dealNumber} row={row} ours={ours} />
                            ))}
                        </div>

                        <div className="sheet__grid sheet__totals">
                            <span className="sheet__number" aria-hidden="true" />
                            <span className="sheet__cell">
                                <span className="sheet__points">{scoreOf(state, ours)}</span>
                            </span>
                            <span className="sheet__cell sheet__cell--theirs">
                                <span className="sheet__points">{scoreOf(state, other(ours))}</span>
                            </span>
                        </div>
                    </>
                )}

                {state.hangingPoints > 0 && (
                    <p className="sheet__hanging">
                        {t('belot.hanging', { n: state.hangingPoints })}
                    </p>
                )}
            </div>
        </Modal>
    );
};

/** One hand: what each side was given, and who asked for it. */
const Line: React.FC<{ row: BelotDealRow; ours: BelotTeam }> = ({ row, ours }) => {
    const calledByUs = row.callerTeam === ours;

    const written = (mine: boolean) => (mine ? row.callerScore : row.opponentScore) ?? 0;
    const raw = (mine: boolean) => (mine ? row.callerPoints : row.opponentPoints) ?? 0;
    const announced = (mine: boolean) => mine ? row.callerDeclarations : row.opponentDeclarations;
    // Points hanging from earlier hands, paid out to whoever won this one.
    const carried = (mine: boolean) => (mine === (row.result === 'MADE') ? row.carriedIn ?? 0 : 0);

    const cell = (mine: boolean, theirs: boolean) => (
        <span className={`sheet__cell ${theirs ? 'sheet__cell--theirs' : ''}`}>
            <span className={`sheet__points ${written(mine) === 0 ? 'sheet__none' : ''}`}>
                {written(mine) === 0 ? '–' : written(mine)}
            </span>
            {/* The announcements, counted out of the card points they are
                already inside: 97 with 20 of it announced is a different hand
                from 97 taken with the cards, and it is the one that gets
                argued about. */}
            <span className="sheet__raw">
                {raw(mine)}
                {announced(mine) > 0 && (
                    <span className="sheet__announced">{t('belot.ofThem', { n: announced(mine) })}</span>
                )}
            </span>
            {/* Why this score is bigger than its hand: what had been hanging. */}
            {carried(mine) > 0 && <span className="sheet__carried">{t('belot.carried', { n: carried(mine) })}</span>}
            {((calledByUs && !theirs) || (!calledByUs && theirs)) && (
                <span className="sheet__called">
                    <ContractMark contract={row.contract} />
                    {row.doubling !== 'NONE' && (
                        <span>{row.doubling === 'CONTRA' ? t('belot.contra') : t('belot.recontra')}</span>
                    )}
                    {row.result === 'INSIDE' && <span className="sheet__inside">{t('belot.inside')}</span>}
                    {row.result === 'HANGING' && <span className="sheet__hung">{t('belot.hung')}</span>}
                </span>
            )}
        </span>
    );

    return (
        <>
            <span className="sheet__number">{row.dealNumber}</span>
            {cell(calledByUs, false)}
            {cell(!calledByUs, true)}
        </>
    );
};

/** Which pair the player reading this belongs to. */
function teamOf(state: BelotState): BelotTeam {
    return state.seats.find((seat) => seat.seat === state.yourSeat)?.team ?? 'NORTH_SOUTH';
}

function other(team: BelotTeam): BelotTeam {
    return team === 'NORTH_SOUTH' ? 'EAST_WEST' : 'NORTH_SOUTH';
}

function scoreOf(state: BelotState, team: BelotTeam): number {
    return team === 'NORTH_SOUTH' ? state.northSouthScore : state.eastWestScore;
}

export default BelotScoreSheet;
