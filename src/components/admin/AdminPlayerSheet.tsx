import React, { useEffect, useId, useState } from 'react';
import { adminService } from '../../api/adminService';
import { isSessionExpired } from '../../api/apiClient';
import { AdminGameDetail, AdminPlayerDetail, AdminPlayerRow, Scope } from '../../types/admin.types';
import { GAMES } from '../lobby/gameCatalogue';
import { RankMedal, rankName } from '../RankBadge';
import Button from '../ui/Button';
import Choice from '../ui/Choice';
import Icon from '../ui/Icon';
import Modal from '../ui/Modal';
import Note from '../ui/Note';
import { PlayerMarks } from './AdminPlayers';
import ConfirmChange, { PendingChange } from './ConfirmChange';
import { t } from '../../i18n';

const ACCESS: { value: Scope; label: string }[] = [
    { value: 'PUBLIC', get label() { return t('admin.accessPublic'); } },
    { value: 'BETA', get label() { return t('admin.scopeTest'); } },
];

const two = (n: number) => String(n).padStart(2, '0');

/** 25.09.2026 г. — the way a date is written in Bulgarian. */
function day(iso: string | null): string {
    if (!iso) return '—';
    const d = new Date(iso);
    return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}${t('admin.yearSuffix')}`;
}

/** 25.09.2026 г. 14:30 */
function moment(iso: string | null): string {
    if (!iso) return '—';
    const d = new Date(iso);
    return `${day(iso)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** The question for changing a player's access, naming the player. */
function accessChange(username: string, scope: Scope, run: () => void): PendingChange {
    return scope === 'BETA'
        ? {
            title: t('admin.giveAsk', { username }),
            text: t('admin.giveText', { username }),
            confirmLabel: t('admin.give'),
            run,
        }
        : {
            title: t('admin.takeAsk', { username }),
            text: t('admin.takeText', { username }),
            confirmLabel: t('admin.take'),
            danger: true,
            run,
        };
}

interface AdminPlayerSheetProps {
    username: string;
    onClose: () => void;
    /** The account as it is after a change made here, for the list behind. */
    onChanged: (row: AdminPlayerRow) => void;
}

/**
 * One player, the way the profile shows a player to themselves — the same
 * sheet, the same records — with what only an admin sees added: their email,
 * whether they are a tester, the game they are in now and their last games.
 */
const AdminPlayerSheet: React.FC<AdminPlayerSheetProps> = ({ username, onClose, onChanged }) => {
    const [detail, setDetail] = useState<AdminPlayerDetail | null>(null);
    const [failed, setFailed] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState<'ok' | 'failed' | null>(null);
    const [pending, setPending] = useState<PendingChange | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        adminService.player(username, controller.signal)
            .then(setDetail)
            .catch((error) => {
                if (!controller.signal.aborted && !isSessionExpired(error)) setFailed(true);
            });
        return () => controller.abort();
    }, [username]);

    const setAccess = (scope: Scope) => {
        setSaving(true);
        setSaved(null);
        adminService.setScope(username, scope)
            .then((row) => {
                setDetail((current) => (current ? { ...current, account: row } : current));
                onChanged(row);
                setSaved('ok');
            })
            .catch(() => setSaved('failed'))
            .finally(() => setSaving(false));
    };

    return (
        <Modal title={t('admin.user')} width="wide" onClose={onClose}>
            <div className="lobby profile admin-sheet">
                {failed ? (
                    <Note tone="error">{t('admin.detailFailed', { username })}</Note>
                ) : !detail ? (
                    <div className="profile__id" aria-busy="true">
                        <div className="admin-sheet__ghost">
                            <div className="skeleton admin-sheet__ghost-name" />
                            <div className="skeleton admin-sheet__ghost-line" />
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="profile__id">
                            <div className="profile__who">
                                <h3 className="profile__name">{detail.account.username}</h3>
                                <p className="profile__email">
                                    <span>{detail.account.email}</span>
                                    {detail.account.emailConfirmed ? (
                                        <span className="profile__email-state profile__email-state--ok">
                                            <Icon name="checkCircle" /> {t('admin.confirmedMark')}
                                        </span>
                                    ) : (
                                        <span className="profile__email-state profile__email-state--bad">
                                            <Icon name="warning" /> {t('admin.unconfirmedMark')}
                                        </span>
                                    )}
                                </p>
                                <p className="admin-sheet__since">
                                    {t('admin.registered', { date: day(detail.account.createdAt) })}
                                </p>
                                {/* Only when there is a date: an account not seen since the
                                    server began keeping it simply has no such line. */}
                                {detail.account.lastLoginAt && (
                                    <p className="admin-sheet__since">
                                        {t('admin.lastLogin', { date: moment(detail.account.lastLoginAt) })}
                                    </p>
                                )}
                                {/* The email line above already says whether it is confirmed,
                                    and the access choice below says which games they see. */}
                                <PlayerMarks player={detail.account} email={false} access={false} />
                            </div>
                        </div>

                        <div className="admin-sheet__access">
                            <Choice
                                legend={t('admin.access')}
                                options={ACCESS}
                                value={detail.account.scope}
                                disabled={saving}
                                onChange={(scope) => setPending(accessChange(username, scope, () => setAccess(scope)))}
                            />
                            {saved === 'ok' && (
                                <Note tone="success">
                                    {detail.account.scope === 'BETA'
                                        ? t('admin.nowBeta')
                                        : t('admin.nowPublic')}
                                </Note>
                            )}
                            {saved === 'failed' && <Note tone="error">{t('admin.accessFailed')}</Note>}
                        </div>

                        <div className="profile__games">
                            {detail.games.map((game) => <GameDetail key={game.code} game={game} />)}
                        </div>
                    </>
                )}
            </div>
            {pending && <ConfirmChange change={pending} onClose={() => setPending(null)} />}
        </Modal>
    );
};

