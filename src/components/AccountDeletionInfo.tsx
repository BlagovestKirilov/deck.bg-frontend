import React from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from './ui/Icon';
import { useLanguage } from '../i18n';

/**
 * Steps as the app actually works today. Deletion is confirmed by email, so a
 * request made by someone else on an unlocked phone still cannot go through.
 */
const STEPS = ['1', '2', '3', '4', '5'] as const;

/** Removed the moment step 5 is confirmed — the user and everything cascading from it. */
const DELETED = ['1', '2', '3'] as const;

/**
 * Kept after deletion, as the backend does it (UserMapper.toDeletedUser and
 * UserUtilService.deleteUser; changeset 016 cleared everything else from older
 * records). Keep this list in step with that code: a deletion page that
 * promises more than the code does is the one thing it must never be.
 */
const RETAINED = ['1', '2'] as const;

/**
 * How to delete an account, and what deleting does. Linked from the privacy
 * policy and given to the app stores as the account-deletion page.
 */
const AccountDeletionInfo: React.FC = () => {
    const navigate = useNavigate();
    const { t } = useLanguage();

    return (
        <main className="screen screen--flow lobby legal-page" style={{ alignItems: 'flex-start' }}>
            <div className="legal">
                <nav className="legal__bar">
                    <button type="button" className="btn btn--ghost btn--sm legal__back" onClick={() => navigate('/')}>
                        <Icon name="arrowLeft" size={18} />
                        DECK.bg
                    </button>
                </nav>

                <article className="legal__sheet">
                    <header className="legal__head">
                        <h1 className="legal__title">{t('deletion.title')}</h1>
                        <p className="legal__date">{t('deletion.lede')}</p>
                    </header>

                    <section className="legal__section" aria-labelledby="del-how">
                        <h2 id="del-how" className="legal__heading">{t('deletion.howTitle')}</h2>
                        <div className="legal__body">
                            <p>{t('deletion.confirmed')}</p>
                        </div>
                        {/* Numbered because the order matters. */}
                        <ol className="legal__steps">
                            {STEPS.map((step, i) => (
                                <li key={step} className="legal__step">
                                    <span className="legal__num" aria-hidden="true">{i + 1}</span>
                                    <span className="legal__body">{t(`deletion.steps.${step}`)}</span>
                                </li>
                            ))}
                        </ol>
                        <div className="legal__body">
                            <p>{t('deletion.cantSignIn')}</p>
                        </div>
                    </section>

                    <section className="legal__section" aria-labelledby="del-gone">
                        <h2 id="del-gone" className="legal__heading">{t('deletion.goneTitle')}</h2>
                        <div className="legal__body">
                            <p>{t('deletion.goneLede')}</p>
                            <ul>
                                {DELETED.map((item) => <li key={item}>{t(`deletion.deleted.${item}`)}</li>)}
                            </ul>
                            <p>{t('deletion.goneAfter')}</p>
                        </div>
                    </section>

                    <section className="legal__section" aria-labelledby="del-kept">
                        <h2 id="del-kept" className="legal__heading">{t('deletion.keptTitle')}</h2>
                        <div className="legal__body">
                            <p>{t('deletion.keptLede')}</p>
                            <ul>
                                {RETAINED.map((item) => <li key={item}>{t(`deletion.retained.${item}`)}</li>)}
                            </ul>
                            <p>{t('deletion.keptAfter')}</p>
                        </div>
                    </section>
                </article>
            </div>
        </main>
    );
};

export default AccountDeletionInfo;
