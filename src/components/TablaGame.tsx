import MatchIntro from './lobby/MatchIntro';
import { noShowWords } from './lobby/noShow';
import { useMatchIntro } from '../hooks/useMatchIntro';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthContext } from '../context/AuthContext';
import { tablaService } from '../api/tablaService';
import { isSessionExpired } from '../api/apiClient';
import { useGameSession } from '../hooks/useGameSession';
import { CheckerColor, ComboHop, TablaState } from '../types/tabla.types';
import { useCheckerColor } from '../hooks/useCheckerColor';
import { soleOrigin, stillPlayable } from '../utils/tablaSelection';
import { useDiceRoll } from '../hooks/useDiceRoll';
import { HOP_MS } from '../hooks/useHopAnimation';
import TablaBoard, { Die, PipDie } from './tabla/TablaBoard';
import OpeningRoll from './tabla/OpeningRoll';
import Button from './ui/Button';
import Icon from './ui/Icon';
import { ReactionButton, ReactionLayer } from './ui/Reactions';
import { useReactionFeed } from '../hooks/useReactionFeed';
import Modal from './ui/Modal';
import StatusScreen from './ui/StatusScreen';
import TurnBar from './ui/TurnBar';
import ClockChip from './ui/ClockChip';
import GamePrelude from './lobby/GamePrelude';
import GuestInvite from './lobby/GuestInvite';
import { askForComputerGame } from '../api/guestRoom';
import { TablaArt } from './lobby/GameArt';
import { isSoundOn, playDiceSound, setSoundOn } from '../utils/sounds';
import { buzzTimeUp } from '../utils/vibrate';
import { missedTurnsLeft } from '../utils/missedTurns';

import { playerName, t, tc } from '../i18n';
/** What the badge's colour is called aloud; the badge itself is decoration. */
const colorLabel = (color: CheckerColor): string => t(color === 'white' ? 'tabla.white' : 'tabla.black');

/**
 * Turn budget, matching the server's TABLA_TURN_SECONDS (30 + 10 + 3 slack).
 *
 * A табла turn is several taps — roll, play each die, confirm — so it gets 30s
 * where Santase gets 20. Running out does not lose the game: like Santase, the
 * first two timeouts only raise the "still there?" prompt, and the third ends
 * the game.
 */
const TURN_SECONDS = 30;
/** Seconds on the prompt before the game is given up. */
const WARNING_SECONDS = 10;
/** Where the game auto-roll is on for is kept, so a reload mid-game keeps it. */
const AUTO_ROLL_KEY = 'deck.tabla.autoRoll';
/** The pause between the opponent's turn ending and your dice being thrown for you. */
const AUTO_ROLL_DELAY_MS = 900;

/** Whether auto-roll was turned on for this game. */
function readAutoRoll(gameId: string | undefined): boolean {
    if (!gameId) return false;
    try {
        return localStorage.getItem(AUTO_ROLL_KEY) === gameId;
    } catch {
        return false;
    }
}

/** When your clock chip turns red. */
const WARNING_AT = 10;
/** The opponent's bar turns red once they are on the prompt: the server's deadline is
 *  the prompt's seconds plus three of slack. */
const OPPONENT_URGENT_SECONDS = WARNING_SECONDS + 3;
/** Wait before sending a blocked roll's pass again, when it did not get through. */
const PASS_RETRY_MS = 2000;
/**
 * A clock is running against this player: on turn, or still to throw their
 * die of the opening roll. The opening has a turn's time and a turn's warning —
 * nothing is ever thrown for anyone.
 */
const mustAct = (s: TablaState) => s.isOnTurn || (s.openingPhase && s.openingMine == null);

/** Per tab: the game whose opening roll has been shown, so a reload skips it. */
const OPENING_SEEN_KEY = 'tabla-opening-seen';