/**
 * One game's record, then the game they are in, then their last games.
 *
 * The last games are folded away until asked for: with three games each
 * listing who was played and how it went, the sheet was a wall of rows before
 * the access setting at the top had been read. The record stays open — it is
 * what the sheet is opened for.
 */
const GameDetail: React.FC<{ game: AdminGameDetail }> = ({ game }) => {
    const title = GAMES.find((card) => card.key === game.code)?.title ?? game.code;
    const { record } = game;
    const [open, setOpen] = useState(false);
    const listId = useId();

    return (
        <section className="record" aria-label={title}>
            <div className="record__head">
                <h4 className="record__game">{title}</h4>
                <span className="record__rank">
                    <RankMedal rank={record.rank} size="small" />
                    {rankName(record.rank)}
                </span>
            </div>

            <dl className="record__nums">
                <div className="record__num"><dt>{t('admin.wins')}</dt><dd>{record.wins}</dd></div>
                <div className="record__num"><dt>{t('admin.losses')}</dt><dd>{record.losses}</dd></div>
                <div className="record__num"><dt>{t('admin.rating')}</dt><dd>{record.rating}</dd></div>
            </dl>

            {game.activeGameId && (
                <p className="admin-live">
                    <span className="admin-live__dot" aria-hidden="true" /> {t('admin.playingNow')}
                </p>
            )}

            {game.recent.length === 0 ? (
                <p className="record__note">{t('admin.noFinished')}</p>
            ) : (
                <>
                <Button
                    variant="ghost"
                    size="sm"
                    iconAfter="chevronDown"
                    className="admin-recent__toggle"
                    aria-expanded={open}
                    aria-controls={listId}
                    onClick={() => setOpen((shown) => !shown)}
                >
                    {open ? t('admin.hideRecent') : t('admin.recent', { count: game.recent.length })}
                </Button>
                {open && (
                <ol id={listId} className="admin-recent" aria-label={t('admin.recentOf', { title })}>
                    {game.recent.map((row) => (
                        <li key={row.gameId} className="admin-recent__row">
                            <span className="admin-recent__when">{moment(row.finishedAt)}</span>
                            <span className="admin-recent__with">{row.others.join(', ')}</span>
                            <span className={`admin-recent__result admin-recent__result--${row.won ? 'won' : 'lost'}`}>
                                {row.won ? t('admin.won') : row.surrendered ? t('admin.surrendered') : t('admin.lost')}
                            </span>
                        </li>
                    ))}
                </ol>
                )}
                </>
            )}
        </section>
    );
};

export default AdminPlayerSheet;
