import React, { useEffect, useState } from 'react';
import { adminService } from '../../api/adminService';
import { isSessionExpired } from '../../api/apiClient';
import { AccountRole, AdminPlayerPage, AdminPlayerRow, PlayerQuery, PlayerSort, Scope } from '../../types/admin.types';
import Button from '../ui/Button';
import Field from '../ui/Field';
import Note from '../ui/Note';
import Select from '../ui/Select';
import AdminPlayerSheet from './AdminPlayerSheet';
import { t, tc } from '../../i18n';

/** Long enough to let a name be typed, short enough to feel like it answers. */
const SEARCH_DELAY_MS = 280;

const ROLES: { value: AccountRole | ''; label: string }[] = [
    { value: '', get label() { return t('admin.allRoles'); } },
    { value: 'USER', get label() { return t('admin.roleUser'); } },
    { value: 'ADMIN', get label() { return t('admin.admin'); } },
];

const ACCESS: { value: Scope | ''; label: string }[] = [
    { value: '', get label() { return t('admin.anyAccess'); } },
    { value: 'PUBLIC', get label() { return t('admin.accessPublic'); } },
    { value: 'BETA', get label() { return t('admin.accessBeta'); } },
];

const ORDERS: { value: PlayerSort; label: string }[] = [
    { value: 'createdAt,desc', get label() { return t('admin.newest'); } },
    { value: 'createdAt,asc', get label() { return t('admin.oldest'); } },
    { value: 'lastLoginAt,desc', get label() { return t('admin.active'); } },
    { value: 'username,asc', get label() { return t('admin.nameAz'); } },
    { value: 'username,desc', get label() { return t('admin.nameZa'); } },
];

const FIRST: PlayerQuery = { username: '', role: '', scope: '', sort: 'createdAt,desc', page: 0 };

function players(count: number): string {
    return tc('admin.usersCount', count);
}

/**
 * Every player, a page at a time — newest first until another order is
 * chosen — narrowed by part of the username, by role and by access. Opening
 * a player shows everything each game knows about them, in a sheet.
 */
