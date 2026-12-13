import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { rememberedUsername, useAuthContext } from '../context/AuthContext';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import { authService } from '../api/authService';
import { troubleOf } from '../api/serverTrouble';
import { emailLimitOf, type EmailLimit } from '../api/emailLimit';
import EmailLimitDialog from './EmailLimitDialog';
import Button from './ui/Button';
import Field from './ui/Field';
import Note from './ui/Note';
import Icon from './ui/Icon';
import Brand from './ui/Brand';
import FeltDrift from './lobby/FeltDrift';
import CardIndex from './lobby/CardIndex';
import { GAMES } from './lobby/gameCatalogue';
import LanguageSwitch from './ui/LanguageSwitch';
import { useLanguage } from '../i18n';

type Mode = 'login' | 'register' | 'forgot';

/**
 * The card each screen is printed on, indexed the way the cards in the game
 * are. (Cyrillic В for the jack read as a Latin B: a card that
 * does not exist.) Signing in is the ace; the others are a different card so
 * that turning between them reads as a new card coming up, not the same one
 * spinning in place.
 */
const CARD: Record<Mode, { rank: string; suit: string; red: boolean }> = {
    login:    { rank: 'A', suit: '♠', red: false },
    register: { rank: 'Q', suit: '♥', red: true },
    forgot:   { rank: 'Q', suit: '♦', red: true },
};

type FieldKey = 'username' | 'email' | 'password' | 'confirmPassword' | 'forgotEmail';
type Errors = Partial<Record<FieldKey, string>>;

