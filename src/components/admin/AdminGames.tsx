import React, { useState } from 'react';
import { adminService } from '../../api/adminService';
import { servicesService } from '../../api/servicesService';
import { AdminGameSwitch, Scope, ServiceState } from '../../types/admin.types';
import { GAMES } from '../lobby/gameCatalogue';
import Choice from '../ui/Choice';
import Icon from '../ui/Icon';
import Note from '../ui/Note';
import Switch from '../ui/Switch';
import ConfirmChange, { PendingChange } from './ConfirmChange';
import { t } from '../../i18n';

const SCOPES: { value: Scope; label: string }[] = [
    { value: 'PUBLIC', get label() { return t('admin.scopeAll'); } },
    { value: 'BETA', get label() { return t('admin.scopeTest'); } },
];

function stateLine(game: AdminGameSwitch): string {
    if (game.state === 'OFF') return t('admin.stateOff');
    return game.requiredScope === 'PUBLIC' ? t('admin.statePublic') : t('admin.stateBeta');
}

function titleOf(game: AdminGameSwitch): string {
    return GAMES.find((card) => card.key === game.code)?.title ?? game.code;
}

/** The question for switching a game on or off, naming the game. */
function switchChange(game: AdminGameSwitch, on: boolean, run: () => void): PendingChange {
    const title = titleOf(game);
    if (!on) {
        return {
            title: t('admin.offAsk', { title }),
            text: t('admin.offText', { title }),
            confirmLabel: t('admin.off'),
            danger: true,
            run,
        };
    }
    return {
        title: t('admin.onAsk', { title }),
        text: game.requiredScope === 'PUBLIC'
            ? t('admin.onPublic', { title })
            : t('admin.onBeta', { title }),
        confirmLabel: t('admin.on'),
        run,
    };
}

/** The question for changing who sees a game, naming the game. */
function scopeChange(game: AdminGameSwitch, scope: Scope, run: () => void): PendingChange {
    const title = titleOf(game);
    const open = game.state === 'ON';
    if (scope === 'PUBLIC') {
        return {
            title: t('admin.showAsk', { title }),
            text: open
                ? t('admin.showOpen', { title })
                : t('admin.showClosed', { title }),
            confirmLabel: t('admin.show'),
            run,
        };
    }
    return {
        title: t('admin.limitAsk', { title }),
        text: open
            ? t('admin.limitOpen', { title })
            : t('admin.limitClosed', { title }),
        confirmLabel: t('admin.limit'),
        danger: open,
        run,
    };
}

interface AdminGamesProps {
    games: AdminGameSwitch[];
    onChanged: (game: AdminGameSwitch) => void;
}

/**
 * The games, each as the hub draws it, with its switch and who sees it.
 *
 * A game that is switched off keeps its own picture, gone grey under a closed
 * sign: still plainly that game, plainly not open.
 * Nothing changes on a press alone — every switch asks first, naming the game
 * and what the players will see.
 */
const AdminGames: React.FC<AdminGamesProps> = ({ games, onChanged }) => {
    const [busy, setBusy] = useState<string | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const [pending, setPending] = useState<PendingChange | null>(null);

    const save = (game: AdminGameSwitch, state: ServiceState, requiredScope: Scope) => {
        setBusy(game.code);
        setFailed(null);
        adminService.setGame(game.code, state, requiredScope)
            .then((saved) => {
                onChanged(saved);
                // This browser's own idea of what is on offer, so the hub
                // shows the change without waiting for the next visit.
                servicesService.forget();
            })
            .catch(() => setFailed(t('admin.saveFailed', { title: titleOf(game) })))
            .finally(() => setBusy(null));
    };

    const cards = GAMES
        .map((card) => ({ card, game: games.find((game) => game.code === card.key) }))
        .filter((entry): entry is { card: typeof entry.card; game: AdminGameSwitch } => Boolean(entry.game));

    return (
        <>
            {failed && <Note tone="error" className="admin__note">{failed}</Note>}

            <ul className="admin-games">
                {cards.map(({ card, game }) => {
                    const on = game.state === 'ON';
                    const { Art } = card;
                    return (
                        <li key={game.code} className={`admin-game${on ? '' : ' admin-game--off'}`}>
                            <div className="admin-game__art" aria-hidden="true">
                                <Art />
                                {!on && (
                                    <span className="admin-game__closed">
                                        <Icon name="lock" /> {t('admin.closed')}
                                    </span>
                                )}
                            </div>

                            <div className="admin-game__body">
                                <h3 className="admin-game__name">{card.title}</h3>
                                <p className="admin-game__state">{stateLine(game)}</p>
                                <Switch
                                    label={t('admin.isOn', { title: card.title })}
                                    checked={on}
                                    onText={t('admin.onText')}
                                    offText={t('admin.offText2')}
                                    disabled={busy === game.code}
                                    onChange={(next) => setPending(switchChange(game, next,
                                        () => save(game, next ? 'ON' : 'OFF', game.requiredScope)))}
                                />
                            </div>

                            {/* A row of its own under the picture, so on a phone the
                                options have the card's whole width. */}
                            <div className="admin-game__scope">
                                <Choice
                                    legend={t('admin.whoSees')}
                                    options={SCOPES}
                                    value={game.requiredScope}
                                    disabled={busy === game.code}
                                    onChange={(scope) => setPending(scopeChange(game, scope,
                                        () => save(game, game.state, scope)))}
                                />
                            </div>
                        </li>
                    );
                })}
            </ul>

            {pending && <ConfirmChange change={pending} onClose={() => setPending(null)} />}
        </>
    );
};

export default AdminGames;
