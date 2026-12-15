import { renderToString } from 'react-dom/server';
import { Route, Routes, StaticRouter } from 'react-router-dom';
import RulesPage from './components/rules/RulesPage';
import { BELOT_RULES } from './components/rules/belotRules';
import { SANTASE_RULES } from './components/rules/santaseRules';
import { TABLA_RULES } from './components/rules/tablaRules';
import { GameRules } from './components/rules/rulesTypes';

/**
 * The rules pages, rendered at build time (scripts/prerender.mjs) so a search
 * engine - or a link preview - reads them without running the app, which
 * shows nothing until the server has said the site is open.
 *
 * Bulgarian only: a crawler has no language chosen, and the site's default is
 * Bulgarian. The page in the browser is drawn again by the app as usual.
 */
const RULES: GameRules[] = [BELOT_RULES, SANTASE_RULES, TABLA_RULES];

export interface PrerenderedPage {
    /** Where it is served: /rules/belot. */
    path: string;
    title: string;
    description: string;
    html: string;
}

export function renderRulesPages(): PrerenderedPage[] {
    return RULES.map((rules) => {
        const path = `/rules/${rules.key}`;
        return {
            path,
            title: rules.docTitle,
            description: rules.intro,
            html: renderToString(
                <StaticRouter location={path}>
                    <Routes>
                        <Route path="/rules/:game" element={<RulesPage />} />
                    </Routes>
                </StaticRouter>,
            ),
        };
    });
}
