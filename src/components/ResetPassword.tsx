import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { authService } from '../api/authService';
import { troubleOf } from '../api/serverTrouble';
import { useKeyboardInset } from '../hooks/useKeyboardInset';
import Button from './ui/Button';
import Field from './ui/Field';
import Note from './ui/Note';
import Icon from './ui/Icon';
import CardIndex from './lobby/CardIndex';
import Brand from './ui/Brand';
import { t } from '../i18n';

type Errors = Partial<Record<'newPassword' | 'confirmPassword', string>>;

const PASSWORD_RE = /^[A-Za-z0-9!@#$%^&*()_+=\-.,?]+$/;

/**
 * Q♦ — the card «Забравена парола» is printed on. The link in the email picks
 * that same card back up, now to set the new password.
 */
const CARD = { rank: 'Q', suit: '♦', red: true } as const;

const ResetPassword: React.FC = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const token = searchParams.get('token');

    const [form, setForm] = useState({ newPassword: '', confirmPassword: '' });
    const [errors, setErrors] = useState<Errors>({});
    const [banner, setBanner] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isValidatingLink, setIsValidatingLink] = useState(true);

    const newPwRef = useRef<HTMLInputElement>(null);
    const confirmPwRef = useRef<HTMLInputElement>(null);

    useKeyboardInset();

    // Enter moves to the confirmation field rather than submitting a half-typed
    // form — the phone keyboard's action key does that by default.
    const onNewPasswordKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        confirmPwRef.current?.focus();
    };

    useEffect(() => {
        if (!token) {
            navigate('/invalid');
            return;
        }

        const validateLink = async () => {
            setIsValidatingLink(true);
            try {
                await authService.validateLink(token);
                setIsValidatingLink(false);
            } catch (err) {
                // Down, or closed for an update: the link may be fine, so it
                // is not called invalid. The form stays, and says why.
                const trouble = troubleOf(err);
                if (trouble) {
                    setBanner({ tone: 'info', text: trouble });
                    setIsValidatingLink(false);
                    return;
                }
                navigate('/invalid');
            }
        };

        validateLink();
    }, [token, navigate]);

    const validate = (): Errors => {
        const next: Errors = {};
        const { newPassword, confirmPassword } = form;

        if (!newPassword) next.newPassword = t('profile.newEmpty');
        else if (newPassword.length < 5 || newPassword.length > 50)
            next.newPassword = t('password.size');
        else if (!PASSWORD_RE.test(newPassword)) next.newPassword = t('password.chars');

        if (newPassword && newPassword !== confirmPassword) next.confirmPassword = t('password.mismatch');

        return next;
    };

    const onChange = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setForm((f) => ({ ...f, [key]: value }));
        setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
        setBanner(null);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        const found = validate();
        setErrors(found);
        if (Object.keys(found).length > 0) {
            (found.newPassword ? newPwRef : confirmPwRef).current?.focus();
            return;
        }

        if (!token) {
            setBanner({ tone: 'error', text: t('reset.badToken') });
            return;
        }

        setIsSubmitting(true);
        setBanner(null);

        try {
            await authService.resetPassword(token, form.newPassword);
            setBanner({ tone: 'success', text: t('reset.done') });
            setForm({ newPassword: '', confirmPassword: '' });
            setTimeout(() => navigate('/'), 2000);
        } catch (err: any) {
            const message: string = err.response?.data?.message || '';
            const trouble = troubleOf(err);
            if (trouble) {
                setBanner({ tone: 'info', text: trouble });
            } else if (message === 'New password must be different.') {
                setErrors({ newPassword: t('profile.sameAsCurrent') });
                newPwRef.current?.focus();
            } else {
                navigate('/invalid');
            }
            console.error('Error resetting password:', err);
        } finally {
            setIsSubmitting(false);
        }
    };

    // While the link is being checked the card is already on the table, with
    // its title, so nothing jumps when the form arrives underneath it.
    if (!token || isValidatingLink) {
        return (
            <main className="screen screen--flow lobby lobby-auth">
                <header className="lobby-auth__bar"><Brand tone="felt" size="lg" home="start" /></header>
                <div className="deal deal--center">
                    <section className="play-card" aria-labelledby="reset-title" aria-busy="true">
                        <CardIndex {...CARD} corner="tl" />
                        <CardIndex {...CARD} corner="br" />
                        <header className="play-card__head">
                            <h1 id="reset-title" className="play-card__title">{t('reset.title')}</h1>
                            <p className="play-card__sub" role="status">{t('reset.checking')}</p>
                        </header>
                    </section>
                </div>
            </main>
        );
    }

    return (
        <main className="screen screen--flow lobby lobby-auth">
                <header className="lobby-auth__bar"><Brand tone="felt" size="lg" home="start" /></header>
            <div className="deal deal--center">
                <section className="play-card" aria-labelledby="reset-title">
                    <CardIndex {...CARD} corner="tl" />
                    <CardIndex {...CARD} corner="br" />

                    <header className="play-card__head">
                        <h1 id="reset-title" className="play-card__title">{t('reset.title')}</h1>
                        <p className="play-card__sub">{t('reset.sub')}</p>
                    </header>

                    <form onSubmit={handleSubmit} noValidate className="play-card__form">
                        <Field
                            ref={newPwRef}
                            label={t('reset.title')}
                            name="newPassword"
                            type="password"
                            autoComplete="new-password"
                            value={form.newPassword}
                            onChange={onChange('newPassword')}
                            error={errors.newPassword}
                            hint={t('profile.newPasswordHint')}
                            placeholder="••••••••"
                            enterKeyHint="next"
                            onKeyDown={onNewPasswordKeyDown}
                            required
                        />

                        <Field
                            ref={confirmPwRef}
                            label={t('reset.confirm')}
                            name="confirmPassword"
                            type="password"
                            autoComplete="new-password"
                            value={form.confirmPassword}
                            onChange={onChange('confirmPassword')}
                            error={errors.confirmPassword}
                            placeholder="••••••••"
                            enterKeyHint="go"
                            required
                        />

                        {banner && <Note tone={banner.tone}>{banner.text}</Note>}

                        <Button type="submit" variant="primary" size="lg" block loading={isSubmitting}>
                            {t('reset.submit')}
                        </Button>
                    </form>

                    <footer className="play-card__foot">
                        <button type="button" className="btn btn--link" onClick={() => navigate('/')}>
                            <Icon name="arrowLeft" size={16} />
                            {t('reset.back')}
                        </button>
                    </footer>
                </section>
            </div>
        </main>
    );
};

export default ResetPassword;