const USERNAME_RE = /^[A-Za-z0-9]+$/;
const PASSWORD_RE = /^[A-Za-z0-9!@#$%^&*()_+=\-.,?]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const AuthPage: React.FC = () => {
    const { t, language } = useLanguage();
    const navigate = useNavigate();
    // A guest who chose to register lands here on the registration card.
    // The guest's session ends a moment before the address changes, so the
    // card turns to registering when the address says so, not only at mount.
    const [searchParams] = useSearchParams();
    const [mode, setMode] = useState<Mode>(() => (searchParams.has('register') ? 'register' : 'login'));
    const wantsRegister = searchParams.has('register');
    useEffect(() => {
        if (wantsRegister) setMode('register');
    }, [wantsRegister]);
    const { login } = useAuthContext();
    const [isGuestLoading, setIsGuestLoading] = useState(false);
    const [guestError, setGuestError] = useState<string | null>(null);
    // Signing in starts with the last name used on this device already filled,
    // so it pairs with the password the browser offers. Registration starts
    // blank — that is a new account, not the old one.
    const [form, setForm] = useState({
        username: rememberedUsername(), password: '', confirmPassword: '', email: '',
    });
    const [forgotEmail, setForgotEmail] = useState('');
    const [errors, setErrors] = useState<Errors>({});
    const [mailLimit, setMailLimit] = useState<EmailLimit | null>(null);
    const [formMessage, setFormMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
    const [isForgotLoading, setIsForgotLoading] = useState(false);
    // The name just registered: the card's button now leads to signing in
    // with it, rather than offering to make the same profile again.
    const [registeredAs, setRegisteredAs] = useState<string | null>(null);

    const { performAction, isLoading, error: serverError } = useAuth();

    // Without this the password field sits behind the on-screen keyboard with
    // nothing able to scroll on iOS and in the WebView.
    useKeyboardInset();

    const usernameRef = useRef<HTMLInputElement>(null);
    const emailRef = useRef<HTMLInputElement>(null);
    const passwordRef = useRef<HTMLInputElement>(null);
    const confirmRef = useRef<HTMLInputElement>(null);
    const forgotRef = useRef<HTMLInputElement>(null);

    const isLogin = mode === 'login';
    const isRegister = mode === 'register';
    const isForgot = mode === 'forgot';

    // Switching mode is a fresh start: no stale values, errors or banners.
    useEffect(() => {
        setForm({
            username: mode === 'login' ? (registeredAs ?? rememberedUsername()) : '',
            password: '', confirmPassword: '', email: '',
        });
        setForgotEmail('');
        setErrors({});
        setFormMessage(null);
        if (mode !== 'register') setRegisteredAs(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- registeredAs is read once, on the way to login
    }, [mode]);

    /* ---------------------------------------------------------------
       Validation — every failure attaches to the field that caused it,
       so the message appears next to the input, not in one lump on top.
       --------------------------------------------------------------- */
    const validate = (): Errors => {
        const next: Errors = {};
        const { username, password, confirmPassword, email } = form;

        if (!username) next.username = t('auth.error.usernameEmpty');
        else if (username.length < 4 || username.length > 20)
            next.username = t('auth.error.usernameSize');
        else if (!USERNAME_RE.test(username)) next.username = t('auth.error.usernameChars');

        if (!password) next.password = t('password.empty');
        else if (password.length < 5 || password.length > 50)
            next.password = t('password.size');
        else if (!PASSWORD_RE.test(password)) next.password = t('password.chars');

        if (isRegister) {
            if (!email) next.email = t('auth.error.emailEmpty');
            else if (!EMAIL_RE.test(email)) next.email = t('auth.error.emailInvalid');

            if (password && password !== confirmPassword) next.confirmPassword = t('password.mismatch');
        }

        return next;
    };

    /**
     * The fields in tab order for the current mode.
     *
     * The phone keyboard's action key submits the form by default, so typing a
     * username and pressing it fired the whole login or registration with the
     * rest of the form empty. Enter now walks this list instead, and only the
     * last field submits.
     */
    const fieldOrder = isRegister
        ? [usernameRef, emailRef, passwordRef, confirmRef]
        : [usernameRef, passwordRef];

    const onFieldKeyDown = (index: number) => (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key !== 'Enter') return;
        const next = fieldOrder[index + 1];
        if (!next) return;              // last field: let it submit
        e.preventDefault();
        next.current?.focus();
    };

    /** 'next' walks the form; only the final field offers 'go'. */
    const enterHint = (index: number): 'next' | 'go' =>
        index + 1 < fieldOrder.length ? 'next' : 'go';

    /** Puts the cursor in the first field that failed — no hunting. */
    const focusFirstError = (errs: Errors) => {
        if (errs.username) usernameRef.current?.focus();
        else if (errs.email) emailRef.current?.focus();
        else if (errs.password) passwordRef.current?.focus();
        else if (errs.confirmPassword) confirmRef.current?.focus();
    };

    const mapServerError = (errorData: unknown): string => {
        if (!errorData) return '';

        let parsed: any = errorData;
        if (typeof errorData === 'string') {
            try {
                parsed = JSON.parse(errorData);
            } catch {
                parsed = { message: errorData };
            }
        }

        const msg: string = parsed.message || (typeof errorData === 'string' ? errorData : '');
        const status = parsed.status;
        const details: string = parsed.details || parsed.data?.details || '';

        if (
            status === 409 ||
            msg?.toLowerCase().includes('conflict') ||
            msg?.toLowerCase().includes('already in use')
        ) {
            const d = details?.toLowerCase() || '';
            if (d.includes('email') || (d.includes("'") && details?.includes('@'))) return t('auth.error.emailTaken');
            if (d.includes('username') || (d.includes("'") && !details?.includes('@')))
                return t('auth.error.usernameTaken');
            return t('auth.error.usernameTaken');
        }

        // Asked too often, or too many wrong passwords for this account.
        if (status === 429) return t('auth.error.tooMany');

        if (msg === 'Username or password is incorrect.') return t('auth.error.badLogin');

        if (msg === 'Validation Error') {
            if (details.includes('username')) {
                if (details.includes('between 5 and 20'))
                    return t('auth.error.usernameSizeServer');
                if (details.includes('only letters and digits')) return t('auth.error.usernameChars');
            }
            if (
                details.includes('password') &&
                (details.includes('between 5 and 50') || details.includes('between 5 and 20'))
            )
                return t('password.size');
            return t('auth.error.invalid');
        }
        return t('auth.error.badLogin');
    };

    const onChange = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setForm((f) => ({ ...f, [key]: value }));
        // Clear this field's error as soon as the user starts fixing it.
        setErrors((prev) => (prev[key as FieldKey] ? { ...prev, [key]: undefined } : prev));
        setFormMessage(null);
        // Typing again is a new registration, so the button makes one again.
        setRegisteredAs(null);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const found = validate();
        setErrors(found);
        if (Object.keys(found).length > 0) {
            focusFirstError(found);
            return;
        }

        setFormMessage(null);
        try {
            await performAction(isLogin ? 'login' : 'register', {
                username: form.username,
                password: form.password,
                // A new account starts in the language the page is in now.
                ...(isLogin ? {} : { email: form.email, language }),
            });
            setFormMessage({
                tone: 'success',
                text: isLogin ? t('auth.signedIn') : t('auth.registered'),
            });
            if (!isLogin) setRegisteredAs(form.username);
        } catch (err: any) {
            // The server's trouble, not the player's: down, or closed for an update.
            const trouble = troubleOf(err);
            if (trouble) {
                // Said calmly, as news rather than an error: to the player the
                // site is being looked after, nothing is wrong.
                setFormMessage({ tone: 'info', text: trouble });
                return;
            }
            const raw = err?.response?.data
                ? JSON.stringify({
                      message: err.response.data.message,
                      status: err.response.status,
                      details: err.response.data.details,
                  })
                : serverError;
            setFormMessage({ tone: 'error', text: mapServerError(raw) || t('common.retry') });
        }
    };

    const handleForgotSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!forgotEmail) {
            setErrors({ forgotEmail: t('auth.error.emailEmpty') });
            forgotRef.current?.focus();
            return;
        }
        if (!EMAIL_RE.test(forgotEmail)) {
            setErrors({ forgotEmail: t('auth.error.emailInvalid') });
            forgotRef.current?.focus();
            return;
        }

        setErrors({});
        setFormMessage(null);
        setIsForgotLoading(true);

        try {
            await authService.forgotPassword(forgotEmail);
            // The server answers the same way whether or not the address has a
            // profile — otherwise this screen would tell anyone who asked which
            // addresses are registered. So neither does this message.
            setFormMessage({
                tone: 'success',
                text: t('auth.forgotSent'),
            });
            setForgotEmail('');
        } catch (err: any) {
            const limit = emailLimitOf(err);
            if (limit) {
                setMailLimit(limit);
                return;
            }
            const trouble = troubleOf(err);
            if (trouble) {
                setFormMessage({ tone: 'info', text: trouble });
                return;
            }
            const message: string = err.response?.data?.message ?? '';
            setFormMessage({ tone: 'error', text: message || t('auth.forgotFailed') });
        } finally {
            setIsForgotLoading(false);
        }
    };

    // Straight to the games, against the computer: no name, no password.
    const playAsGuest = async () => {
        setIsGuestLoading(true);
        setGuestError(null);
        try {
            const response = await authService.guest(language);
            if (!response.token || !response.username) throw new Error('No guest session');
            login({ username: response.username }, response.token, response.refreshToken);
            navigate('/', { replace: true });
        } catch {
            setGuestError(t('guest.failed'));
            setIsGuestLoading(false);
        }
    };

    const title = t(`auth.cardTitle.${mode}`);
    const sub = t(`auth.cardSub.${mode}`);

    return (
        <main className="screen screen--flow lobby lobby-auth">
            <FeltDrift />

            <div className={`welcome welcome--${mode}`}>
                <header className="welcome__bar">
                    <Brand tone="felt" size="lg" home="start" onHome={() => setMode('login')} />
                    <LanguageSwitch className="welcome__lang" />
                </header>

                {/* One column beside the card on a wide screen; on a phone it
                    comes apart, so the card can sit between the words and the
                    games. */}
                <div className="welcome__room">
                <section className="welcome__pitch" aria-labelledby="welcome-title">
                    <h1 id="welcome-title" className="welcome__title">
                        {t('auth.pitchTitle')}
                    </h1>
                    <p className="welcome__lead">
                        {t('auth.pitchLead')}
                    </p>
                </section>

                {/* The games themselves, lying on the cloth: what is played
                    here, shown before anyone is asked for a name. */}
                <ul className="welcome__games" aria-label={t('auth.gamesLabel')}>
                    {GAMES.map(({ key, title, tagline, Art }) => (
                        <li key={key} className="welcome-game">
                            <span className="welcome-game__art"><Art /></span>
                            <span className="welcome-game__name">{title}</span>
                            <span className="welcome-game__rule">{tagline}</span>
                        </li>
                    ))}
                </ul>
                </div>

            <div className="deal welcome__deal">
                {/* Keyed by mode: a new mode is a new card, and it turns up. */}
                <section key={mode} className="play-card" aria-labelledby="auth-title">
                    <CardIndex {...CARD[mode]} corner="tl" />
                    <CardIndex {...CARD[mode]} corner="br" />

                    <header className="play-card__head">
                        <h2 id="auth-title" className="play-card__title">{title}</h2>
                        <p className="play-card__sub">{sub}</p>
                    </header>

                    {!isForgot ? (
                        <form onSubmit={handleSubmit} noValidate className="play-card__form">
                            <Field
                                ref={usernameRef}
                                label={t('auth.username')}
                                name="username"
                                value={form.username}
                                onChange={onChange('username')}
                                error={errors.username}
                                autoComplete={isLogin ? 'username' : 'off'}
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck={false}
                                placeholder={t('auth.username')}
                                enterKeyHint={enterHint(0)}
                                onKeyDown={onFieldKeyDown(0)}
                                hint={isRegister ? t('auth.usernameHint') : undefined}
                                required
                            />

                            {isRegister && (
                                <Field
                                    ref={emailRef}
                                    label={t('auth.email')}
                                    name="email"
                                    type="email"
                                    inputMode="email"
                                    value={form.email}
                                    onChange={onChange('email')}
                                    error={errors.email}
                                    autoComplete="email"
                                    autoCapitalize="none"
                                    placeholder="example@mail.com"
                                    hint={t('auth.emailHint')}
                                    enterKeyHint={enterHint(1)}
                                    onKeyDown={onFieldKeyDown(1)}
                                    required
                                />
                            )}

                            <Field
                                ref={passwordRef}
                                label={t('auth.password')}
                                name="password"
                                type="password"
                                value={form.password}
                                onChange={onChange('password')}
                                error={errors.password}
                                autoComplete={isLogin ? 'current-password' : 'new-password'}
                                placeholder="••••••••"
                                enterKeyHint={enterHint(isRegister ? 2 : 1)}
                                onKeyDown={onFieldKeyDown(isRegister ? 2 : 1)}
                                required
                            />

                            {isRegister && (
                                <Field
                                    ref={confirmRef}
                                    label={t('auth.repeatPassword')}
                                    name="confirmPassword"
                                    type="password"
                                    value={form.confirmPassword}
                                    onChange={onChange('confirmPassword')}
                                    error={errors.confirmPassword}
                                    autoComplete="new-password"
                                    placeholder="••••••••"
                                    enterKeyHint="go"
                                    required
                                />
                            )}

                            {formMessage && <Note tone={formMessage.tone}>{formMessage.text}</Note>}

                            {isRegister && registeredAs ? (
                                <Button
                                    type="button"
                                    variant="primary"
                                    size="lg"
                                    block
                                    onClick={() => setMode('login')}
                                >
                                    {t('auth.goToSignIn')}
                                </Button>
                            ) : (
                                <Button type="submit" variant="primary" size="lg" block loading={isLoading}>
                                    {isLogin ? t('auth.signIn') : t('auth.createAccount')}
                                </Button>
                            )}
                        </form>
                    ) : (
                        <form onSubmit={handleForgotSubmit} noValidate className="play-card__form">
                            <Field
                                ref={forgotRef}
                                label={t('auth.email')}
                                name="forgotEmail"
                                type="email"
                                inputMode="email"
                                value={forgotEmail}
                                onChange={(e) => {
                                    setForgotEmail(e.target.value);
                                    setErrors({});
                                    setFormMessage(null);
                                }}
                                error={errors.forgotEmail}
                                autoComplete="email"
                                autoCapitalize="none"
                                placeholder="example@mail.com"
                                enterKeyHint="go"
                                required
                            />

                            {formMessage && <Note tone={formMessage.tone}>{formMessage.text}</Note>}

                            <Button type="submit" variant="primary" size="lg" block loading={isForgotLoading}>
                                {t('auth.sendLink')}
                            </Button>
                        </form>
                    )}

                    <footer className="play-card__foot">
                        {isLogin && (
                            <button type="button" className="btn btn--link" onClick={() => setMode('forgot')}>
                                {t('auth.forgotLink')}
                            </button>
                        )}

                        {isForgot ? (
                            <button type="button" className="btn btn--link" onClick={() => setMode('login')}>
                                <Icon name="arrowLeft" size={16} />
                                {t('auth.backToLogin')}
                            </button>
                        ) : registeredAs ? null : isLogin ? (
                            // Someone with no profile reads down to here: both
                            // ways in side by side, a profile or a game straight
                            // away. Signing in above is left as it was.
                            <div className="play-card__new">
                                <p className="play-card__or"><span>{t('auth.or')}</span></p>
                                <p className="play-card__new-title">{t('auth.noAccount')}</p>
                                <div className="play-card__doors">
                                    <Button type="button" variant="ghost" onClick={() => setMode('register')}>
                                        {t('auth.createAccount')}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="gold"
                                        loading={isGuestLoading}
                                        onClick={() => void playAsGuest()}
                                    >
                                        {t('guest.play')}
                                    </Button>
                                </div>
                                {guestError && <Note tone="error">{guestError}</Note>}
                            </div>
                        ) : (
                            <p className="play-card__switch">
                                {t('auth.haveAccount')}
                                <button type="button" className="btn btn--link" onClick={() => setMode('login')}>
                                    {t('auth.signIn')}
                                </button>
                            </p>
                        )}
                    </footer>
                </section>

            </div>

                <footer className="welcome__foot lobby-auth__legal">
                    <Link to="/rules">{t('auth.legalRules')}</Link>
                    <Link to="/privacy">{t('auth.legalPrivacy')}</Link>
                    <Link to="/delete-account">{t('auth.legalDelete')}</Link>
                </footer>
            </div>

            {mailLimit && <EmailLimitDialog limit={mailLimit} onClose={() => setMailLimit(null)} />}
        </main>
    );
};

export default AuthPage;
