import React, { useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { RankMedal, rankName } from '../RankBadge';
import { friendService } from '../../api/friendService';
import { FriendRanksResponse, FriendView, GameRankView } from '../../types/friends.types';
import { GAMES } from '../lobby/gameCatalogue';

const titleOf = (key: string) => GAMES.find((game) => game.key === key)?.title ?? key;

/** What stands under a game's name: the games won in it. */
const winsLine = (game: GameRankView) => `${game.wins} ${game.wins === 1 ? 'победа' : 'победи'}`;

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
        ? `Играе ${titleOf(friend.playing)}`
        : friend.online ? 'На линия' : 'Извън линия';

    return (
        <Modal
            title={friend.username}
            width="narrow"
            className="lobby sheet friend-card"
            onClose={onClose}
            actions={
                <>
                    <Button variant="ghost" onClick={onClose}>Затвори</Button>
                    <Button variant="primary" icon="play" disabled={!canInvite} onClick={onInvite}>Покани</Button>
                </>
            }
        >
            <div className="friend-card__body">
                <p className="friend-card__status">{status}</p>

                {failed ? (
                    <div className="friend-card__failed" role="alert">
                        <p>Ранговете не се заредиха.</p>
                        <Button size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
                            Опитай пак
                        </Button>
                    </div>
                ) : !ranks ? (
                    <p className="friend-card__loading" role="status">
                        <span className="spinner" aria-hidden="true" />
                        Зареждане на ранговете
                    </p>
                ) : ranks.games.length === 0 ? (
                    <p className="friend-card__none">
                        {friend.username} още няма ранг в нито една игра.
                    </p>
                ) : (
                    <ul className="friend-card__games" aria-label={`Рангове на ${friend.username}`}>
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
