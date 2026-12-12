import React, { useCallback, useEffect, useState } from 'react';
import { adminService } from '../../api/adminService';
import { isSessionExpired } from '../../api/apiClient';
import { MaintenanceStatus } from '../../types/admin.types';
import { GAMES } from '../lobby/gameCatalogue';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import Note from '../ui/Note';
import ConfirmChange, { PendingChange } from './ConfirmChange';
import { language, t, tc } from '../../i18n';

/** How often the count is asked for: often while it is being waited on. */
const WATCHING_MS = 3000;
const IDLE_MS = 15000;

function gamesWord(count: number): string {
    return tc('admin.gamesPlaying', count);
}

function timeOf(iso: string): string {
    return new Date(iso).toLocaleTimeString(language() === 'en' ? 'en-GB' : 'bg-BG', { hour: '2-digit', minute: '2-digit' });
}

type Step = 'close' | 'wait' | 'deploy' | 'open';

/**
 * Where the update is. Once the games are done, deploying and opening again
 * look the same from here - the site is closed with nothing being played -
 * so both are marked as the step at hand: deploy, then open.
 */
function stepOf(status: MaintenanceStatus): Step {
    if (!status.stopped) return 'close';
    return status.playing > 0 ? 'wait' : 'deploy';
}

const STEPS: { key: Step; readonly title: string; readonly text: string }[] = [
    {
        key: 'close',
        get title() { return t('admin.step.close'); },
        get text() { return t('admin.stepText.close'); },
    },
    {
        key: 'wait',
        get title() { return t('admin.step.wait'); },
        get text() { return t('admin.stepText.wait'); },
    },
    {
        key: 'deploy',
        get title() { return t('admin.step.deploy'); },
        get text() { return t('admin.stepText.deploy'); },
    },
    {
        key: 'open',
        get title() { return t('admin.step.open'); },
        get text() { return t('admin.stepText.open'); },
    },
];

/**
 * Getting the site ready for an update: new games stopped, and the games
 * still being played counted down to none, so the restart cuts nobody off.
 *
 * The count is the page. It is asked for every few seconds while new games
 * are stopped and it is being waited on, and it turns into the go-ahead when
 * it reaches nothing.
 */
const AdminUpdate: React.FC = () => {
    const [status, setStatus] = useState<MaintenanceStatus | null>(null);
    const [failed, setFailed] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [pending, setPending] = useState<PendingChange | null>(null);

    const load = useCallback((signal?: AbortSignal) => {
        adminService.maintenance(signal)
            .then((found) => {
                setStatus(found);
                setFailed(null);
            })
            .catch((error) => {
                if (signal?.aborted || isSessionExpired(error)) return;
                setFailed(t('admin.countFailed'));
            });
    }, []);

    const stopped = status?.stopped ?? false;
    useEffect(() => {
        const controller = new AbortController();
        load(controller.signal);
        const timer = setInterval(() => {
            if (document.visibilityState === 'visible') load(controller.signal);
        }, stopped ? WATCHING_MS : IDLE_MS);
        return () => {
            controller.abort();
            clearInterval(timer);
        };
    }, [load, stopped]);

    const save = (next: boolean) => {
        setBusy(true);
        adminService.setMaintenance(next)
            .then((saved) => {
                setStatus(saved);
                setFailed(null);
            })
            .catch(() => setFailed(next
                ? t('admin.notClosed')
                : t('admin.notOpened')))
            .finally(() => setBusy(false));
    };

    const ask = (next: boolean) => setPending(next
        ? {
            title: t('admin.closeAsk'),
            text: t('admin.closeText'),
            confirmLabel: t('admin.step.close'),
            danger: true,
            run: () => save(true),
        }
        : {
            title: t('admin.openAsk'),
            text: t('admin.openText'),
            confirmLabel: t('admin.step.open'),
            run: () => save(false),
        });

    const step = status ? stepOf(status) : null;
    const done = (key: Step) => step !== null
        && STEPS.findIndex((entry) => entry.key === key) < STEPS.findIndex((entry) => entry.key === step);
    // Deploy and open are the step at hand together: see stepOf.
    const now = (key: Step) => key === step || (step === 'deploy' && key === 'open');

    return (
        <>
            {failed && <Note tone="error" className="admin__note">{failed}</Note>}

            <div className={`update${step === 'deploy' ? ' update--ready' : ''}`} aria-busy={!status}>
                <div className="update__board">
                    <p className="update__state">
                        <span className={`update__dot${stopped ? ' update__dot--stopped' : ''}`} aria-hidden="true" />
                        {!status && t('admin.loading')}
                        {status && !status.stopped && t('admin.isOpen')}
                        {status?.stopped && status.since && t('admin.closedSince', { time: timeOf(status.since) })}
                    </p>

                    <p className="update__count" aria-live="polite">
                        <span className="update__number tabular">{status ? status.playing : '–'}</span>
                        <span className="update__label">
                            {step === 'deploy'
                                ? t('admin.noGames')
                                : gamesWord(status?.playing ?? 0)}
                        </span>
                    </p>

                    {status && status.searching > 0 && (
                        <p className="update__searching">
                            {tc('admin.searching', status.searching)}
                        </p>
                    )}

                    {status && (
                        <ul className="update__games">
                            {GAMES.map(({ key, title, Art }) => {
                                const count = status.games.find((game) => game.code === key);
                                if (!count) return null;
                                return (
                                    <li key={key} className="update__game">
                                        <span className="update__art" aria-hidden="true"><Art /></span>
                                        <span className="update__game-name">{title}</span>
                                        <span className="update__game-count tabular">{count.playing}</span>
                                    </li>
                                );
                            })}
                        </ul>
                    )}

                    <div className="update__action">
                        {stopped ? (
                            <Button variant="primary" disabled={busy || !status} onClick={() => ask(false)}>
                                {t('admin.step.open')}
                            </Button>
                        ) : (
                            <Button variant="danger" icon="lock" disabled={busy || !status} onClick={() => ask(true)}>
                                {t('admin.step.close')}
                            </Button>
                        )}
                    </div>
                </div>

                <ol className="update__steps">
                    {STEPS.map((entry, at) => {
                        const isDone = done(entry.key);
                        const isNow = now(entry.key);
                        return (
                            <li
                                key={entry.key}
                                className={`update__step${isDone ? ' update__step--done' : ''}${isNow ? ' update__step--now' : ''}`}
                                aria-current={isNow ? 'step' : undefined}
                            >
                                <span className="update__mark" aria-hidden="true">
                                    {isDone ? <Icon name="check" size={16} /> : at + 1}
                                </span>
                                <span className="update__step-body">
                                    <span className="update__step-title">
                                        {entry.title}
                                        {isDone && <span className="sr-only">{t('admin.done')}</span>}
                                    </span>
                                    <span className="update__step-text">{entry.text}</span>
                                </span>
                            </li>
                        );
                    })}
                </ol>
            </div>

            {pending && <ConfirmChange change={pending} onClose={() => setPending(null)} />}
        </>
    );
};

export default AdminUpdate;