const AdminPlayers: React.FC = () => {
    const [name, setName] = useState('');
    const [query, setQuery] = useState<PlayerQuery>(FIRST);
    const [found, setFound] = useState<AdminPlayerPage | null>(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [open, setOpen] = useState<string | null>(null);

    // The name is typed a letter at a time, so it reaches the query after a
    // pause; the drop-downs and the pages reach it at once. Any change but a
    // page goes back to the first page.
    useEffect(() => {
        const timer = setTimeout(() => {
            setQuery((current) => (current.username === name ? current : { ...current, username: name, page: 0 }));
        }, SEARCH_DELAY_MS);
        return () => clearTimeout(timer);
    }, [name]);

    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        adminService.findPlayers(query, controller.signal)
            .then((page) => {
                setFound(page);
                setFailed(false);
                setLoading(false);
            })
            .catch((error) => {
                if (controller.signal.aborted) return;
                setLoading(false);
                if (!isSessionExpired(error)) setFailed(true);
            });
        return () => controller.abort();
    }, [query]);

    const narrow = (change: Partial<PlayerQuery>) => setQuery((current) => ({ ...current, ...change, page: 0 }));
    const filtered = Boolean(query.username || query.role || query.scope);

    const clear = () => {
        setName('');
        setQuery((current) => ({ ...FIRST, sort: current.sort }));
    };

    const replace = (row: AdminPlayerRow) => setFound((page) => page && {
        ...page,
        players: page.players.map((player) => (player.username === row.username ? row : player)),
    });

    return (
        <>
            <div className="admin-filters">
                <div className="admin-filters__name">
                    <Field
                        label={t('admin.username')}
                        type="search"
                        placeholder={t('admin.namePart')}
                        autoComplete="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                    />
                </div>
                <Select label={t('admin.role')} options={ROLES} value={query.role} onChange={(role) => narrow({ role })} />
                <Select label={t('admin.access')} options={ACCESS} value={query.scope} onChange={(scope) => narrow({ scope })} />
                <Select label={t('admin.sort')} options={ORDERS} value={query.sort} onChange={(sort) => narrow({ sort })} />
            </div>

            {failed && (
                <Note tone="error" className="admin__note">{t('admin.listFailed')}</Note>
            )}

            {!found && !failed ? (
                <ul className="admin-players" aria-busy="true">
                    {[0, 1, 2].map((row) => (
                        <li key={row} className="admin-player admin-player--ghost">
                            <span className="skeleton admin-player__ghost-name" />
                            <span className="skeleton admin-player__ghost-email" />
                        </li>
                    ))}
                </ul>
            ) : found && found.total === 0 ? (
                <div className="admin-empty">
                    {filtered ? (
                        <>
                            <p>{t('admin.noMatch')}</p>
                            <Button variant="secondary" size="sm" onClick={clear}>{t('admin.clear')}</Button>
                        </>
                    ) : (
                        <p>{t('admin.noUsers')}</p>
                    )}
                </div>
            ) : found && (
                <>
                    <p className="admin-count" aria-live="polite">
                        <span>{players(found.total)}</span>
                        {filtered && (
                            <Button variant="link" size="sm" onClick={clear}>{t('admin.clear')}</Button>
                        )}
                    </p>
                    <ul className={`admin-players${loading ? ' admin-players--loading' : ''}`} aria-busy={loading}>
                        {found.players.map((player) => (
                            <li key={player.username}>
                                <button type="button" className="admin-player" onClick={() => setOpen(player.username)}>
                                    <span className="admin-player__who">
                                        <span className="admin-player__name">{player.username}</span>
                                        <span className="admin-player__email">{player.email}</span>
                                    </span>
                                    <PlayerMarks player={player} />
                                </button>
                            </li>
                        ))}
                    </ul>

                    {found.totalPages > 1 && (
                        <nav className="admin-pager" aria-label={t('admin.pages')}>
                            <Button
                                variant="secondary"
                                size="sm"
                                icon="arrowLeft"
                                aria-label={t('admin.prev')}
                                disabled={found.page === 0 || loading}
                                onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}
                            >
                                {t('admin.prev')}
                            </Button>
                            {/* The numbers alone: the nav is named "Страници на списъка". */}
                            <span className="admin-pager__where">
                                {t('admin.pageOf', { page: found.page + 1, total: found.totalPages })}
                            </span>
                            <Button
                                variant="secondary"
                                size="sm"
                                iconAfter="arrowRight"
                                aria-label={t('admin.next')}
                                disabled={found.page + 1 >= found.totalPages || loading}
                                onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
                            >
                                {t('admin.next')}
                            </Button>
                        </nav>
                    )}
                </>
            )}

            {open && (
                <AdminPlayerSheet
                    username={open}
                    onClose={() => setOpen(null)}
                    onChanged={replace}
                />
            )}
        </>
    );
};

/**
 * What sets a player apart from the rest: an admin, early access, an email not
 * yet confirmed. Most players have none, and then nothing is drawn at all.
 * `email={false}` and `access={false}` leave those out, where the screen
 * already says them another way.
 */
export const PlayerMarks: React.FC<{ player: AdminPlayerRow; email?: boolean; access?: boolean }> = ({
    player,
    email = true,
    access = true,
}) => {
    const admin = player.role === 'ADMIN';
    const beta = access && player.scope === 'BETA';
    const unconfirmed = email && !player.emailConfirmed;
    if (!admin && !beta && !unconfirmed) return null;
    return (
        <span className="admin-marks">
            {admin && <span className="admin-mark admin-mark--admin">{t('admin.admin')}</span>}
            {beta && <span className="admin-mark admin-mark--beta">{t('admin.accessBeta')}</span>}
            {unconfirmed && <span className="admin-mark admin-mark--unconfirmed">{t('admin.unconfirmed')}</span>}
        </span>
    );
};

export default AdminPlayers;
