import React, { useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { friendService } from '../../api/friendService';
import { Friends } from '../../hooks/useFriends';
import { ChallengeView } from '../../types/friends.types';
import { GAMES } from '../lobby/gameCatalogue';
import { CountdownRing, useSecondsLeft } from './countdown';

const titleOf = (key: string) => GAMES.find((game) => game.key === key)?.title ?? key;

/**
 * A challenge to a game, on the hub: the one made to this player asks for an
 * answer in a dialog; the one they made waits in a bar at the foot of the
 * screen, where it can be taken back. Either runs out on its own after a
 * minute. Accepting opens the game on both screens.
 */
const ChallengeCard: React.FC<{ friends: Friends }> = ({ friends }) => {
    const incoming = friends.page?.incomingChallenge ?? null;
    const outgoing = friends.page?.outgoingChallenge ?? null;
    return (
        <>
            {incoming && <Incoming key={incoming.id} challenge={incoming} friends={friends} />}
            {outgoing && <Outgoing key={outgoing.id} challenge={outgoing} friends={friends} />}
        </>
    );
};

const Incoming: React.FC<{ challenge: ChallengeView; friends: Friends }> = ({ challenge, friends }) => {
    const seconds = useSecondsLeft(challenge.expiresAt);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const game = titleOf(challenge.game);

    const decline = () => void friends.act(() => friendService.declineChallenge(challenge.id));

    if (seconds === 0) return null;

    return (
        <Modal
            title="Покана за игра"
            width="narrow"
            className="lobby sheet challenge"
            dismissOnScrim={false}
            onClose={decline}
            actions={
                <>
                    <Button variant="ghost" disabled={busy} onClick={decline}>Откажи</Button>
                    <Button
                        variant="primary"
                        loading={busy}
                        onClick={async () => {
                            setBusy(true);
                            const failed = await friends.acceptChallenge(challenge.id);
                            if (failed) {
                                setError(failed);
                                setBusy(false);
                            }
                        }}
                    >
                        Играй
                    </Button>
                </>
            }
        >
            <div className="challenge__body">
                <p className="challenge__line">
                    <strong>{challenge.from}</strong> те кани на {game}.
                </p>
                <p className="challenge__note">Приятелска игра: не влияе на ранга.</p>
                <div className="challenge__clock" role="timer" aria-label={`Остават ${seconds} секунди`}>
                    <span className="challenge__fuse" style={{ transform: `scaleX(${seconds / 60})` }} />
                </div>
                {error && <p className="friends__error" role="alert">{error}</p>}
            </div>
        </Modal>
    );
};

/** How long a challenge waits for its answer: the ring's full turn. */
const ANSWER_SECONDS = 60;

const Outgoing: React.FC<{ challenge: ChallengeView; friends: Friends }> = ({ challenge, friends }) => {
    const seconds = useSecondsLeft(challenge.expiresAt);
    if (seconds === 0) return null;
    return (
        <div className="challenge-bar" role="status" aria-live="polite">
            <CountdownRing seconds={seconds} total={ANSWER_SECONDS} />
            <span className="challenge-bar__text">
                <span className="challenge-bar__who">Чакаме <strong>{challenge.to}</strong></span>
                <span className="challenge-bar__what">Покана за {titleOf(challenge.game)}</span>
            </span>
            <Button size="sm" variant="ghost"
                    onClick={() => void friends.act(() => friendService.cancelChallenge(challenge.id))}>
                Оттегли
            </Button>
        </div>
    );
};

export default ChallengeCard;
