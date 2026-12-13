import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthContext } from '../../context/AuthContext';
import { useLanguage } from '../../i18n';
import Button from '../ui/Button';
import Icon from '../ui/Icon';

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
}

/**
 * The one thing a guest is asked: register, to play people. Said the same
 * way wherever it stands, and never in the way of the game itself.
 */
const GuestInvite: React.FC<GuestInviteProps> = ({ variant }) => {
    const { t } = useLanguage();
    const register = useRegisterFromGuest();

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
                    {variant === 'result' ? t('guest.resultTitle') : t('guest.stripTitle')}
                </span>
                <span className="guest-invite__body">
                    {variant === 'result' ? t('guest.resultText') : t('guest.stripText')}
                </span>
            </span>
            <Button variant="secondary" size="sm" className="guest-invite__go" onClick={register}>
                {t('guest.register')}
            </Button>
        </section>
    );
};

export default GuestInvite;
