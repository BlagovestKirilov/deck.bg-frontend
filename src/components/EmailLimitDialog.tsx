import React from 'react';
import Modal from './ui/Modal';
import Button from './ui/Button';
import Icon from './ui/Icon';
import { useLanguage } from '../i18n';
import type { EmailLimit } from '../api/emailLimit';

interface EmailLimitDialogProps {
    limit: EmailLimit;
    onClose: () => void;
}

/** The three emails an address may have in a day: all three are spent. */
const SENT = [0, 1, 2];

/**
 * Said when an address has had its three emails for the day, or one under a
 * minute ago - from the settings (confirmation, deletion) or the
 * forgotten-password form. Built
 * from the settings' own parts, as the password and deletion dialogs are: one
 * quiet line with a gold icon, then a framed group of rows - what was sent,
 * and when the next may go.
 */
const EmailLimitDialog: React.FC<EmailLimitDialogProps> = ({ limit, onClose }) => {
    const { t, language } = useLanguage();
    const { at: availableAt, soon } = limit;
    const time = availableAt.toLocaleTimeString(language === 'en' ? 'en-GB' : 'bg-BG', {
        hour: '2-digit',
        minute: '2-digit',
    });
    const sameDay = availableAt.toDateString() === new Date().toDateString();

    return (
        <Modal
            title={t(soon ? 'mailLimit.soonTitle' : 'mailLimit.title')}
            width="narrow"
            onClose={onClose}
            className="account-dialog mail-limit"
            actions={
                <Button variant="primary" onClick={onClose}>
                    {t('common.gotIt')}
                </Button>
            }
        >
            <div className="account-dialog__body">
                <p className="account-dialog__lead">
                    <Icon name="mail" size={18} />
                    <span>{t(soon ? 'mailLimit.soonLead' : 'mailLimit.lead')}</span>
                </p>

                <section className="settings__group">
                    {!soon && (
                    <div className="settings__row">
                        <span className="settings__text">
                            <span className="settings__label">{t('mailLimit.sent')}</span>
                            <span className="settings__hint">{t('mailLimit.sentHint')}</span>
                        </span>
                        <span className="settings__control mail-limit__sent" role="img" aria-label={t('mailLimit.spent')}>
                            {SENT.map((i) => <Icon key={i} name="mail" size={20} />)}
                        </span>
                    </div>
                    )}
                    <div className="settings__row">
                        <span className="settings__text">
                            <span className="settings__label">{t('mailLimit.next')}</span>
                        </span>
                        <span className="settings__control mail-limit__when">
                            <Icon name="clock" size={18} />
                            {t(soon ? 'mailLimit.at' : sameDay ? 'mailLimit.today' : 'mailLimit.tomorrow', { time })}
                        </span>
                    </div>
                </section>

                <p className="mail-limit__text">{t('mailLimit.spam')}</p>
            </div>
        </Modal>
    );
};

export default EmailLimitDialog;
