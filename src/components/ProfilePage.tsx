import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { userService } from '../api/userService';
import { emailLimitOf, type EmailLimit } from '../api/emailLimit';
import EmailLimitDialog from './EmailLimitDialog';
import { GameKey, GameStats, SettingsResponse } from '../types/user.types';
import { useAuthContext } from '../context/AuthContext';
import Modal from './ui/Modal';
import Button from './ui/Button';
import Field from './ui/Field';
import Note from './ui/Note';
import Icon from './ui/Icon';
import GameStatsCard from './GameStatsCard';
import { servicesService } from '../api/servicesService';
import LanguageSwitch from './ui/LanguageSwitch';
import { adoptLanguage, useLanguage } from '../i18n';
import type { AccountView } from './lobby/AccountMenu';

interface ProfilePageProps {
    username: string;
    onClose: () => void;
    /** Which of the player's two pages: their record, or their settings. */
    view?: AccountView;
}

type PasswordErrors = Partial<Record<'currentPassword' | 'newPassword' | 'confirmPassword', string>>;

const PASSWORD_RE = /^[A-Za-z0-9!@#$%^&*()_+=\-.,?]+$/;

const ProfilePage: React.FC<ProfilePageProps> = ({ username, onClose, view = 'stats' }) => {
    const navigate = useNavigate();
    const { t } = useLanguage();
    const { logout } = useAuthContext();

    // Each page asks for its own: the record at every game, or the account.
    const [stats, setStats] = useState<Partial<Record<GameKey, GameStats>> | null>(null);
    const [settings, setSettings] = useState<SettingsResponse | null>(null);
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
    const [mailLimit, setMailLimit] = useState<EmailLimit | null>(null);

    const abortRef = useRef<AbortController | null>(null);
    const currentPwRef = useRef<HTMLInputElement>(null);
    const newPwRef = useRef<HTMLInputElement>(null);
    const confirmPwRef = useRef<HTMLInputElement>(null);
    const deletePwRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        const fetchPage = async () => {
            try {
                setIsLoading(true);
                setError(null);
                if (view === 'stats') {
                    const data = await userService.getStats(controller.signal);
                    if (!controller.signal.aborted) setStats(data.stats ?? {});
                } else {
                    const data = await userService.getSettings(controller.signal);
                    if (!controller.signal.aborted) {
                        setSettings(data);
                        adoptLanguage(data.language);
                    }
                }
            } catch (err: any) {
                if (!controller.signal.aborted && err.name !== 'CanceledError' && !err.message?.includes('canceled')) {
                    setError(t('profile.loadFailed'));
                    console.error('Error fetching the page:', err);
                }
            } finally {
                if (!controller.signal.aborted) setIsLoading(false);
            }
        };

        fetchPage();
        return () => controller.abort();
    }, [view]);

    useEffect(() => {
        if (settings?.isEmailConfirmed) {
            setResendMessage(null);
            setEmailSent(false);
        }
    }, [settings?.isEmailConfirmed]);

    /**
     * Rating and rank are per game, so the page lists one record per game —
     * the games this player is offered, in the order the hub shows them, or
     * all of them before the offer is known.
     */
    const offered = servicesService.lastKnown();
    const gameCards: { key: GameKey; title: string; stats: GameStats }[] = stats
        ? (['BELOT', 'SANTASE', 'TABLA'] as const)
              .filter((key) => !offered || offered.includes(key))
              .flatMap((key) => {
                  const record = stats[key];
                  return record ? [{ key, title: t(`games.${key}.title`), stats: record }] : [];
              })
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
                        setSettings(await userService.getSettings());
                    } catch (err) {
                        console.error('Error refreshing profile:', err);
                    }
                }, 1000);
            }
        } catch (err) {
            const limit = emailLimitOf(err);
            if (limit) {
                setMailLimit(limit);
                return;
            }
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
            const limit = emailLimitOf(err);
            if (limit) {
                setShowDeleteConfirm(false);
                setMailLimit(limit);
                return;
            }
            setDeleteError(t('profile.deleteFailed'));
            console.error('Error deleting account:', err);
        } finally {
            setIsDeletingAccount(false);
        }
    };

    /* ---------------- render ---------------- */

    return (
        <>
            <Modal
                title={view === 'stats' ? t('profile.statsTitle') : t('profile.settingsTitle')}
                width={view === 'stats' ? 'wide' : undefined}
                onClose={onClose}
            >
                {isLoading ? (
                    <div className="lobby profile">
                        {/* Skeletons reserve the real layout so nothing jumps when data lands */}
                        {view === 'stats' ? (
                            <>
                                <div className="skeleton" style={{ height: 34, width: '46%' }} />
                                <div className="profile__games">
                                    <div className="skeleton" style={{ height: 156 }} />
                                    <div className="skeleton" style={{ height: 156 }} />
                                </div>
                            </>
                        ) : (
                            <div className="settings">
                                <div className="skeleton" style={{ height: 120 }} />
                                <div className="skeleton" style={{ height: 88 }} />
                                <div className="skeleton" style={{ height: 88 }} />
                            </div>
                        )}
                        <span className="sr-only">{t('profile.loading')}</span>
                    </div>
                ) : error ? (
                    <Note tone="error">{error}</Note>
                ) : stats && view === 'stats' ? (
                    <div className="lobby profile">
                        <h3 className="profile__name">{username}</h3>

                        {/* One record per game, each with its own rank. Side by
                            side once there is room. */}
                        <div className="profile__games">
                            {gameCards.map((game) => (
                                <GameStatsCard key={game.key} title={game.title} stats={game.stats} />
                            ))}
                        </div>
                    </div>
                ) : settings && view === 'settings' ? (
                    <div className="lobby profile settings">
                        {/* Every row the same: what it is on the left, what can
                            be done about it on the right - on a phone too. */}
                        <section className="settings__group" aria-label={t('profile.account')}>
                            <div className="settings__row">
                                <span className="settings__text">
                                    <span className="settings__label">{t('profile.username')}</span>
                                    <span className="settings__value">{username}</span>
                                </span>
                            </div>
                            <div className="settings__row">
                                <span className="settings__text">
                                    <span className="settings__label">{t('profile.email')}</span>
                                    {settings.email && (
                                        <span className="settings__value truncate" title={settings.email}>
                                            {settings.email}
                                        </span>
                                    )}
                                </span>
                                <span className="settings__control">
                                    {settings.isEmailConfirmed ? (
                                        <span className="profile__email-state profile__email-state--ok">
                                            <Icon name="checkCircle" size={16} />
                                            {t('profile.emailConfirmedShort')}
                                        </span>
                                    ) : emailSent ? (
                                        <span className="profile__email-state profile__email-state--sent">
                                            <Icon name="mail" size={16} />
                                            {t('profile.emailSentShort')}
                                        </span>
                                    ) : (
                                        <Button
                                            variant="secondary"
                                            size="sm"
                                            icon="mail"
                                            className="profile__confirm"
                                            loading={isResendingEmail}
                                            onClick={handleResendEmail}
                                            aria-label={t('profile.sendConfirmation')}
                                        >
                                            {t('profile.confirmEmail')}
                                        </Button>
                                    )}
                                </span>
                            </div>
                            {resendMessage && <Note tone={resendMessage.tone}>{resendMessage.text}</Note>}
                        </section>

                        <section className="settings__group">
                            {/* Kept on the account: another device and the emails follow it. */}
                            <div className="settings__row">
                                <span className="settings__text">
                                    <span className="settings__label">{t('profile.language')}</span>
                                </span>
                                <LanguageSwitch variant="row" className="settings__control" />
                            </div>
                            <div className="settings__row">
                                <span className="settings__text">
                                    <span className="settings__label">{t('profile.password')}</span>
                                    <span className="settings__hint">{t('profile.passwordText')}</span>
                                </span>
                                <Button
                                    variant="secondary"
                                    size="sm"
                                    icon="lock"
                                    className="settings__control"
                                    onClick={openPasswordChange}
                                    aria-label={t('profile.changePassword')}
                                >
                                    {t('profile.change')}
                                </Button>
                            </div>
                        </section>

                        {/* Destructive, so set apart at the foot, in red. */}
                        <section className="settings__group settings__group--danger">
                            <div className="settings__row">
                                <span className="settings__text">
                                    <span className="settings__label">{t('profile.deleteTitle')}</span>
                                    <span className="settings__hint">{t('profile.deleteShort')}</span>
                                </span>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    icon="trash"
                                    className="settings__control profile__delete-btn"
                                    onClick={() => {
                                        setDeletePassword('');
                                        setDeleteError(null);
                                        setShowDeleteConfirm(true);
                                    }}
                                    aria-label={t('profile.deleteAccount')}
                                >
                                    {t('profile.delete')}
                                </Button>
                            </div>
                        </section>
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
                    className="account-dialog"
                    actions={
                        <>
                            <Button variant="ghost" onClick={() => setShowPasswordChange(false)}>
                                {t('common.cancel')}
                            </Button>
                            <Button type="submit" form="password-form" variant="primary" loading={isChangingPassword}>
                                {t('profile.change')}
                            </Button>
                        </>
                    }
                >
                    <form id="password-form" className="account-dialog__body" onSubmit={handleChangePassword} noValidate>
                        <p className="account-dialog__lead">
                            <Icon name="lock" size={18} />
                            {t('profile.passwordText')}
                        </p>
                        <div className="account-dialog__fields">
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
                        </div>

                        {passwordBanner && <Note tone={passwordBanner.tone}>{passwordBanner.text}</Note>}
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
                    className="account-dialog"
                    actions={
                        <>
                            <Button variant="ghost" onClick={() => setShowDeleteConfirm(false)}>
                                {t('common.cancel')}
                            </Button>
                            <Button variant="danger" loading={isDeletingAccount} onClick={handleDeleteAccount}>
                                {t('profile.delete')}
                            </Button>
                        </>
                    }
                >
                    <div className="account-dialog__body">
                        <p className="account-dialog__lead account-dialog__lead--danger">
                            <Icon name="trash" size={18} />
                            {t('profile.deleteWarning')}
                        </p>

                        <div className="account-dialog__fields">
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
                            hint={t('profile.deleteText')}
                            placeholder="••••••••"
                            required
                        />
                        </div>
                    </div>
                </Modal>
            )}

            {/* ---- the address has had its emails for today ---- */}
            {mailLimit && <EmailLimitDialog limit={mailLimit} onClose={() => setMailLimit(null)} />}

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
