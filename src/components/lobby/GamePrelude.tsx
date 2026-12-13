import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import Modal from '../ui/Modal';
import { useSiteStatus } from '../../context/SiteStatusContext';
import MaintenanceScreen from '../MaintenanceScreen';
import { t } from '../../i18n';
import { useAuthContext } from '../../context/AuthContext';
import GuestInvite from './GuestInvite';
import Note from '../ui/Note';
import { useGuestsFull } from '../../api/guestRoom';

interface GamePreludeProps {
    title: string;
    /** How the game is won, in one line. */
    rule: string;
    /** The game's picture — the same one the hub shows, drawn larger. */
    Art: React.FC;
    isSearching: boolean;
    onStart: () => void;
    /**
     * Stops the search. Given, the start button turns into "Спри търсенето"
     * while it is on - same place, same size, so nothing on the screen moves.
     */
    onCancel?: () => void;
    onBack: () => void;
    /** Anything the player settles before the clock starts (табла's checker colour). */
    children?: React.ReactNode;
    /** What the button finds. One opponent at the two-player games. */
    startLabel?: string;
    /** Said while the search is on. */
    searchingText?: string;
    /**
     * Another way to play, offered under the main button before any search -
     * practice against the computer, at табла.
     */
    practice?: {
        label: string;
        note: string;
        onPick: () => void;
    };
    /**
     * Something else to play, asked once a search has gone on for a while
     * with nobody found - the computer, at табла. Turned down, the search
     * goes on, and it is not asked again until the next search.
     */
    fallback?: {
        afterSeconds: number;
        /** The question's title. */
        title: string;
        /** What is offered, and what it means for the player. */
        text: string;
        /** The button that takes it. */
        label: string;
        onPick: () => void;
        /** Asked at once, without waiting the seconds out - someone at the table already said yes. */
        askNow?: boolean;
        /** This player has said yes already: not asked again. */
        agreed?: boolean;
    };
}

/** True once the search has gone on for this many seconds; false again when it stops. */
function useSearchedFor(isSearching: boolean, seconds: number | undefined): boolean {
    const [long, setLong] = useState(false);
    useEffect(() => {
        setLong(false);
        if (!isSearching || seconds === undefined) return undefined;
        const timer = window.setTimeout(() => setLong(true), seconds * 1000);
        return () => window.clearTimeout(timer);
    }, [isSearching, seconds]);
    return long;
}

/** Seconds since the search started, counting while it is on; 0 when it is not. */
function useSearchClock(isSearching: boolean): number {
    const [seconds, setSeconds] = useState(0);
    useEffect(() => {
        setSeconds(0);
        if (!isSearching) return undefined;
        const started = Date.now();
        const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
        return () => window.clearInterval(timer);
    }, [isSearching]);
    return seconds;
}

/** 0:07, 1:23 - minutes and seconds, as a stopwatch shows them. */
function clock(seconds: number): string {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The screen before a game: the game lying on the table, and one button that
 * finds someone to play.
 *
 * Shared by Сантасе, Табла and Белот so they cannot drift apart; everything
 * that differs between them comes in as props.
 */
const GamePrelude: React.FC<GamePreludeProps> = ({
    title, rule, Art, isSearching, onStart, onCancel, onBack, children,
    startLabel = t('prelude.find'), searchingText = t('prelude.searching'), practice, fallback,
}) => {
    // A guest plays the computer and nothing else: the start button is the
    // practice game, nothing is searched for, and nothing is offered after a
    // wait - the way to people is registering.
    const { isGuest } = useAuthContext();
    const guestsFull = useGuestsFull();
    const waitedLong = useSearchedFor(isSearching, isGuest ? undefined : fallback?.afterSeconds);
    const searchedFor = useSearchClock(isSearching);
    // Turned down once in this search: not asked again until the next one.
    const [declined, setDeclined] = useState(false);
    useEffect(() => {
        if (!isSearching) setDeclined(false);
    }, [isSearching]);
    // Somebody else's yes is a new question, even to one who turned the last down.
    const askNow = !!fallback?.askNow;
    useEffect(() => {
        if (askNow) setDeclined(false);
    }, [askNow]);
    const asking = !!fallback && !declined && !fallback.agreed && (waitedLong || askNow);
    // No new game while the site is closed or down: the maintenance screen,
    // as on every other screen. A game being played never comes here.
    // An admin goes to the update tab instead, where the site is opened.
    const { covered, toAdmin } = useSiteStatus();
    if (toAdmin) return <Navigate to="/admin/update" replace />;
    if (covered) return <MaintenanceScreen />;
    return (
    <div className="lobby prelude">
        <nav className="prelude__bar">
            <button type="button" className="btn btn--ghost btn--sm prelude__back" onClick={onBack}>
                <Icon name="arrowLeft" size={18} />
                {t('prelude.games')}
            </button>
        </nav>

        <div className="prelude__body">
            <div className="prelude__art">
                <Art />
            </div>

            <h1 className="prelude__title">{title}</h1>
            <p className="prelude__rule">{rule}</p>

            {children}

            {isGuest && practice ? (
                <Button
                    variant="primary"
                    size="lg"
                    block
                    icon="bot"
                    loading={isSearching}
                    onClick={practice.onPick}
                    className="prelude__start"
                >
                    {t('guest.preludePlay')}
                </Button>
            ) : isSearching && onCancel ? (
                <Button
                    variant="ghost"
                    size="lg"
                    block
                    onClick={onCancel}
                    className="prelude__start prelude__stop"
                >
                    {t('prelude.stop')}
                </Button>
            ) : (
                <Button
                    variant="primary"
                    size="lg"
                    block
                    loading={isSearching}
                    onClick={onStart}
                    className="prelude__start"
                >
                    {startLabel}
                </Button>
            )}

            {/* Always rendered, so the line is reserved and nothing jumps when
                the search starts; empty until then. The clock is not read
                out every second - only the words are announced. */}
            <p className="prelude__status" role="status">
                {isSearching && !isGuest && (
                    <>
                        {searchingText}
                        <span className="prelude__clock tabular" aria-hidden="true">{clock(searchedFor)}</span>
                    </>
                )}
            </p>

            {/* Quieter than finding a person, and gone once a search is on. */}
            {isGuest && guestsFull && !isSearching && <Note tone="info">{t('guest.full')}</Note>}
            {isGuest && <GuestInvite variant="line" />}

            {practice && !isSearching && !isGuest && (
                <div className="prelude__practice">
                    <Button variant="ghost" icon="bot" block onClick={practice.onPick}>
                        {practice.label}
                    </Button>
                    <p className="prelude__practice-note">{practice.note}</p>
                </div>
            )}

            {asking && fallback && !isGuest && (
                <Modal
                    title={fallback.title}
                    width="narrow"
                    className="lobby sheet prelude-offer"
                    onClose={() => setDeclined(true)}
                    actions={
                        <>
                            <Button variant="ghost" onClick={() => setDeclined(true)}>
                                {t('prelude.keepLooking')}
                            </Button>
                            <Button variant="primary" icon="bot" onClick={fallback.onPick}>
                                {fallback.label}
                            </Button>
                        </>
                    }
                >
                    <p className="prelude-offer__text">{fallback.text}</p>
                </Modal>
            )}
        </div>
    </div>
    );
};

export default GamePrelude;
