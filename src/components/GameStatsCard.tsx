import React from 'react';
import { GameStats } from '../types/user.types';
import RankBadge, { rankName } from './RankBadge';
import { useLanguage } from '../i18n';

interface Props {
    title: string;
    /**
     * Every game has a rank on the same ladder, belot included — belot keeps
     * its record in its own schema and is asked for separately, but what comes
     * back is this shape.
     */
    stats: GameStats;
}

/**
 * One game's record: rank, wins, losses and the share won.
 *
 * Each game is ranked separately, so the profile shows one of these per game
 * rather than a single account-wide number — a Santase rank says nothing about
 * how someone plays табла.
 */
const GameStatsCard: React.FC<Props> = ({ title, stats }) => {
    const { t, tc } = useLanguage();
    const { wins, losses, rank, placementGamesRemaining } = stats;
    const total = wins + losses;
    const winPct = total > 0 ? Math.round((wins / total) * 100) : 0;
    const inPlacement = placementGamesRemaining > 0;

    return (
        <section className="record" aria-label={t('stats.label', { game: title })}>
            <header className="record__head">
                <h4 className="record__game">{title}</h4>
                <span className="record__rank">
                    {inPlacement
                        ? tc('ranks.gamesToRank', placementGamesRemaining)
                        : rankName(rank)}
                    <RankBadge rank={rank} size="small" placementGamesRemaining={placementGamesRemaining} />
                </span>
            </header>

            <dl className="record__nums">
                <div className="record__num">
                    <dt>{t('stats.wins')}</dt>
                    <dd>{wins}</dd>
                </div>
                <div className="record__num">
                    <dt>{t('stats.losses')}</dt>
                    <dd>{losses}</dd>
                </div>
                <div className="record__num">
                    <dt>{t('stats.games')}</dt>
                    <dd>{total}</dd>
                </div>
            </dl>

            {total > 0 ? (
                <>
                    <div
                        className="record__ratio"
                        role="img"
                        aria-label={t('stats.ratio', { wins, losses, pct: winPct })}
                    >
                        <span className="record__ratio-win" style={{ width: `${winPct}%` }} />
                        <span className="record__ratio-loss" style={{ width: `${100 - winPct}%` }} />
                    </div>
                    <p className="record__note">
                        {t('stats.won', { pct: winPct })}
                    </p>
                </>
            ) : (
                <p className="record__note">{t('stats.none')}</p>
            )}
        </section>
    );
};

export default GameStatsCard;
