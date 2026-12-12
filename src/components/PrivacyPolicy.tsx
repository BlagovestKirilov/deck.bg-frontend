import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from './ui/Icon';
import { useLanguage } from '../i18n';

interface Clause {
    title: string;
    body: React.ReactNode;
}

/**
 * The policy's clauses, in order. Numbered because a policy is cited by clause
 * — "see point 7" — so the numbers carry meaning, not decoration.
 */
const CLAUSES_BG: Clause[] = [
    {
        title: 'Въведение',
        body: (
            <p>
                Добре дошли в DECK.bg. Тази политика обяснява как събираме, използваме и защитаваме вашата
                информация, когато играете Сантасе и Табла на deck.bg — в браузъра или в мобилното приложение.
            </p>
        ),
    },
    {
        title: 'Информация, която събираме',
        body: (
            <>
                <p>Събираме следната информация:</p>
                <ul>
                    <li>Потребителско име и имейл адрес при регистрация</li>
                    <li>IP адресът, от който влизате в акаунта си</li>
                    <li>Статистика от игрите — победи, загуби и ранг, отделно за Сантасе и за Табла</li>
                    <li>Информация за сесията, необходима за работата на игрите</li>
                </ul>
                <p>
                    Последното използвано потребителско име се пази само на вашето устройство, за да бъде попълнено
                    при следващия вход. Не се изпраща никъде и никой друг сайт няма достъп до него.
                </p>
            </>
        ),
    },
    {
        title: 'Как използваме информацията',
        body: (
            <>
                <p>Използваме събраната информация за:</p>
                <ul>
                    <li>Предоставяне и поддържане на игрите</li>
                    <li>Запазване на вашия прогрес и статистика</li>
                    <li>Игра срещу други играчи в реално време</li>
                    <li>Подобряване на потребителското изживяване</li>
                </ul>
            </>
        ),
    },
    {
        title: 'Съхранение на данни',
        body: (
            <p>
                Вашите данни се съхраняват сигурно на нашите сървъри. Прилагаме подходящи технически и
                организационни мерки за защитата им.
            </p>
        ),
    },
    {
        title: 'Споделяне на данни',
        body: (
            <p>
                Не продаваме, не търгуваме и не прехвърляме по друг начин вашата лична информация на трети
                страни. Данните ви се използват единствено за работата на DECK.bg.
            </p>
        ),
    },
    {
        title: 'Сигурност',
        body: (
            <p>
                Използваме криптирана връзка (HTTPS/TLS) за защита на данните, предавани между вашето устройство
                и нашите сървъри.
            </p>
        ),
    },
    {
        title: 'Вашите права',
        body: (
            <>
                <p>Имате право да:</p>
                <ul>
                    <li>Получите достъп до вашите лични данни</li>
                    <li>Поискате коригиране на неточни данни</li>
                    <li>
                        Поискате изтриване на акаунта и данните си — <Link to="/delete-account">как се прави
                        и какво се запазва</Link>
                    </li>
                </ul>
            </>
        ),
    },
    {
        title: 'Деца',
        body: (
            <p>
                DECK.bg не е предназначен за деца под 13 години. Не събираме съзнателно лична информация от деца
                под 13 години.
            </p>
        ),
    },
    {
        title: 'Промени в политиката',
        body: (
            <p>
                Можем да актуализираме тази политика. Всяка промяна се публикува на тази страница, заедно с датата
                на последната актуализация.
            </p>
        ),
    },
];

/** The same clauses in English, kept in step with the Bulgarian above by hand. */
const CLAUSES_EN: Clause[] = [
    {
        title: 'Introduction',
        body: (
            <p>
                Welcome to DECK.bg. This policy explains how we collect, use and protect your information
                when you play Santase and Backgammon on deck.bg — in the browser or in the mobile app.
            </p>
        ),
    },
    {
        title: 'Information we collect',
        body: (
            <>
                <p>We collect the following information:</p>
                <ul>
                    <li>Username and email address at registration</li>
                    <li>The IP address you sign in to your account from</li>
                    <li>Game statistics — wins, losses and rank, separately for Santase and Backgammon</li>
                    <li>Session information the games need to work</li>
                </ul>
                <p>
                    The last username used is kept only on your device, so it can be filled in at your next
                    sign-in. It is not sent anywhere and no other site can read it.
                </p>
            </>
        ),
    },
    {
        title: 'How we use the information',
        body: (
            <>
                <p>We use the information collected to:</p>
                <ul>
                    <li>Provide and maintain the games</li>
                    <li>Keep your progress and statistics</li>
                    <li>Let you play other players in real time</li>
                    <li>Improve the experience of using the site</li>
                </ul>
            </>
        ),
    },
    {
        title: 'Data storage',
        body: (
            <p>
                Your data is stored securely on our servers. We apply suitable technical and organisational
                measures to protect it.
            </p>
        ),
    },
    {
        title: 'Data sharing',
        body: (
            <p>
                We do not sell, trade or otherwise transfer your personal information to third parties. Your
                data is used only to run DECK.bg.
            </p>
        ),
    },
    {
        title: 'Security',
        body: (
            <p>
                We use an encrypted connection (HTTPS/TLS) to protect data sent between your device and our
                servers.
            </p>
        ),
    },
    {
        title: 'Your rights',
        body: (
            <>
                <p>You have the right to:</p>
                <ul>
                    <li>Access your personal data</li>
                    <li>Ask for inaccurate data to be corrected</li>
                    <li>
                        Ask for your account and data to be deleted — <Link to="/delete-account">how it is done
                        and what is kept</Link>
                    </li>
                </ul>
            </>
        ),
    },
    {
        title: 'Children',
        body: (
            <p>
                DECK.bg is not meant for children under 13. We do not knowingly collect personal information
                from children under 13.
            </p>
        ),
    },
    {
        title: 'Changes to this policy',
        body: (
            <p>
                We may update this policy. Every change is published on this page, together with the date of
                the last update.
            </p>
        ),
    },
];

/**
 * The privacy policy, printed on the lobby's card stock.
 *
 * A long read, so dark ink on a light sheet rather than light text on the
 * felt — the same stock the sign-in card is printed on, laid on the table.
 */
const PrivacyPolicy: React.FC = () => {
    const navigate = useNavigate();
    const { language, t } = useLanguage();
    const CLAUSES = language === 'en' ? CLAUSES_EN : CLAUSES_BG;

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
                        <h1 className="legal__title">{t('legal.privacyTitle')}</h1>
                        <p className="legal__date">{t('legal.privacyDate')}</p>
                    </header>

                    <ol className="legal__clauses">
                        {CLAUSES.map((clause, i) => (
                            <li key={clause.title} className="legal__clause">
                                <span className="legal__num" aria-hidden="true">{i + 1}</span>
                                <section aria-labelledby={`clause-${i + 1}`}>
                                    <h2 id={`clause-${i + 1}`} className="legal__heading">
                                        <span className="sr-only">{i + 1}. </span>
                                        {clause.title}
                                    </h2>
                                    <div className="legal__body">{clause.body}</div>
                                </section>
                            </li>
                        ))}
                    </ol>
                </article>
            </div>
        </main>
    );
};

export default PrivacyPolicy;