const TablaGame: React.FC = () => {
    const navigate = useNavigate();
    const { user, isGuest } = useAuthContext();
    const username = user?.username ?? '';

    const [selected, setSelected] = useState<number | null>(null);
    /**
     * How many hops each press of this turn put on the board — 1 for a single
     * die, 2 for a combo.
     *
     * Върни takes back a press, not a hop. A combo is one tap, so it has to come
     * off in one tap; popping a single hop left the checker stranded on the
     * midpoint, half way through a move the player never chose to make.
     *
     * Held only for this session. If it is ever lost — a reload mid-turn —
     * Върни falls back to one hop at a time, which is what it did before.
     */
    const pressSizes = useRef<number[]>([]);
    const [myColor, setMyColor] = useCheckerColor();
    /** Up while a blocked roll is being acknowledged. */
    const [showPass, setShowPass] = useState(false);
    /** Leaving forfeits the game, so it is confirmed first — as in Сантасе. */
    const [confirmLeave, setConfirmLeave] = useState(false);
    const [soundOn, setSoundOnState] = useState(isSoundOn);
    const reactions = useReactionFeed();
    const toggleSound = () => {
        setSoundOn(!soundOn);
        setSoundOnState(!soundOn);
    };
    const [toast, setToast] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    // Throw the dice for me when my turn comes round: for this game only.
    // Every new game starts with it off; a reload in the same game keeps it.
    const [autoRoll, setAutoRollState] = useState(false);
    const [secondsLeft, setSecondsLeft] = useState(TURN_SECONDS);
    const [showResult, setShowResult] = useState(false);
    /** True while the "still there?" prompt is up and its own clock is running. */
    const [inWarning, setInWarning] = useState(false);
    // Your time ran out and the game waits for Continue: the one buzz.
    useEffect(() => {
        if (inWarning) buzzTimeUp();
    }, [inWarning]);
    /**
     * The game whose opening roll has already been shown. The server keeps
     * sending the opening for the whole of the starter's first turn, so a
     * reload in the middle of it must not throw the dice a second time.
     */
    const [openingSeen, setOpeningSeen] = useState<string | null>(() => {
        try {
            return sessionStorage.getItem(OPENING_SEEN_KEY);
        } catch {
            return null;
        }
    });
    /** The opening can take a throw — no finished one is still on the table. */
    const [openingReady, setOpeningReady] = useState(true);
    const closeOpening = useCallback((gameId: string) => {
        try {
            sessionStorage.setItem(OPENING_SEEN_KEY, gameId);
        } catch {
            // Storage blocked: it is still closed for this visit.
        }
        setOpeningSeen(gameId);
    }, []);
    const lastTurnKeyRef = useRef<string>('');

    // The api object is stable so the session hook does not re-subscribe.
    const api = useMemo(() => ({
        searchGame: tablaService.searchGame,
        getInitialState: tablaService.getInitialState,
        getActiveGame: tablaService.getActiveGame,
        surrender: tablaService.surrender,
        cancelSearch: tablaService.cancelSearch,
    }), []);

    const onState = useCallback((next: TablaState) => {
        // A new turn or a new roll clears any half-finished selection.
        const key = `${next.isOnTurn}-${next.die1}-${next.die2}-${next.usedDiceCount}`;
        if (key !== lastTurnKeyRef.current) {
            lastTurnKeyRef.current = key;
            setSelected(null);
        }
        if (next.winnerUsername) setShowResult(true);
    }, []);

    const session = useGameSession<TablaState>({ gameKey: 'tabla', username, api, onState });
    const { state, isConnected, isSearching, isResuming, startSearch, cancelSearch, leaveGame, finishAndReturn } = session;
    const intro = useMatchIntro(state?.gameId, state?.starting);

    // Read again for each game: on only where it was turned on in this one.
    useEffect(() => {
        setAutoRollState(readAutoRoll(state?.gameId));
    }, [state?.gameId]);
    const toggleAutoRoll = () => {
        const next = !autoRoll;
        setAutoRollState(next);
        try {
            if (next && state?.gameId) localStorage.setItem(AUTO_ROLL_KEY, state.gameId);
            else localStorage.removeItem(AUTO_ROLL_KEY);
        } catch {
            // Not kept, then: it still holds until a reload.
        }
    };

    // How far each cube has turned, and whether it is still in the air. The
    // landing rotation comes from the server's values, so the animation cannot
    // present a face that was not rolled. Above the early returns, like every
    // other hook.
    const diceRoll = useDiceRoll(state?.die1, state?.die2);

    // The dice heard as they are thrown: a new pair where there was none, or
    // a different pair. Not the dice already down when the table opens, and
    // not before the table has come at all.
    const diceKey = !state ? null : state.die1 != null && state.die2 != null ? `${state.die1}-${state.die2}` : '';
    const diceHeard = useRef<string | null>(null);
    useEffect(() => {
        if (diceKey === null) return;
        const before = diceHeard.current;
        diceHeard.current = diceKey;
        if (before !== null && diceKey !== '' && diceKey !== before) playDiceSound();
    }, [diceKey]);

    /* ---------------- actions ---------------- */

    /**
     * Runs a table action. Returns false when it did not go through.
     *
     * `quiet` is for actions the player did not take themselves — the automatic
     * pass — which retry on their own and have nothing to report.
     */
    const guard = useCallback(async (
        fn: () => Promise<unknown>, label?: string, quiet = false,
    ): Promise<boolean> => {
        if (busy) return false;
        setBusy(true);
        try {
            await fn();
            if (label) setToast(label);
            return true;
        } catch (err: any) {
            // An expired token is not a failed move. The client refreshes and
            // retries on its own, and if the session is really over the player
            // is being sent to the login screen — either way "Нещо се обърка"
            // tells them nothing and looks like the game broke.
            if (!quiet && !isSessionExpired(err)) {
                setToast(err?.response?.data?.message ?? t('common.somethingWrong'));
            }
            return false;
        } finally {
            setBusy(false);
        }
    }, [busy]);

    useEffect(() => {
        if (!toast) return undefined;
        const id = setTimeout(() => setToast(null), 3000);
        return () => clearTimeout(id);
    }, [toast]);

    const handleMove = useCallback((from: number, die: number) => {
        void guard(async () => {
            await tablaService.move(from, die);
            pressSizes.current.push(1);
        });
    }, [guard]);

    // Several dice with one checker. Sent as the hops it really is, in order,
    // so the server needs no new endpoint and no new shape for a pending hop.
    // Two is the common case; doubles give four, and a checker may spend three
    // or all four. The run is recorded as one press so Върни takes it all back
    // together.
    const handleCombo = useCallback((combo: ComboHop) => {
        void guard(async () => {
            // from -> vias[0] -> ... -> to, one die at each step.
            const stops = [combo.from, ...combo.vias];

            // Each hop waits for the one before it to finish, with a little
            // room over: the move call returns when the server answers, while
            // the slide only starts when its push arrives, so the two are not
            // the same moment. Sent back-to-back the pushes land together and
            // the checker appears to make one long jump — exactly the move the
            // player cannot read, when the whole point of spending several dice
            // with one checker is seeing where it stopped on the way.
            let landed = 0;
            try {
                for (let i = 0; i < combo.dice.length; i += 1) {
                    if (i > 0) {
                        await new Promise((resolve) => window.setTimeout(resolve, HOP_MS + 120));
                    }
                    // Each hop is only sent once the one before it was accepted.
                    await tablaService.move(stops[i], combo.dice[i]);
                    landed += 1;
                }
            } finally {
                // What is on the board, not what was asked for. If a hop is
                // refused part way the earlier ones are still played, and Върни
                // has to take back exactly those.
                if (landed > 0) pressSizes.current.push(landed);
            }
        });
    }, [guard]);

    /**
     * Picks the origin up for you when there is only one it could be.
     *
     * A checker on the bar has to come in before anything else moves, so every
     * legal hop starts there and tapping the bar first decides nothing — and the
     * bar sits in the middle of the board, the furthest reach on a phone. The
     * same holds whenever one point is the only one with a move left.
     *
     * It still only *selects*: the destinations light up and the player aims.
     * Playing the move outright would move a checker before it was aimed.
     *
     * Keyed on the hops themselves, so it runs when the server sends a new
     * position rather than on every render — deselecting by tapping the origin
     * again therefore sticks until the position actually changes.
     */
    useEffect(() => {
        if (!state?.isOnTurn) return;

        const only = soleOrigin(state.legalHops);
        if (only !== null) {
            setSelected(only);
            return;
        }
        // Whatever was held is no longer a place to move from; drop it rather
        // than leaving a highlight on a point with nothing to play.
        setSelected((current) => (stillPlayable(current, state.legalHops) ? current : null));
    }, [state?.legalHops, state?.isOnTurn]);

    /** How many hops are on the board right now, readable from a callback. */
    const pendingCount = useRef(0);
    useEffect(() => {
        pendingCount.current = state?.pendingHops.length ?? 0;
        // A turn with nothing on the board has no presses to take back. Clearing
        // here covers every way a turn can end — confirmed, timed out, the
        // opponent's move, a reconnect — so a count can never outlive its turn
        // and make Върни reach into the one before.
        if (pendingCount.current === 0) pressSizes.current = [];
    }, [state?.pendingHops]);

    /** Takes back the last press: one hop, or every hop of a run. */
    const handleUndo = useCallback(async () => {
        // Never ask for more than is there, whatever the stack claims.
        const hops = Math.min(pressSizes.current.pop() ?? 1, pendingCount.current);

        let taken = 0;
        try {
            for (let i = 0; i < hops; i += 1) {
                if (i > 0) {
                    // Space them so the checker is seen retracing every leg
                    // rather than reappearing at the start.
                    await new Promise((resolve) => window.setTimeout(resolve, HOP_MS + 120));
                }
                await tablaService.undo();
                taken += 1;
            }
        } finally {
            // If it stopped part way, the rest of the press is still on the
            // board. Put the remainder back so the next Върни finishes the job
            // instead of taking back one hop of a run and leaving the others.
            if (taken < hops) pressSizes.current.push(hops - taken);
        }
    }, []);

    /* ---------------- turn clock ---------------- */

    /*
     * One absolute deadline drives both phases.
     *
     * Counting down a number held in state does not survive here: the server
     * pushes a fresh state on every roll, move and timeout report, and each push
     * would restart the countdown. So the deadline is kept as a timestamp and
     * only moved when the server actually grants more time. Everything visible
     * is derived from it: above WARNING_SECONDS remaining it is the main phase,
     * below that it is the prompt.
     */
    const deadlineRef = useRef(0);
    /** The timeout for this window has already been reported. */
    const reportedRef = useRef(false);
    /** Guards against firing the give-up call once per tick at zero. */
    const givingUpRef = useRef(false);

    const giveUp = useCallback(async () => {
        if (givingUpRef.current) return;
        givingUpRef.current = true;
        setInWarning(false);
        try {
            await tablaService.surrender();
        } catch {
            // The server may have ended the game first; leaving is still right.
        }
        finishAndReturn();
        navigate('/');
    }, [finishAndReturn, navigate]);

    // The main phase ran out. Report it and let the prompt run: only when the
    // server says the allowance is spent (400) is the game actually lost.
    const reportTimeout = useCallback(async () => {
        try {
            await tablaService.inactivity();
        } catch (err: any) {
            if (err?.response?.status === 400) void giveUp();
            // Anything else is network trouble, not a spent allowance. The
            // server's own timer still guards the game, so the prompt stays up.
        }
    }, [giveUp]);

    const handleContinue = useCallback(async () => {
        try {
            await tablaService.extendTime();
            // Optimistic: the server's push resyncs this to its own deadline.
            deadlineRef.current = Date.now() + (TURN_SECONDS + WARNING_SECONDS) * 1000;
            reportedRef.current = false;
            setInWarning(false);
        } catch (err: any) {
            if (err?.response?.status === 400) void giveUp();
        }
    }, [giveUp]);

    // Resync only when the server grants MORE time than is being counted — a new
    // turn, or Continue. A push that merely reports the current deadline (the
    // timeout report itself) must not reset the prompt.
    useEffect(() => {
        const fromServer = state?.nextMoveTimeInSeconds;
        if (fromServer == null) return;
        const remaining = Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000));
        if (fromServer > remaining + 1) {
            deadlineRef.current = Date.now() + fromServer * 1000;
            reportedRef.current = false;
            givingUpRef.current = false;
        }
    }, [state?.nextMoveTimeInSeconds, state?.isOnTurn, state?.openingMine]);

    useEffect(() => {
        // No deadline from the server yet means no clock to run down — counting
        // from zero would forfeit the game on the first tick.
        if (!state || state.winnerUsername || !mustAct(state) || deadlineRef.current === 0) {
            setInWarning(false);
            return undefined;
        }

        const tick = () => {
            const remaining = Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000));

            if (remaining > WARNING_SECONDS) {
                setInWarning(false);
                setSecondsLeft(remaining - WARNING_SECONDS);
                return;
            }

            setInWarning(true);
            setSecondsLeft(remaining);

            if (!reportedRef.current) {
                reportedRef.current = true;
                void reportTimeout();
            }
            if (remaining === 0) void giveUp();
        };

        tick();
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, [state, reportTimeout, giveUp]);

    /* ---------------- a blocked roll ---------------- */

    /*
     * A roll with no legal move used to pass the turn inside the same request,
     * so the dice were wiped before either player could see them. The turn now
     * stays open until it is acknowledged: both players get a moment with the
     * dice on the table, and the prompt closes itself so nobody has to sit and
     * wait for a tap.
     */
    const blocked = Boolean(state?.isOnTurn && state?.noMovesAvailable);

    /* The other side of a blocked roll. The throw reaches both players, but
       noMovesAvailable is the mover's alone — so the opponent watched the dice
       land, nothing move, and their turn arrive a moment later: a pause that
       reads as a slow player or a dropped connection. maxDiceUsable reaches
       both, and with dice on the table a 0 means exactly this. It cannot be a
       leftover: every turn change clears the dice and zeroes the count. */
    const opponentBlocked = Boolean(
        state && !state.isOnTurn && state.die1 != null && state.maxDiceUsable === 0,
    );

    /** One pass per blocked roll in flight at a time. */
    const passSentRef = useRef(false);
    /** The next attempt, when the last one did not reach the server. */
    const passRetryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearPassRetry = () => {
        if (passRetryRef.current) clearTimeout(passRetryRef.current);
        passRetryRef.current = null;
    };

    const passNow = useCallback(async () => {
        setShowPass(false);
        if (passSentRef.current) return;
        passSentRef.current = true;

        // If the pass never reached the server the turn is still ours. The
        // notice stays up and the pass is sent again shortly — no button to
        // press and nothing to read: the player had no move, so there is
        // nothing they could have done differently. Once the roll is no longer
        // blocked the effect below cancels any attempt still waiting.
        const passed = await guard(tablaService.confirm, undefined, true);
        if (!passed) {
            passSentRef.current = false;
            setShowPass(true);
            clearPassRetry();
            passRetryRef.current = setTimeout(() => passNowRef.current(), PASS_RETRY_MS);
        }
    }, [guard]);

    // Held in a ref so the timer below can stay out of the effect's deps.
    // `guard` is rebuilt every time `busy` flips, and depending on it restarted
    // the timer mid-pass — which sent confirm a second time, after the turn had
    // already moved on.
    const passNowRef = useRef<() => void>(() => {});
    passNowRef.current = () => void passNow();

    // Auto-roll, in two parts.
    //
    // Whose turn may be thrown for: one that came over from the opponent.
    // Never the opening throw that decides who starts, nor the first turn
    // after it, nor a turn found already under way on a reload — those are
    // thrown by hand.
    const [autoTurn, setAutoTurn] = useState(false);
    const lastTurnRef = useRef<{ onTurn: boolean; opening: boolean } | null>(null);
    useEffect(() => {
        if (!state) return;
        const was = lastTurnRef.current;
        const now = { onTurn: state.isOnTurn, opening: Boolean(state.openingPhase) };
        lastTurnRef.current = now;
        if (!now.onTurn || now.opening) {
            setAutoTurn(false);
        } else if (was && !was.onTurn && !was.opening) {
            setAutoTurn(true);
        }
    }, [state?.gameId, state?.isOnTurn, state?.openingPhase]);

    // And the throw: due while the setting is on, the turn is one of those and
    // the dice are not thrown yet — a moment after the turn came over, so the
    // opponent's hand is seen landing first. While it is due, Хвърли is not
    // shown; anything that ends it gives the button back at once: the setting
    // turned off, or the throw failing (the turn is then thrown by hand). So
    // the screen is never left with no way to throw.
    const autoRollDue = Boolean(autoRoll && autoTurn && state && state.isOnTurn
        && state.die1 == null && !state.winnerUsername && !state.openingPhase);
    const rollNowRef = useRef<() => void>(() => {});
    rollNowRef.current = () => {
        void guard(tablaService.roll).then((thrown) => {
            if (!thrown) setAutoTurn(false);
        });
    };
    useEffect(() => {
        if (!autoRollDue) return undefined;
        const id = setTimeout(() => rollNowRef.current(), AUTO_ROLL_DELAY_MS);
        return () => clearTimeout(id);
    }, [autoRollDue]);

    useEffect(() => {
        if (!blocked) {
            passSentRef.current = false;
            setShowPass(false);
            clearPassRetry();
            return undefined;
        }
        setShowPass(true);
        const id = setTimeout(() => passNowRef.current(), PASS_SHOW_MS);
        return () => {
            clearTimeout(id);
            clearPassRetry();
        };
    }, [blocked]);

    /* ---------------- lobby ---------------- */

    // Asking whether a game is already under way: one that is goes straight
    // to the board, without the way in showing for a moment first.
    if (!state && isResuming) {
        return <StatusScreen tone="neutral" icon="cards" title={t('game.connecting')} />;
    }

    if (!state) {
        return (
            <main className="screen screen--flow">
                <GamePrelude
                    title={t('games.TABLA.title')}
                    rule={t('tabla.rule')}
                    Art={TablaArt}
                    isSearching={isSearching}
                    onStart={() => startSearch()}
                    onCancel={cancelSearch}
                    onBack={() => navigate('/')}
                    practice={{
                        label: t('game.practice'),
                        note: t('game.practiceNote'),
                        // Through the search, so the socket is up before the
                        // game is announced on it, as a found opponent is.
                        onPick: () => startSearch(() => askForComputerGame(() => tablaService.searchBot(false))),
                    }}
                    fallback={{
                        afterSeconds: BOT_OFFER_SECONDS,
                        title: t('game.noOpponentTitle'),
                        text: t('game.noOpponentText'),
                        label: t('game.playBtn'),
                        onPick: () => { void tablaService.searchBot(true).catch(() => undefined); },
                    }}
                >
                    <ColorChoice value={myColor} onChange={setMyColor} />
                </GamePrelude>
            </main>
        );
    }

    const opponentName = state.firstPlayerUsername === username
        ? state.secondPlayerUsername
        : state.firstPlayerUsername;

    // Up for the whole opening, then once more for the throw that settled it
    // — which a reload in the starter's first turn does not replay.
    const showOpening = state.openingPhase
        || (Boolean(state.openingThrows?.length) && openingSeen !== state.gameId);
    const clockRunning = mustAct(state);
    const canUndo = state.isOnTurn && state.pendingHops.length > 0;
    const canRoll = state.isOnTurn && state.die1 == null;
    const iWon = state.winnerUsername === username;
    // Someone did not come to the table: the game ended before the opening
    // throw, and is told as that rather than as a game won or lost.
    const noShow = noShowWords(state.noShow, username, opponentName, !!state.friendly);
    const looksWon = noShow ? noShow.won : iWon;
    // The badges follow how the checkers are painted on *this* screen, not the
    // canonical sides: both players may have chosen white for themselves, and a
    // badge that disagreed with the board would be worse than no badge.
    const otherColor: CheckerColor = myColor === 'white' ? 'black' : 'white';

    return (
        <main style={tableStyle}>
            {intro.show && (
                <MatchIntro
                    line={t('game.vs')}
                    waitingLine={t('game.waitingOpponent')}
                    waitingNote={t('game.noShowNote')}
                    starting={!!state.starting}
                    connected={isConnected}
                    onReady={tablaService.ready}
                    onDone={intro.done}
                    players={[
                        { name: opponentName, place: 'top', note: state.opponentBot ? t('game.computer') : undefined },
                        { name: username, place: 'bottom', you: true },
                    ]}
                />
            )}
            {!isConnected && (
                <div className="blocking" role="alert" aria-live="assertive">
                    <span className="spinner spinner--lg" style={{ color: 'var(--accent)' }} />
                    <p style={{ fontSize: 'var(--fs-lg)', fontWeight: 700 }}>{t('game.reconnecting')}</p>
                </div>
            )}

            {toast && <div className="game-toast" role="status" aria-live="polite">{toast}</div>}

            {/* opponent */}
            <div className="tabla-hud" style={{ flex: '0 0 auto' }}>
                <span className="tabla-hud__name" data-reaction-anchor={opponentName}>
                    {/* The computer is marked where its name is: nobody should
                        take it for a person. */}
                    <span className="tabla-hud__who">
                        {state.opponentBot && (
                            <span className="tabla-hud__bot" title={t('game.computerTitle')} aria-hidden="true">
                                <Icon name="bot" size={18} />
                            </span>
                        )}
                        <span className="truncate" style={{ color: 'var(--text-1)', fontWeight: 700 }}>
                            {playerName(opponentName)}
                        </span>
                    </span>
                    <span className="pip-count">
                        <PipDie color={otherColor} />
                        <span className="sr-only">{t('tabla.pips', { color: colorLabel(otherColor) })}</span>
                        <span className="tabla-hud__pip tabular">{state.opponentPipCount}</span>
                    </span>
                    {/* Their time while they must act — their turn, or their
                        opening throw — burning down from the server's moments. */}
                    {!state.winnerUsername && (
                        <TurnBar
                            startedAt={state.opponentTurnStartedAt}
                            deadline={state.opponentDeadline}
                            urgentSeconds={OPPONENT_URGENT_SECONDS}
                            className="tabla-hud__turnbar"
                            label={opponentName}
                        />
                    )}
                </span>

                <div className="tabla-hud__actions">
                    <ReactionButton onSend={(code) => { void tablaService.react(code).catch(() => undefined); }} />
                    <ReactionLayer shown={reactions} placeOf={(from) => (from === username ? 'bottom' : 'top')} />
                    {/* The sound on or off, beside the way out: both are about
                        the session rather than the turn. */}
                    <button
                        type="button"
                        className="round-btn round-btn--quiet"
                        onClick={toggleSound}
                        aria-label={soundOn ? t('game.soundOff') : t('game.soundOn')}
                        aria-pressed={!soundOn}
                    >
                        <Icon name={soundOn ? 'volume' : 'volumeOff'} size={20} />
                    </button>
                    <button
                        type="button"
                        className="round-btn round-btn--danger"
                        data-exit
                        onClick={() => setConfirmLeave(true)}
                        aria-label={t('game.leaveLabel')}
                    >
                        <Icon name="x" size={20} />
                    </button>
                </div>
            </div>

            <div className={`tabla-fit ${showOpening ? 'tabla-fit--opening' : ''}`}>
                <TablaBoard
                    state={state}
                    selected={selected}
                    onSelect={setSelected}
                    onMove={handleMove}
                    onCombo={handleCombo}
                    myColor={myColor}
                />
                {showOpening && (
                    <OpeningRoll
                        phase={state.openingPhase}
                        throws={state.openingThrows ?? []}
                        mine={state.openingMine}
                        opponent={state.openingOpponent}
                        opponentName={opponentName}
                        myColor={myColor}
                        onReady={setOpeningReady}
                        onDone={() => closeOpening(state.gameId)}
                    />
                )}
            </div>

            <div className="tabla-footer">
                {/* my side + turn */}
                <div className="tabla-hud">
                    <div className="tabla-hud__me">
                        <span className="tabla-hud__name" data-reaction-anchor={username}>
                            <span className="truncate" style={{ color: 'var(--gold)', fontWeight: 700 }}>
                                {playerName(username)}
                            </span>
                            <span className="pip-count">
                                <PipDie color={myColor} />
                                <span className="sr-only">{t('tabla.pips', { color: colorLabel(myColor) })}</span>
                                <span className="tabla-hud__pip tabular">{state.myPipCount}</span>
                            </span>
                        </span>
                        {/* Beside your name, where it stays put whoever's turn
                            it is: on, the dice are thrown for you a moment
                            after the opponent's turn ends. A picture only —
                            its name is for a screen reader and the tooltip.
                            Not until the opening has settled who starts. */}
                        {!showOpening && <button
                            type="button"
                            role="switch"
                            aria-checked={autoRoll}
                            className={`round-btn round-btn--quiet auto-roll ${autoRoll ? 'is-on' : ''}`}
                            onClick={toggleAutoRoll}
                            aria-label={t('tabla.autoLabel')}
                            title={autoRoll
                                ? t('tabla.autoOn')
                                : t('tabla.autoOff')}
                        >
                            {/* Larger than the sound button's 20: the die sits
                                inside the arrow and wants the room. */}
                            <Icon name="diceAuto" size={28} />
                        </button>}
                    </div>

                    {/* Your time: the chip santase shows, only while you must
                        act — your turn or your opening throw. The words are
                        for a screen reader. */}
                    <span className="clock-slot" role="status" aria-live="polite">
                        <span className="sr-only">
                            {state.isOnTurn ? t('game.yourTurn') : state.openingPhase ? t('tabla.opening') : t('game.opponentTurn')}
                        </span>
                        {clockRunning && (
                            <ClockChip
                                seconds={secondsLeft}
                                total={TURN_SECONDS}
                                urgentSeconds={WARNING_AT}
                                label={username}
                            />
                        )}
                    </span>
                </div>

                <div className={`tabla-actions ${showOpening ? 'tabla-actions--opening' : ''}`}>
                    {state.die1 != null && state.die2 != null && (
                        <>
                            {/* The thrower's dice, in the thrower's colour: the
                                one on turn threw them. */}
                            <Die
                                value={state.die1}
                                color={state.isOnTurn ? myColor : otherColor}
                                {...diceRoll.dice[0]}
                                // A die still in the air has not been spent yet.
                                used={!diceRoll.airborne && !state.remainingDice.includes(state.die1)}
                            />
                            <Die
                                value={state.die2}
                                color={state.isOnTurn ? myColor : otherColor}
                                {...diceRoll.dice[1]}
                                used={
                                    diceRoll.airborne
                                        ? false
                                        : state.die1 === state.die2
                                            ? state.remainingDice.length === 0
                                            : !state.remainingDice.includes(state.die2)
                                }
                            />
                            {state.die1 === state.die2 && (
                                <span className="badge badge--success">
                                    ×{state.remainingDice.length}
                                    <span className="phone-hide">{t('tabla.left')}</span>
                                </span>
                            )}
                        </>
                    )}

                    {/* A blocked roll is said beside the dice, not in a dialog
                        over them: the player can see for themselves why there
                        is no move. It passes on its own a moment later. */}
                    {showPass && !state.winnerUsername && (
                        <span className="tabla-pass" role="status">
                            <span aria-hidden="true">{t('tabla.pass')}</span>
                            {/* The word alone is clear on screen; read aloud it
                                needs the reason and what happens next. */}
                            <span className="sr-only">
                                {t('tabla.passSr')}
                            </span>
                        </span>
                    )}

                    {/* ПОЧИВАШ's third person: the verb says who, and the turn
                        pill just above already names the opponent — spelling it
                        out again overflowed a 320px row once doubles add their
                        count. Shown once the dice have landed: the throw is the
                        thing to watch first, and this is its explanation. */}
                    {opponentBlocked && !diceRoll.airborne && !state.winnerUsername && (
                        <span className="tabla-pass" role="status">
                            <span aria-hidden="true">{t('tabla.theyPass')}</span>
                            <span className="sr-only">
                                {t('tabla.theyPassSr')}
                            </span>
                        </span>
                    )}

                    {/* The opening's own die, thrown with the table's button in
                        its usual place — nothing is thrown for you. */}
                    {state.openingPhase && state.openingMine == null && openingReady && (
                        <Button variant="primary" icon="dice" loading={busy}
                                className="btn--keep-label"
                                aria-label={t('tabla.throwOwn')}
                                onClick={() => void guard(tablaService.openingThrow)}>
                            {t('tabla.throw')}
                        </Button>
                    )}

                    {/* Not while an auto-roll is about to throw for you. */}
                    {canRoll && !autoRollDue && (
                        <Button variant="primary" icon="dice" loading={busy}
                                className="btn--keep-label"
                                aria-label={t('tabla.throwDice')}
                                onClick={() => void guard(tablaService.roll)}>
                            {t('tabla.throw')}
                        </Button>
                    )}

                    {/* The turn is committed here, not by the last move: until
                        this is pressed every hop can still be taken back. */}
                    {state.mustConfirm && (
                        <Button variant="primary" icon="check" loading={busy}
                                aria-label={t('tabla.confirmMove')}
                                onClick={() => void guard(tablaService.confirm)}>
                            {t('tabla.confirm')}
                        </Button>
                    )}

                    {canUndo && (
                        <Button variant="ghost" icon="arrowLeft" disabled={busy}
                                aria-label={t('tabla.undoMove')}
                                onClick={() => void guard(handleUndo)}>
                            {t('tabla.undo')}
                        </Button>
                    )}
                </div>
            </div>

            {confirmLeave && (
                <Modal
                    title={t('game.leaveTitle')}
                    width="narrow"
                    className="lobby sheet"
                    onClose={() => setConfirmLeave(false)}
                    actions={
                        <>
                            <Button variant="ghost" onClick={() => setConfirmLeave(false)}>
                                {t('game.stay')}
                            </Button>
                            {/* Leaving forfeits, so it keeps the red: this one
                                really does lose the game. */}
                            <Button
                                variant="danger"
                                onClick={() => {
                                    setConfirmLeave(false);
                                    void leaveGame().then(() => navigate('/'));
                                }}
                            >
                                {t('game.leave')}
                            </Button>
                        </>
                    }
                >
                    <p className="sheet__text">
                        {t('game.leaveText')}
                    </p>
                </Modal>
            )}

            {inWarning && !state.winnerUsername && (
                <Modal
                    title={t('game.stillHere')}
                    width="narrow"
                    className="lobby sheet urgent"
                    dismissOnScrim={false}
                    actions={
                        <Button variant="primary" size="lg" onClick={() => void handleContinue()}>
                            {t('game.continue')}
                        </Button>
                    }
                >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                        <div
                            className={`tabular sheet__countdown ${secondsLeft <= 3 ? 'sheet__countdown--critical' : ''}`}
                            role="timer"
                            aria-live="assertive"
                            aria-label={tc('common.secondsLeft', secondsLeft)}
                        >
                            {secondsLeft}
                        </div>
                        <p className="sheet__text" style={{ textAlign: 'center' }}>
                            {t('game.pressContinue')}
                        </p>
                        {/* The server counts this timeout and pushes the table
                            straight after, so the count may lag the card by a
                            moment - never below the one that raised it. */}
                        <p className="sheet__text" style={{ textAlign: 'center' }}>
                            {missedTurnsLeft(Math.max(state.inactivityCount ?? 0, 1))}
                        </p>
                    </div>
                </Modal>
            )}

            {showResult && state.winnerUsername && (
                <Modal
                    // The outcome belongs in the largest text on the dialog.
                    // "Играта приключи" was identical whether you had won or
                    // lost, leaving a single body line to carry the result.
                    title={noShow ? noShow.title : iWon ? t('game.won') : t('game.lost')}
                    // The game is over, so this is the lobby talking, not the
                    // table: same card the sign-in and the logout are printed
                    // on. modal--result keeps the title centred over the mark.
                    className={`lobby sheet result modal--result ${looksWon ? '' : 'modal--loss'}`}
                    width="narrow"
                    dismissOnScrim={false}
                    actions={
                        <Button variant="primary" size="lg" onClick={() => { finishAndReturn(); navigate('/'); }}>
                            {t('game.toStart')}
                        </Button>
                    }
                >
                    <div className="result__body">
                        <span className={`result__mark ${looksWon ? 'result__mark--win' : 'result__mark--loss'}`}>
                            <Icon name={looksWon ? 'trophy' : 'flag'} size="50%" />
                        </span>

                        {noShow && (
                            <>
                                <p className="result__line">{noShow.line}</p>
                                <p className="result__note">{noShow.note}</p>
                            </>
                        )}
                        {!noShow && (<>

                        {/* The title says whether you won; this line says
                            against whom, or how it ended. A result with no
                            opponent named reads like a scoreboard rather than
                            a game someone just played. */}
                        <p className="result__line">
                            {state.surrenderPlayerUsername
                                ? (state.surrenderPlayerUsername === username
                                    ? t('game.youSurrendered', { name: opponentName })
                                    : t('game.theySurrendered', { name: state.surrenderPlayerUsername ?? '' }))
                                : (iWon
                                    ? t('game.youBeat', { name: opponentName })
                                    : t('game.youLostTo', { name: opponentName }))}
                        </p>
                        {state.opponentBot && (
                            <p className="result__note">
                                {state.friendly
                                    ? t('game.botFriendly')
                                    : t('game.botRanked')}
                            </p>
                        )}
                        </>)}
                        {isGuest && <GuestInvite variant="result" game={{ id: state.gameId, won: iWon }} />}
                    </div>
                </Modal>
            )}
        </main>
    );
};

