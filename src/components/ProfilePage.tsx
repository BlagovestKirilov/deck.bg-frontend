import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { userService } from '../api/userService';
import { GameKey, GameStats, ProfileResponse } from '../types/user.types';
import { useAuthContext } from '../context/AuthContext';
import Modal from './ui/Modal';
import Button from './ui/Button';
import Field from './ui/Field';
import Note from './ui/Note';
import Icon from './ui/Icon';
import GameStatsCard from './GameStatsCard';
import { belotService } from '../api/belotService';
import { servicesService } from '../api/servicesService';
import { BelotProfile } from '../types/belot.types';
import LanguageSwitch from './ui/LanguageSwitch';
import { adoptLanguage, useLanguage } from '../i18n';

interface ProfilePageProps {
    username: string;
    onClose: () => void;
}

type PasswordErrors = Partial<Record<'currentPassword' | 'newPassword' | 'confirmPassword', string>>;

const PASSWORD_RE = /^[A-Za-z0-9!@#$%^&*()_+=\-.,?]+$/;

const ProfilePage: React.FC<ProfilePageProps> = ({ username, onClose }) => {
    const navigate = useNavigate();
    const { t } = useLanguage();
    const { logout } = useAuthContext();

    const [profile, setProfile] = useState<ProfileResponse | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [isResendingEmail, setIsResendingEmail] = useState(false);
    const [resendMessage, setResendMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
    const [emailSent, setEmailSent] = useState(false);

    const [showPasswordChange, setShowPasswordChange] = useState(false);
    const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
    const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({});
    const [passwordBanner, setPasswordBanner] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
    const [isChangingPassword, setIsChangingPassword] = useState(false);

    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deletePassword, setDeletePassword] = useState('');
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const [isDeletingAccount, setIsDeletingAccount] = useState(false);
    const [showDeleteSuccess, setShowDeleteSuccess] = useState(false);

    const abortRef = useRef<AbortController | null>(null);
    const currentPwRef = useRef<HTMLInputElement>(null);
    const newPwRef = useRef<HTMLInputElement>(null);
    const confirmPwRef = useRef<HTMLInputElement>(null);
    const deletePwRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        const fetchProfile = async () => {
            try {
                setIsLoading(true);
                setError(null);
                const data = await userService.getProfile(controller.signal);
                if (!controller.signal.aborted) {
                    setProfile(data);
                    adoptLanguage(data.language);
                }
            } catch (err: any) {
                if (!controller.signal.aborted && err.name !== 'CanceledError' && !err.message?.includes('canceled')) {
                    setError(t('profile.loadFailed'));
                    console.error('Error fetching profile:', err);
                }
            } finally {
                if (!controller.signal.aborted) setIsLoading(false);
            }
        };

        fetchProfile();
        return () => controller.abort();
    }, []);

    useEffect(() => {
        if (profile?.isEmailConfirmed) {
            setResendMessage(null);
            setEmailSent(false);
        }
    }, [profile?.isEmailConfirmed]);

    // Belot keeps its record in its own schema, so it is a second request —
    // and only for a player who is offered belot at all. Everyone else is
    // shown the two games they have.
    const [belot, setBelot] = useState<BelotProfile | null>(null);

    useEffect(() => {
        const offered = servicesService.lastKnown();
        if (!offered?.includes('BELOT')) return undefined;

        const controller = new AbortController();
        belotService.profile(controller.signal)
            .then((record) => {
                if (!controller.signal.aborted) setBelot(record);
            })
            .catch(() => {
                // No record yet, or an older server: the card is left out.
            });
        return () => controller.abort();
    }, []);

    /**
     * Rating and rank are per game, so the profile lists one card per game.
     *
     * `stats` is the current shape; the legacy top-level santaseWins/Losses are
     * still read as a fallback so an older server does not blank the page.
     */
    const gameCards: { key: GameKey; title: string; stats: GameStats }[] =
        profile
            ? ([
                  { key: 'SANTASE' as const, title: t('games.SANTASE.title') },
                  { key: 'TABLA' as const, title: t('games.TABLA.title') },
              ]
                  .map((game) => {
                      const stats = profile.stats?.[game.key]
                          ?? (game.key === 'SANTASE'
                              ? {
                                    wins: profile.santaseWins ?? 0,
                                    losses: profile.santaseLosses ?? 0,
                                    rank: profile.rank,
                                    placementGamesRemaining: Math.max(
                                        0, 10 - (profile.santaseWins ?? 0) - (profile.santaseLosses ?? 0)),
                                }
                              : null);
                      return stats ? { ...game, stats } : null;
                  })
                  .filter(Boolean) as { key: GameKey; title: string; stats: GameStats }[])
            : [];

    /* ---------------- email confirmation ---------------- */

    const handleResendEmail = async () => {
        setIsResendingEmail(true);
        setResendMessage(null);

        try {
            const result = await userService.resendEmail();
            setResendMessage({ tone: result.success ? 'success' : 'error', text: result.message });

            if (result.success) {
                setEmailSent(true);
                setTimeout(async () => {
                    try {
                        setProfile(await userService.getProfile());
                    } catch (err) {
                        console.error('Error refreshing profile:', err);
                    }
                }, 1000);
            }
        } catch (err) {
            setResendMessage({ tone: 'error', text: t('profile.emailFailed') });
            console.error('Error resending email:', err);
        } finally {
            setIsResendingEmail(false);
        }
    };

    /* ---------------- password change ---------------- */

    const validatePassword = (): PasswordErrors => {
        const next: PasswordErrors = {};
        const { currentPassword, newPassword, confirmPassword } = passwordForm;

        if (!currentPassword) next.currentPassword = t('profile.currentEmpty');

        if (!newPassword) next.newPassword = t('profile.newEmpty');
        else if (newPassword.length < 5 || newPassword.length > 50)
            next.newPassword = t('password.size');
        else if (!PASSWORD_RE.test(newPassword)) next.newPassword = t('password.chars');
        else if (newPassword === currentPassword)
            next.newPassword = t('profile.sameAsCurrent');

        if (newPassword && newPassword !== confirmPassword) next.confirmPassword = t('password.mismatch');

        return next;
    };

    const onPasswordChange = (key: keyof typeof passwordForm) => (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setPasswordForm((f) => ({ ...f, [key]: value }));
        setPasswordErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
        setPasswordBanner(null);
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        const found = validatePassword();
        setPasswordErrors(found);
        if (Object.keys(found).length > 0) {
            if (found.currentPassword) currentPwRef.current?.focus();
            else if (found.newPassword) newPwRef.current?.focus();
            else confirmPwRef.current?.focus();
            return;
        }

        setIsChangingPassword(true);
        setPasswordBanner(null);

        try {
            const result = await userService.changePassword(passwordForm.currentPassword, passwordForm.newPassword);

            if (result.success) {
                setPasswordBanner({ tone: 'success', text: result.message });
                setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
                setTimeout(() => {
                    setShowPasswordChange(false);
                    setPasswordBanner(null);
                }, 1800);
            } else {
                setPasswordBanner({ tone: 'error', text: result.message });
            }
        } catch (err) {
            setPasswordBanner({ tone: 'error', text: t('profile.passwordFailed') });
            console.error('Error changing password:', err);
        } finally {
            setIsChangingPassword(false);
        }
    };

    const openPasswordChange = () => {
        setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
        setPasswordErrors({});
        setPasswordBanner(null);
        setShowPasswordChange(true);
    };

    /* ---------------- account deletion ---------------- */

    const handleDeleteAccount = async () => {
        if (!deletePassword) {
            setDeleteError(t('password.empty'));
            deletePwRef.current?.focus();
            return;
        }
        if (deletePassword.length < 5 || deletePassword.length > 50) {
            setDeleteError(t('password.size'));
            deletePwRef.current?.focus();
            return;
        }
        if (!PASSWORD_RE.test(deletePassword)) {
            setDeleteError(t('password.chars'));
            deletePwRef.current?.focus();
            return;
        }

        setIsDeletingAccount(true);
        setDeleteError(null);

        try {
            const result = await userService.sendUserDeletionEmail(deletePassword);
            if (result.success) {
                setShowDeleteConfirm(false);
                setShowDeleteSuccess(true);
            } else {
                setDeleteError(result.message);
            }
        } catch (err) {
            setDeleteError(t('profile.deleteFailed'));
            console.error('Error deleting account:', err);
        } finally {
            setIsDeletingAccount(false);
        }
    };

    /* ---------------- render ---------------- */

    return (
        <>
            <Modal title={t('profile.title')} width="wide" onClose={onClose}>
                {isLoading ? (
                    <div className="lobby profile">
                        {/* Skeletons reserve the real layout so nothing jumps when data lands */}
                        <div className="profile__id">
                            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                                <div className="skeleton" style={{ height: 34, width: '46%' }} />
                                <div className="skeleton" style={{ height: 14, width: '70%' }} />
                            </div>
                        </div>
                        <div className="profile__games">
                            <div className="skeleton" style={{ height: 156 }} />
                            <div className="skeleton" style={{ height: 156 }} />
                        </div>
                        <span className="sr-only">{t('profile.loading')}</span>
                    </div>
                ) : error ? (
                    <Note tone="error">{error}</Note>
                ) : profile ? (
                    <div className="lobby profile">
                        {/* Who this is, and whether their email is confirmed —
                            the one thing on the page that may need doing. */}
                        <header className="profile__id">
                            <div className="profile__who">
                                <h3 className="profile__name">{username}</h3>
                                <p className="profile__email">
                                    <span
                                        className={`profile__email-state ${
                                            profile.isEmailConfirmed
                                                ? 'profile__email-state--ok'
                                                : 'profile__email-state--bad'
                                        }`}
                                    >
                                        <Icon name={profile.isEmailConfirmed ? 'checkCircle' : 'xCircle'} size={15} />
                                        {profile.isEmailConfirmed ? t('profile.emailConfirmed') : t('profile.emailNotConfirmed')}
                                    </span>

                                    {!profile.isEmailConfirmed && !emailSent && (
                                        <button
                                            type="button"
                                            className="btn btn--link"
                                            disabled={isResendingEmail}
                                            onClick={handleResendEmail}
                                        >
                                            {isResendingEmail ? t('profile.sending') : t('profile.sendConfirmation')}
                                        </button>
                                    )}
                                </p>
                            </div>
                        </header>

                        {resendMessage && <Note tone={resendMessage.tone}>{resendMessage.text}</Note>}

                        {/* One record per game, each with its own rank. Side by
                            side once there is room. */}
                        <div className="profile__games">
                            {gameCards.map((game) => (
                                <GameStatsCard key={game.key} title={game.title} stats={game.stats} />
                            ))}
                            {belot && <GameStatsCard title={t('games.BELOT.title')} stats={belot} />}
                        </div>

                        {/* Kept on the account: another device and the emails
                            follow it. */}
                        <div className="profile__lang">
                            <LanguageSwitch variant="full" />
                            <p className="profile__lang-hint">{t('profile.languageHint')}</p>
                        </div>

                        <div className="profile__actions">
                            <Button variant="secondary" icon="lock" onClick={openPasswordChange}>
                                {t('profile.changePassword')}
                            </Button>

                            <button
                                type="button"
                                className="btn btn--link profile__delete"
                                onClick={() => {
                                    setDeletePassword('');
                                    setDeleteError(null);
                                    setShowDeleteConfirm(true);
                                }}
                            >
                                {t('profile.deleteAccount')}
                            </button>
                        </div>
                    </div>
                ) : null}
            </Modal>

            {/* ---- change password ---- */}
            {showPasswordChange && (
                <Modal
                    title={t('profile.passwordTitle')}
                    onClose={() => setShowPasswordChange(false)}
                    width="narrow"
                    dismissOnScrim={false}
                >
                    <form onSubmit={handleChangePassword} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
                        <Field
                            ref={currentPwRef}
                            label={t('profile.currentPassword')}
                            name="currentPassword"
                            type="password"
                            autoComplete="current-password"
                            value={passwordForm.currentPassword}
                            onChange={onPasswordChange('currentPassword')}
                            error={passwordErrors.currentPassword}
                            placeholder="••••••••"
                            required
                        />
                        <Field
                            ref={newPwRef}
                            label={t('profile.newPassword')}
                            name="newPassword"
                            type="password"
                            autoComplete="new-password"
                            value={passwordForm.newPassword}
                            onChange={onPasswordChange('newPassword')}
                            error={passwordErrors.newPassword}
                            hint={t('profile.newPasswordHint')}
                            placeholder="••••••••"
                            required
                        />
                        <Field
                            ref={confirmPwRef}
                            label={t('profile.confirmPassword')}
                            name="confirmPassword"
                            type="password"
                            autoComplete="new-password"
                            value={passwordForm.confirmPassword}
                            onChange={onPasswordChange('confirmPassword')}
                            error={passwordErrors.confirmPassword}
                            placeholder="••••••••"
                            required
                        />

                        {passwordBanner && <Note tone={passwordBanner.tone}>{passwordBanner.text}</Note>}

                        <Button type="submit" variant="primary" block loading={isChangingPassword}>
                            {t('profile.changePassword')}
                        </Button>
                    </form>
                </Modal>
            )}

            {/* ---- delete account confirmation ---- */}
            {showDeleteConfirm && (
                <Modal
                    title={t('profile.deleteTitle')}
                    tone="danger"
                    width="narrow"
                    onClose={() => setShowDeleteConfirm(false)}
                    dismissOnScrim={false}
                    actions={
                        <>
                            <Button variant="ghost" onClick={() => setShowDeleteConfirm(false)}>
                                {t('common.cancel')}
                            </Button>
                            <Button variant="danger" loading={isDeletingAccount} onClick={handleDeleteAccount}>
                                {t('profile.deleteAccount')}
                            </Button>
                        </>
                    }
                >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
                        <Note tone="warning">
                            {t('profile.deleteWarning')}
                        </Note>

                        <p style={{ color: 'var(--text-2)', fontSize: 'var(--fs-sm)' }}>
                            {t('profile.deleteText')}
                        </p>

                        <Field
                            ref={deletePwRef}
                            label={t('auth.password')}
                            type="password"
                            autoComplete="current-password"
                            value={deletePassword}
                            onChange={(e) => {
                                setDeletePassword(e.target.value);
                                if (deleteError) setDeleteError(null);
                            }}
                            error={deleteError}
                            placeholder="••••••••"
                            required
                        />
                    </div>
                </Modal>
            )}

            {/* ---- deletion email sent ---- */}
            {showDeleteSuccess && (
                <Modal
                    title={t('profile.deleteSentTitle')}
                    width="narrow"
                    dismissOnScrim={false}
                    actions={
                        <Button
                            variant="primary"
                            onClick={() => {
                                setShowDeleteSuccess(false);
                                logout();
                                navigate('/');
                            }}
                        >
                            {t('common.gotIt')}
                        </Button>
                    }
                >
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--sp-4)', textAlign: 'center' }}>
                        <span style={{ ...avatarStyle, color: 'var(--success)', background: 'var(--success-wash)' }}>
                            <Icon name="mail" size="48%" />
                        </span>
                        <p style={{ color: 'var(--text-2)' }}>
                            {t('profile.deleteSentText')}
                        </p>
                    </div>
                </Modal>
            )}
        </>
    );
};

const avatarStyle: React.CSSProperties = {
    display: 'grid',
    placeItems: 'center',
    width: 'clamp(76px, 22vw, 104px)',
    height: 'clamp(76px, 22vw, 104px)',
    borderRadius: '50%',
    background: 'linear-gradient(150deg, var(--surface-3), var(--surface-1))',
    border: '1px solid var(--line-gold)',
    color: 'var(--gold)',
    boxShadow: 'var(--sh-2)',
};

export default ProfilePage;
