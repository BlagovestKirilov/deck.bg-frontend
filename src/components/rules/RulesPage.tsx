import React, { useEffect } from 'react';
import { Link, Navigate, NavLink, useLocation, useParams } from 'react-router-dom';
import Icon from '../ui/Icon';
import Brand from '../ui/Brand';
import { BELOT_RULES } from './belotRules';
import { SANTASE_RULES } from './santaseRules';
import { TABLA_RULES } from './tablaRules';
import { GameRules, RulesKey } from './rulesTypes';

const RULES: Record<RulesKey, GameRules> = {
    belot: BELOT_RULES,
    santase: SANTASE_RULES,
    tabla: TABLA_RULES,
};

/** The order of the tabs: the order the hub offers the games in. */
const ORDER: RulesKey[] = ['belot', 'santase', 'tabla'];

const isRulesKey = (value: string | undefined): value is RulesKey =>
    value === 'belot' || value === 'santase' || value === 'tabla';

/**
 * The rules of one game, open to anyone — signed in or not — so a search for
 * „правила белот“ can land here.
 *
 * A rule booklet on the felt: the three games are index tabs along the top of
 * one sheet, the tab of the open game printed on the same stock as the page
 * under it. The card order is shown with real card faces, the табла start
 * with the board itself. What DECK.bg adds to each game — the clock, missed
 * turns, what counts for rank — is set apart at the end, so it is never
 * mistaken for the game's own rules.
 */
const RulesPage: React.FC = () => {
    const { game } = useParams();
    const rules = isRulesKey(game) ? RULES[game] : null;
    const { hash } = useLocation();

    // A link to a section (/rules/belot#anonsi) lands on it; a new game's tab
    // starts at the top of its sheet rather than where the last one was left.
    useEffect(() => {
        const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
        if (target) target.scrollIntoView();
        else window.scrollTo(0, 0);
    }, [game, hash]);

    useEffect(() => {
        if (!rules) return undefined;
        const before = document.title;
        document.title = rules.docTitle;
        return () => {
            document.title = before;
        };
    }, [rules]);

    if (!rules) return <Navigate to="/rules/belot" replace />;

    return (
        <main className="screen screen--flow lobby rules-page">
            <div className="rules">
                <header className="rules__bar">
                    <Link to="/" className="btn btn--ghost btn--sm rules__back">
                        <Icon name="arrowLeft" size={18} />
                        <span className="sr-only">Към </span>
                        <Brand tone="felt" />
                    </Link>
                </header>

                <div className="rules__layout">
                    <div className="rules__main">
                <nav className="rules__tabs" aria-label="Правила на игрите">
                    {ORDER.map((key) => (
                        <NavLink key={key} to={`/rules/${key}`} className="rules__tab">
                            {RULES[key].name}
                        </NavLink>
                    ))}
                </nav>

                    <article className="rules__sheet" aria-labelledby="rules-title">
                        <header className="rules__head">
                            <h1 id="rules-title" className="rules__title">
                                <span className="sr-only">Правила на </span>
                                {rules.name}
                            </h1>
                            <p className="rules__intro">{rules.intro}</p>
                            <dl className="rules__facts">
                                {rules.facts.map(([term, value]) => (
                                    <div key={term} className="rules__fact">
                                        <dt>{term}</dt>
                                        <dd>{value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </header>

                        {rules.sections.map((section) => (
                            <section
                                key={section.id}
                                id={section.id}
                                className="rules__section"
                                aria-labelledby={`${section.id}-title`}
                            >
                                <h2 id={`${section.id}-title`} className="rules__heading">{section.title}</h2>
                                <div className="rules__body">{section.body}</div>
                            </section>
                        ))}

                        <section id="deck" className="rules__house" aria-labelledby="deck-title">
                            <h2 id="deck-title" className="rules__heading">Как се играе в DECK.bg</h2>
                            <div className="rules__body">{rules.house}</div>
                        </section>
                    </article>
                    </div>

                    <aside className="rules__toc" aria-label="Съдържание">
                        <ol>
                            {rules.sections.map((section) => (
                                <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>
                            ))}
                            <li><a href="#deck">Как се играе в DECK.bg</a></li>
                        </ol>
                    </aside>
                </div>

                <footer className="rules__foot">
                    <Link to={`/play/${rules.key}`} className="btn btn--primary rules__play">Играй {rules.name.toLowerCase()}</Link>
                </footer>
            </div>
        </main>
    );
};

export default RulesPage;