/**
 * A roll with no move: how long ПОЧИВАШ stays beside the dice before the turn
 * is handed over. Long enough to be read, not only glimpsed. The computer
 * waits exactly this long too (TablaBotConstants.PASS_*), so its ПОЧИВА lasts
 * as a person's does.
 */
const PASS_SHOW_MS = 3500;

/** How long a search goes on before the computer is offered instead. */
const BOT_OFFER_SECONDS = 15;

const tableStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    // The board is the only part that flexes; the HUDs and the action row keep
    // their natural height, so the dice can never be pushed off-screen.
    justifyContent: 'flex-start',
    gap: 'var(--sp-2)',
    padding: 'calc(var(--sa-top) + var(--sp-2)) var(--sp-2) calc(var(--sa-bottom) + var(--sp-2))',
    background: 'var(--felt)',
    overflow: 'hidden',
};

/**
 * Which colour this player's checkers are drawn in.
 *
 * Local and cosmetic: the server still decides who moves first, so both players
 * may pick white and each sees their own checkers white and the opponent's
 * black. Kept in the lobby because that is where the choice is made calmly,
 * before a clock is running.
 */
const ColorChoice: React.FC<{ value: CheckerColor; onChange: (next: CheckerColor) => void }> = ({
    value,
    onChange,
}) => (
    <div className="color-choice" role="radiogroup" aria-label={t('tabla.colorGroup')}>
        <span className="color-choice__label">{t('tabla.yourCheckers')}</span>
        <div className="color-choice__options">
            {(['white', 'black'] as const).map((option) => (
                <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={value === option}
                    className={`color-choice__option ${value === option ? 'is-selected' : ''}`}
                    onClick={() => onChange(option)}
                >
                    <span className={`checker checker--${option} color-choice__chip`} aria-hidden="true" />
                    {option === 'white' ? t('tabla.whiteBtn') : t('tabla.blackBtn')}
                </button>
            ))}
        </div>
    </div>
);

export default TablaGame;
