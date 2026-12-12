import React, { useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { RankMedal, rankName } from '../RankBadge';
import { friendService } from '../../api/friendService';
import { FriendRanksResponse, FriendView, GameRankView } from '../../types/friends.types';
import { GAMES } from '../lobby/gameCatalogue';
import { t, tc } from '../../i18n';

const titleOf = (key: string) => GAMES.find((game) => game.key === key)?.title ?? key;

/** What stands under a game's name: the games won in it. */
const winsLine = (game: GameRankView) => tc('friendCard.wins', game.wins);

interface FriendCardProps {
    friend: FriendView;
    /** Whether Покани can be pressed now: they are free, and nothing of yours is waiting. */
    canInvite: boolean;
    onInvite: () => void;
    onClose: () => void;
}

/**
 * A friend, opened: where they stand in every game, their best first. The
 * list does not carry ranks — it is read on every change — so they are asked
 * for here, once, when the card opens.
 */
const FriendCard: React.FC<FriendCardProps> = ({ friend, canInvite, onInvite, onClose }) => {
    const [ranks, setRanks] = useState<FriendRanksResponse | null>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        setFailed(false);
        friendService.ranks(friend.username, controller.signal)
            .then(setRanks)
            .catch((error) => {
                if (!controller.signal.aborted && error?.name !== 'CanceledError') setFailed(true);
            });
        return () => controller.abort();
    }, [friend.username, attempt]);

    const status = friend.playing
        ? t('friends.playing', { game: titleOf(friend.playing) })
        : friend.online ? t('friends.online') : t('friends.offline');

    return (
        <Modal
            title={friend.username}
            width="narrow"
            className="lobby sheet friend-card"
            onClose={onClose}
            actions={
                <>
                    <Button variant="ghost" onClick={onClose}>{t('common.close')}</Button>
                    <Button variant="primary" icon="play" disabled={!canInvite} onClick={onInvite}>{t('friends.invite')}</Button>
                </>
            }
        >
            <div className="friend-card__body">
                <p className="friend-card__status">{status}</p>

                {failed ? (
                    <div className="friend-card__failed" role="alert">
                        <p>{t('friendCard.failed')}</p>
                        <Button size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                            {t('common.tryAgain')}
                        </Button>
                    </div>
                ) : !ranks ? (
                    <p className="friend-card__loading" role="status">
                        <span className="spinner" aria-hidden="true" />
                        {t('friendCard.loading')}
                    </p>
                ) : ranks.games.length === 0 ? (
                    <p className="friend-card__none">
                        {t('friendCard.none', { username: friend.username })}
                    </p>
                ) : (
                    <ul className="friend-card__games" aria-label={t('friendCard.ranksOf', { username: friend.username })}>
                        {ranks.games.map((game) => (
                            <li key={game.game} className="friend-card__game">
                                <RankMedal rank={game.rank} size="medium" alt="" />
                                <span className="friend-card__what">
                                    <span className="friend-card__title">{titleOf(game.game)}</span>
                                    <span className="friend-card__record">{winsLine(game)}</span>
                                </span>
                                <span className="friend-card__rank">{rankName(game.rank)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </Modal>
    );
};

export default FriendCard;
