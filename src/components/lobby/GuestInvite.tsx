import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthContext } from '../../context/AuthContext';
import { useLanguage } from '../../i18n';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { countGuestGame, guestTally, inviteDue, type GuestTally } from './guestTally';

/**
 * From a guest's session to registering: the guest's session ends - a guest
 * has no account to carry over - and the sign-in screen opens on the
 * registration card.
 */
export function useRegisterFromGuest(): () => void {
    const navigate = useNavigate();
    const { logout } = useAuthContext();
    return () => {
        logout();
        navigate('/?register', { replace: true });
    };
}

interface GuestInviteProps {
    /**
     * Where it stands: `strip` above the hub's games, `line` under a game's
     * start button, `result` at the foot of a finished game.
     */
    variant: 'strip' | 'line' | 'result';
    /** On a result: the game just finished, counted into the guest's tally. */
    game?: { id: string; won: boolean };
}

/**
 * The one thing a guest is asked: register, to play people. Said the same
 * way wherever it stands, and never in the way of the game itself - and not
 * before the guest's first win or third game, so it asks someone who has had
 * a game worth coming back for, and says what they have played so far.
 */
const GuestInvite: React.FC<GuestInviteProps> = ({ variant, game }) => {
    const { t, tc } = useLanguage();
    const { user } = useAuthContext();
    const register = useRegisterFromGuest();
    const username = user?.username ?? '';
    // Counted once, as the result is first drawn; the tally skips a game it
    // has already counted, so a redraw (or React's double render) adds nothing.
    const [tally] = useState<GuestTally>(() =>
        game ? countGuestGame(username, game.id, game.won) : guestTally(username));

    if (!inviteDue(tally)) return null;

    const sofar = tally.wins > 0 ? tc('guest.tallyWins', tally.wins) : tc('guest.tallyGames', tally.games);
    const firstWin = !!game?.won && tally.wins === 1;

    if (variant === 'line') {
        return (
            <p className="guest-invite guest-invite--line">
                {t('guest.preludePeople')}
                <button type="button" className="btn btn--link" onClick={register}>
                    {t('guest.registerMenu')}
                </button>
            </p>
        );
    }

    return (
        <section
            className={`guest-invite guest-invite--${variant}`}
            aria-label={variant === 'result' ? t('guest.resultTitle') : t('guest.stripTitle')}
        >
            <span className="guest-invite__mark" aria-hidden="true">
                <Icon name="users" size={20} />
            </span>
            <span className="guest-invite__text">
                <span className="guest-invite__title">
                    {variant === 'result'
                        ? (firstWin ? t('guest.firstWin') : t('guest.resultTitle'))
                        : t('guest.stripTitle')}
                </span>
                <span className="guest-invite__body">
                    {sofar} {t('guest.stripText')}
                </span>
            </span>
            <Button variant="secondary" size="sm" className="guest-invite__go" onClick={register}>
                {t('guest.register')}
            </Button>
        </section>
    );
};

export default GuestInvite;
