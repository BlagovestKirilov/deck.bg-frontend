import MatchIntro from './lobby/MatchIntro';
import { noShowWords } from './lobby/noShow';
import { useMatchIntro } from '../hooks/useMatchIntro';
import React, {useEffect, useRef, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import SockJS from 'sockjs-client';
import {Stomp} from '@stomp/stompjs';
import {useAuthContext} from '../context/AuthContext';
import {subscribeReactions} from '../utils/reactions';
import {gameService} from '../api/gameService';
import {socketToken} from '../api/apiClient';
import {noteUnavailable} from '../api/unavailable';
import {rankIn, read as rankBefore, remember as rememberRank} from '../api/rankBaseline';
import {userService} from '../api/userService';
import {Card, GameState, Suit} from '../types/game.types';
import {Rank} from '../types/user.types';
import ProfilePage from './ProfilePage';
import RankIcon, { getRankLabel } from './RankIcon';
import Button from './ui/Button';
import Icon from './ui/Icon';
import { ReactionButton, ReactionLayer } from './ui/Reactions';
import { useReactionFeed } from '../hooks/useReactionFeed';
import Modal from './ui/Modal';
import TurnBar from './ui/TurnBar';
import ClockChip from './ui/ClockChip';
import StatusScreen from './ui/StatusScreen';
import CardCentre from './ui/CardCentre';
import GamePrelude from './lobby/GamePrelude';
import GuestInvite from './lobby/GuestInvite';
import { askForComputerGame } from '../api/guestRoom';
import { SantaseDealOverlay, useSantaseDeal } from './santase/SantaseDeal';
import { useDrawFlights } from './santase/useDrawFlights';
import { SantaseArt } from './lobby/GameArt';
import { SUIT_COLOR, SUIT_ON_DARK } from '../styles/tokens';
import { isSoundOn, playCardSound, playDealSound, playSound, playTrickTakenSound, setSoundOn } from '../utils/sounds';
import { buzzTimeUp } from '../utils/vibrate';
import { missedTurnsLeft } from '../utils/missedTurns';

import { playerName, t, tc } from '../i18n';
import { cardName } from '../utils/cardWords';
const API_BASE_URL = import.meta.env.VITE_API_URL;


const SUIT_MAP: Record<Suit, { symbol: string; color: string }> = {
    SPADES: {symbol: '♠', color: SUIT_COLOR.black},
    HEARTS: {symbol: '♥', color: SUIT_COLOR.red},
    DIAMONDS: {symbol: '♦', color: SUIT_COLOR.red},
    CLUBS: {symbol: '♣', color: SUIT_COLOR.black}
};

const RANK_ORDER: Record<string, number> = {
    'ACE': 0, 'TEN': 1, 'KING': 2, 'QUEEN': 3, 'JACK': 4, 'NINE': 5
};

// Add rank priority map for comparing user ranks
const RANK_PRIORITY: Record<string, number> = {
    'UNRANKED': 0,
    'BRONZE': 1,
    'SILVER': 2,
    'GOLD': 3,
    'PLATINUM': 4,
    'DIAMOND': 5,
    'LEGEND': 6,
};


/** The one or two characters a card shows in its corner. */
const rankGlyph = (rank: string) => rank === 'NINE' ? '9' : rank === 'TEN' ? '10' : rank[0];

/** The opponent's bar turns red once they are being asked whether they are still
 *  there: the server's deadline is that question's ten seconds plus three of slack. */
const OPPONENT_URGENT_SECONDS = 13;

/** Your own move's time as this screen counts it down: a full bar is this many seconds. */
const OWN_TURN_SECONDS = 20;

/** The "still there?" card's own count, after your time has run out. */
const WARNING_SECONDS = 10;

/**
 * The server's slack past the card's count (its 33s turn is 20 + 10 + 3): its
 * deadline always falls after the card's, so the client reaches nought first.
 */
const SERVER_SLACK_SECONDS = 3;

/**
 * Where a turn stands from the seconds the server says are left on it — on a
 * new turn, and after a reload, when this screen's own count is gone. The
 * server's clock is the one that ends the game, so the screen counts to it:
 * above the card and slack it is your own time, capped at the full turn;
 * otherwise the card is up with what is left of it, never less than a second
 * so it is seen before the server ends it.
 */
function phaseOfServerTime(serverSeconds: number): { warning: boolean; seconds: number } {
    const own = serverSeconds - WARNING_SECONDS - SERVER_SLACK_SECONDS;
    if (own > 0) return { warning: false, seconds: Math.min(OWN_TURN_SECONDS, own) };
    return {
        warning: true,
        seconds: Math.max(1, Math.min(WARNING_SECONDS, serverSeconds - SERVER_SLACK_SECONDS)),
    };
}

/** The deck's column in the middle row — and the empty one balancing it on the right. */
const DECK_SIDE_WIDTH = 'clamp(80px, 22vw, 120px)';

/**
 * A playing card.
 *
 * Sizes come from clamp() rather than a measured window width, so cards scale
 * continuously instead of snapping at two breakpoints — and resizing no longer
 * re-renders the whole table. A playable card is a real <button>: it can be
 * reached with the keyboard and announces itself ("Асо пика").
 */
const CardComponent: React.FC<{
    card: Card;
    onClick?: () => void;
    isPlayable?: boolean;
    isSelected?: boolean;
    isSmall?: boolean;
    isLastDrawn?: boolean;
    /** A card in your hand: the only place a card arrives to be turned over. */
    inHand?: boolean;
    /** The card on the table that has just taken the trick. */
    isTaken?: boolean;
    /** Overrides the size step. The trump has to match the pile exactly. */
    width?: string;
}> = ({card, onClick, isPlayable = true, isSelected, isSmall, isLastDrawn = false, inHand = false, isTaken = false, width: fixedWidth}) => {
    const suit = SUIT_MAP[card.suit] || {symbol: '?', color: SUIT_COLOR.black};
    const displayRank = rankGlyph(card.rank);
    const name = cardName(card.rank, card.suit);

    const width = fixedWidth ?? (isSmall ? 'clamp(52px, 14vw, 98px)' : 'clamp(74px, 20vw, 104px)');
    // The face is a share of the card's own width — the same proportions as
    // a belot card — so a card is the same card on a phone as on a desk, only
    // smaller. Sized on the screen instead, the corner shrank faster than the
    // card did and a phone's hand read as a fainter deck.
    const cornerSize = `calc(${width} * 0.185)`;
    const pipSize = `calc(${width} * 0.34)`;
    const padding = `calc(${width} * 0.065)`;

    const interactive = isPlayable && !!onClick;

    /* A drawn card lands back up and is turned over in its place, as a dealt
       card is at the belot table — so the eye finds it wherever the sort put it.
       The turn belongs to the moment the card arrives, not to the card.
       isLastDrawn stays set on it until the next draw, and playing a card
       reorders the hand — React moves the remaining nodes, and re-inserting a
       node restarts any CSS animation on it. So it turns once, and drops the
       class when the animation reports itself done. */
    const [turning, setTurning] = useState(isLastDrawn);
    const turned = useRef(isLastDrawn);
    useEffect(() => {
        if (isLastDrawn && !turned.current) {
            turned.current = true;
            setTurning(true);
        }
    }, [isLastDrawn]);

    const className = [
        'pcard',
        interactive ? 'pcard--playable' : '',
        !isPlayable ? 'pcard--blocked' : '',
        isSelected ? 'pcard--selected' : '',
        isTaken ? 'pcard--taken' : '',
    ].filter(Boolean).join(' ');

    // Named, so another animation ending inside the card cannot cut this one short.
    const onAnimationEnd = (e: React.AnimationEvent) => {
        if (e.animationName === 'card-turn-over') setTurning(false);
    };

    const style: React.CSSProperties = {
        width,
        padding,
        aspectRatio: '71 / 103',
        color: suit.color,
    };

    const face = (
        <>
            <span className="pcard__corner" style={{alignSelf: 'flex-start', fontSize: cornerSize}}>
                <span>{displayRank}</span>
                <span>{suit.symbol}</span>
            </span>
            <CardCentre glyph={displayRank} symbol={suit.symbol} width={width} pipSize={pipSize} />
            <span
                className="pcard__corner"
                style={{alignSelf: 'flex-end', fontSize: cornerSize, transform: 'rotate(180deg)'}}
                aria-hidden="true"
            >
                <span>{displayRank}</span>
                <span>{suit.symbol}</span>
            </span>
        </>
    );

    // The card always sits in the same wrapper, so the turn coming and going
    // never re-mounts it — a button that lost focus, or a hover cut short.
    // Only a hand card has one: the trump and the table keep their own markup.
    const flip = (card: React.ReactNode) => !inHand ? card : (
        <span className={turning ? 'card-flip is-turning' : 'card-flip'} onAnimationEnd={onAnimationEnd}>
            {card}
            {turning && <span className="card-back card-flip__back" aria-hidden="true" />}
        </span>
    );

    if (!interactive) {
        return flip(
            <div className={className} style={style} role="img" aria-label={name}>
                {face}
            </div>
        );
    }

    return flip(
        <button
            type="button"
            className={className}
            style={style}
            onClick={onClick}
            aria-label={t('game.play', { card: name })}
        >
            {face}
        </button>
    );
};

/** Confirm / acknowledge dialog used across the table. */
const AppModal: React.FC<{
    title?: string;
    message?: string | React.ReactNode;
    onConfirm: () => void;
    onCancel?: () => void;
    confirmText?: string;
    cancelText?: string;
    /** The confirmation costs the game, so it is red rather than green. */
    isDestructive?: boolean;
}> = ({title, message, onConfirm, onCancel, confirmText = t('game.confirm'), cancelText = t('common.cancel'), isDestructive}) => (
    <Modal
        title={title}
        width="narrow"
        className="lobby sheet"
        onClose={onCancel}
        dismissOnScrim={false}
        actions={
            <>
                {onCancel && <Button variant="ghost" onClick={onCancel}>{cancelText}</Button>}
                <Button variant={isDestructive ? 'danger' : 'primary'} onClick={onConfirm}>{confirmText}</Button>
            </>
        }
    >
        {typeof message === 'string'
            ? <p className="sheet__text" style={{textAlign: 'center'}}>{message}</p>
            : message}
    </Modal>
);

/** End-of-deal scoreboard. Dismisses itself after 2s — no button to hunt for. */
const TrickResultPopup: React.FC<{
    trickResult: {
        winner: string; p1Name: string; p1Score: number; p2Name: string; p2Score: number;
        /** The game points the hand gave its winner: 1, 2 or 3. */
        gained: number;
    };
    /** Who is looking: the hand reads as won or lost from their side. */
    me: string;
    onDismiss: () => void;
}> = ({trickResult, me, onDismiss}) => {
    useEffect(() => {
        const timer = setTimeout(onDismiss, 2000);
        return () => clearTimeout(timer);
    }, [onDismiss]);
    const mine = trickResult.winner === me;

    return (
        <Modal title={t('santase.dealOver')} width="narrow" className="lobby sheet" dismissOnScrim={false}>
            <div style={{display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)'}}>
                {/* Whose hand it was, from your side of the table: your own on
                    the table's green with a gold trophy, theirs in red with a
                    flag — told by the words and the mark as well as the colour. */}
                <div className={`sheet__taker ${mine ? 'sheet__taker--won' : 'sheet__taker--lost'}`}>
                    <Icon name={mine ? 'trophy' : 'flag'} size={18}/>
                    <span className="truncate">
                        {mine ? t('santase.youTook') : t('santase.theyTook', { name: trickResult.winner })}
                    </span>
                    {trickResult.gained > 0 && (
                        <span className="sheet__gain tabular">{t('santase.gained', { n: trickResult.gained })}</span>
                    )}
                </div>

                <div>
                    {[
                        { name: trickResult.p1Name, points: trickResult.p1Score },
                        { name: trickResult.p2Name, points: trickResult.p2Score },
                    ].map((row) => (
                        <div key={row.name} className={`sheet__row ${row.name === me ? 'sheet__row--me' : ''}`}>
                            <span className="truncate">{playerName(row.name)}</span>
                            <span className="tabular sheet__row-points">{t('santase.pts', { n: row.points })}</span>
                        </div>
                    ))}
                </div>
            </div>
        </Modal>
    );
};

/**
 * Coarse layout breakpoints via matchMedia.
 *
 * The table used to keep the exact window width in state and re-render the
 * whole game on every resize/scroll-driven viewport change. Only two structural
 * decisions actually depend on width, so only those two booleans are tracked;
 * everything else scales with clamp() in CSS.
 */
const useLayout = () => {
    const query = (q: string) => typeof window !== 'undefined' && window.matchMedia(q).matches;

    const [layout, setLayout] = useState(() => ({
        isMobile: query('(max-width: 768px)'),
        isSmallMobile: query('(max-width: 480px)'),
    }));

    useEffect(() => {
        const mobile = window.matchMedia('(max-width: 768px)');
        const small = window.matchMedia('(max-width: 480px)');
        const sync = () => setLayout({isMobile: mobile.matches, isSmallMobile: small.matches});

        sync();
        mobile.addEventListener('change', sync);
        small.addEventListener('change', sync);
        return () => {
            mobile.removeEventListener('change', sync);
            small.removeEventListener('change', sync);
        };
    }, []);

    return layout;
};

/** How long a search goes on before the computer is offered instead. */
const BOT_OFFER_SECONDS = 15;

const SantaseGame: React.FC = () => {
    const navigate = useNavigate();
    const {user, logout, isGuest} = useAuthContext();
    const [gameState, setGameState] = useState<GameState | null>(null);
    const [isSearching, setIsSearching] = useState(false);
    // Opening the screen: asking whether a game is already under way.
    const [isResuming, setIsResuming] = useState(true);
    const [announcedSuit, setAnnouncedSuit] = useState<Suit | null>(null);
    const [confirmAction, setConfirmAction] = useState<null | {
        title: string;
        message: string;
        action: () => void;
        onCancel?: () => void;
        isDestructive?: boolean;
        confirmText?: string;
        cancelText?: string;
    }>(null);
    const [trickResult, setTrickResult] = useState<null | {
        winner: string;
        p1Name: string;
        p1Score: number;
        p2Name: string;
        p2Score: number;
        gained: number;
    }>(null);
    const [finalWinner, setFinalWinner] = useState<string | null>(null);
    // The game score as it stood before a hand ended, kept on the scoreboard
    // until that hand's result has been seen: the server sends the new score
    // with the last trick, and it showed through the pause on that trick
    // before the result that explains it.
    const [heldScore, setHeldScore] = useState<null | { first: number; second: number }>(null);
    const [activeBonuses, setActiveBonuses] = useState<{ id: number, val: number, isOpponent: boolean }[]>([]);
    const [soundOn, setSoundOnState] = useState(isSoundOn);
    const reactions = useReactionFeed();
    const toggleSound = () => {
        setSoundOn(!soundOn);
        setSoundOnState(!soundOn);
    };
    const [notifications, setNotifications] = useState<{ id: number, message: string }[]>([]);
    const {isMobile, isSmallMobile} = useLayout();
    const [isConnected, setIsConnected] = useState<boolean>(false);
    const [showProfile, setShowProfile] = useState<boolean>(false);
    const prevGameStateRef = useRef<GameState | null>(null);

    // Turn timer state
    const [turnTimeRemaining, setTurnTimeRemaining] = useState<number>(20);
    const [isInWarningPhase, setIsInWarningPhase] = useState<boolean>(false);
    const [showInactivityPopup, setShowInactivityPopup] = useState<boolean>(false);
    // Turns run out in this game, as this screen has counted them. The
    // server keeps the real count but sends it only with the next state, so
    // the card adds the one it has just reported; the larger of the two is
    // shown, and a new game starts again from nought.
    const [missedHere, setMissedHere] = useState<{ gameId: string | null; count: number }>({ gameId: null, count: 0 });
    const missedTurns = Math.max(
        gameState?.inactivityCount ?? 0,
        missedHere.gameId === (gameState?.gameId ?? null) ? missedHere.count : 0,
    );
    // Your time ran out and the game waits for Continue: the one buzz.
    useEffect(() => {
        if (showInactivityPopup) buzzTimeUp();
    }, [showInactivityPopup]);
    const turnTimerRef = useRef<NodeJS.Timeout | null>(null);
    // The countdown as the interval reads it. The interval decides what
    // happens at nought from this, not from inside a state update: React may
    // run an update function twice (it does on purpose in development), and a
    // server call made inside one went out twice.
    const turnTimeRemainingRef = useRef<number>(20);
    useEffect(() => {
        turnTimeRemainingRef.current = turnTimeRemaining;
    }, [turnTimeRemaining]);

    // One-time rank-up popup handling
    const rankPopupShownRef = useRef<boolean>(false); // prevents duplicate popups in a session
    const [showRankUpModal, setShowRankUpModal] = useState<boolean>(false);
    const [rankUpNewRank, setRankUpNewRank] = useState<Rank | null>(null);

    // Read the profile again once a game is over, and say so if that game
    // moved the player up a rank. The rank it compares against was recorded
    // by the lobby, from the profile it fetched to draw the cards.
    const refreshProfileAndCheckRank = async () => {
        // A guest has no rank to move.
        if (isGuest) return;
        try {
            const profile = await userService.getProfile();
            const current = rankIn(profile, 'SANTASE');
            const before = rankBefore('SANTASE');

            // No baseline means this browser never saw a rank before the game.
            // Nothing is known, so nothing is claimed: the modal congratulates a
            // promotion, and an unknown "before" cannot tell one from a first win.
            const promoted = before !== null
                && (RANK_PRIORITY[current] ?? 0) > (RANK_PRIORITY[before] ?? 0);

            if (promoted && !rankPopupShownRef.current) {
                rankPopupShownRef.current = true;
                setRankUpNewRank(current);
                setShowRankUpModal(true);
            }
            rememberRank('SANTASE', current);
        } catch (err) {
            console.error('Error fetching profile:', err);
        }
    };

    const stompClient = useRef<any>(null);
    const socketRef = useRef<any>(null);
    const gameIdRef = useRef<string | null>(null);
    const gameSubscriptionRef = useRef<any>(null);
    const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const isReconnectingRef = useRef<boolean>(false);
    const connectionCheckIntervalRef = useRef<NodeJS.Timeout | null>(null);
    const lastMessageTimeRef = useRef<number>(Date.now());
    const reconnectStartTimeRef = useRef<number | null>(null);
    const connectionLockRef = useRef<boolean>(false);
    const retryAttemptRef = useRef<number>(0);
    const connectionTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    const username = user?.username || t('game.player');
    const intro = useMatchIntro(gameState?.gameId, gameState?.starting);

    // The cut and the deal of each new hand, and the two cards drawn after
    // every trick, played out on the table. While a deal is shown, its cards
    // are on the table only as far as it has got.
    const dealt = useSantaseDeal(gameState, !!trickResult, username);
    const dealing = dealt.shown !== null;
    const drawHeld = useDrawFlights(gameState, dealing, username);
    const lastDealingRef = useRef<boolean>(false);

    // Track turn start time for persistence across refreshes
    const lastTurnStateRef = useRef<boolean | null>(null);

    // Session storage keys for timer persistence
    const TURN_START_KEY = 'santase_turn_start';
    const GAME_ID_KEY = 'santase_timer_game_id';

    // Helper to get turn start time from sessionStorage
    const getTurnStartTime = (): number | null => {
        try {
            const stored = sessionStorage.getItem(TURN_START_KEY);
            const storedGameId = sessionStorage.getItem(GAME_ID_KEY);
            // Only use stored time if it's for the same game
            if (stored && storedGameId === gameState?.gameId) {
                return parseInt(stored, 10);
            }
        } catch (e) {
            console.warn('Could not access sessionStorage', e);
        }
        return null;
    };

    // Helper to save turn start time to sessionStorage
    const saveTurnStartTime = (time: number) => {
        try {
            sessionStorage.setItem(TURN_START_KEY, time.toString());
            if (gameState?.gameId) {
                sessionStorage.setItem(GAME_ID_KEY, gameState.gameId);
            }
        } catch (e) {
            console.warn('Could not access sessionStorage', e);
        }
    };

    // Helper to clear turn timer from sessionStorage
    const clearTurnStartTime = () => {
        try {
            sessionStorage.removeItem(TURN_START_KEY);
        } catch (e) {
            console.warn('Could not access sessionStorage', e);
        }
    };


    // Helper function to reset turn timer to initial state
    const resetTurnTimer = () => {
        const now = Date.now();
        setTurnTimeRemaining(20);
        setIsInWarningPhase(false);
        setShowInactivityPopup(false);
        saveTurnStartTime(now);
    };

    // Handle inactivity - called when 20 seconds end
    const handleInactivityTimeout = async () => {
        try {
            await gameService.inactivity();
            const gameId = gameState?.gameId ?? null;
            setMissedHere((was) => ({
                gameId,
                count: Math.max(was.gameId === gameId ? was.count : 0, gameState?.inactivityCount ?? 0) + 1,
            }));
            // Success - show popup for Continue with 10 second countdown
            // Don't increment count yet - it will be incremented when user clicks Continue
            setIsInWarningPhase(true);
            setShowInactivityPopup(true);
            setTurnTimeRemaining(10);
            saveTurnStartTime(Date.now());
        } catch (error: any) {
            // Check if it's a 400 error indicating too many inactivity extensions
            if (error.response?.status === 400) {
                // Player has used all extensions - surrender immediately and go to main screen
                handleInactivitySurrender();
            } else {
                console.error('Error handling inactivity:', error);
            }
        }
    };

    // Handle Continue button click - call extend-time endpoint and reset to 20 seconds
    const handleInactivityContinue = async () => {
        try {
            await gameService.extendTime();
            resetTurnTimer();
        } catch (error: any) {
            // If extend-time fails (e.g., no extensions left), surrender
            if (error.response?.status === 400) {
                handleInactivitySurrender();
            } else {
                console.error('Error extending time:', error);
            }
        }
    };

    // Handle surrender from inactivity - go directly to main screen without any popup
    const handleInactivitySurrender = async () => {
        setShowInactivityPopup(false);
        setIsInWarningPhase(false);
        clearTurnStartTime();

        try {
            await gameService.surrender();
            
            // Clean up connection and go directly to main screen
            try {
                if (gameSubscriptionRef.current) {
                    gameSubscriptionRef.current.unsubscribe();
                    gameSubscriptionRef.current = null;
                }
            } catch (e) { /* ignore */ }
            try {
                if (stompClient.current) {
                    stompClient.current.disconnect();
                }
            } catch (e) { /* ignore */ }
            try {
                if (socketRef.current) {
                    socketRef.current.close();
                }
            } catch (e) { /* ignore */ }

            // Clear refs and local flags
            gameIdRef.current = null;
            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
                reconnectTimeoutRef.current = null;
            }
            if (connectionTimeoutRef.current) {
                clearTimeout(connectionTimeoutRef.current);
                connectionTimeoutRef.current = null;
            }
            if (connectionCheckIntervalRef.current) {
                clearInterval(connectionCheckIntervalRef.current);
                connectionCheckIntervalRef.current = null;
            }
            connectionLockRef.current = false;
            isReconnectingRef.current = false;
            setIsConnected(false);

            // Go directly to main screen without showing winner popup
            setGameState(null);
            setFinalWinner(null);
            setTrickResult(null);

            // Refresh profile (loss will be recorded)
            await refreshProfileAndCheckRank();
        } catch (error) {
            console.error('Error surrendering:', error);
            // Fallback - still try to go to main screen
            setGameState(null);
            setFinalWinner(null);
        }
    };

    // Track when trickResult was previously shown (to detect when it clears = new trick starting)
    const lastTrickResultRef = useRef<boolean>(false);
    // Track when player had a played card (to detect when new trick starts after winning)
    const lastHadPlayedCardRef = useRef<boolean>(false);

    // Turn timer effect - manages countdown for player's turn
    useEffect(() => {
        // Clear any existing timer
        if (turnTimerRef.current) {
            clearInterval(turnTimerRef.current);
            turnTimerRef.current = null;
        }

        // Only run timer when: game exists, it's player's turn, no winner yet, not showing trick result, connected
        // AND player hasn't already played a card (waiting for trick resolution)
        const hasPlayedCard = gameState?.playedCard != null;
        const shouldRunTimer = gameState && 
            gameState.isOnTurn && 
            !gameState.winnerUsername && 
            !trickResult && 
            isConnected &&
            !finalWinner &&
            !hasPlayedCard &&
            !dealing &&
            // The last trick's cards are out: the deal is over, nothing is
            // left to play, and its result is on its way.
            gameState.deck.length > 0;

        // Detect turn/trick changes BEFORE checking shouldRunTimer
        // This ensures we catch the transition when timer should restart
        const turnJustStarted = lastTurnStateRef.current === false && gameState?.isOnTurn;
        const isFirstLoad = lastTurnStateRef.current === null && gameState?.isOnTurn;
        // Also reset timer when trick result was just cleared (new trick starting, same player's turn)
        const trickJustCleared = lastTrickResultRef.current === true && !trickResult && gameState?.isOnTurn && !hasPlayedCard;
        // Reset timer when played card was cleared (new trick starting after player won)
        const cardJustCleared = lastHadPlayedCardRef.current === true && !hasPlayedCard && gameState?.isOnTurn;
        // The deal has been played out: the leader's time starts now.
        const dealJustDone = lastDealingRef.current && !dealing && gameState?.isOnTurn;
        lastDealingRef.current = dealing;

        if (!shouldRunTimer) {
            // Track if trickResult is currently showing
            if (trickResult) {
                lastTrickResultRef.current = true;
            }
            // Track if player has a played card
            if (hasPlayedCard) {
                lastHadPlayedCardRef.current = true;
            }
            // Hide inactivity popup when player plays a card
            if (hasPlayedCard && showInactivityPopup) {
                setShowInactivityPopup(false);
            }
            // Reset timer state when not player's turn or game ended
            if (!gameState?.isOnTurn || gameState?.winnerUsername || finalWinner) {
                setTurnTimeRemaining(20);
                setIsInWarningPhase(false);
                setShowInactivityPopup(false);
                // Clear turn start time when it's not player's turn (so next turn starts fresh)
                if (!gameState?.isOnTurn && lastTurnStateRef.current === true) {
                    clearTurnStartTime();
                }
                lastTurnStateRef.current = gameState?.isOnTurn ?? null;
                if (gameState?.winnerUsername || finalWinner) {
                    clearTurnStartTime();
                }
            }
            return;
        }

        if (turnJustStarted || trickJustCleared || cardJustCleared || dealJustDone) {
            // Turn just changed, new trick started, or server refreshed time (after announce/closeDeck/replaceCard)
            // Use server's nextMoveTimeInSeconds if available, otherwise default to 20
            const serverTime = gameState.nextMoveTimeInSeconds;
            if (serverTime !== undefined && serverTime > 0) {
                const phase = phaseOfServerTime(serverTime);
                setTurnTimeRemaining(phase.seconds);
                setIsInWarningPhase(phase.warning);
                setShowInactivityPopup(phase.warning);
            } else {
                setTurnTimeRemaining(20);
                setIsInWarningPhase(false);
                setShowInactivityPopup(false);
            }
            const now = Date.now();
            saveTurnStartTime(now);
            lastTrickResultRef.current = false;
            lastHadPlayedCardRef.current = false;
        } else if (isFirstLoad) {
            // First load (page refresh or initial load) - use server's nextMoveTimeInSeconds
            const serverTime = gameState.nextMoveTimeInSeconds;
            if (serverTime !== undefined && serverTime > 0) {
                const phase = phaseOfServerTime(serverTime);
                setTurnTimeRemaining(phase.seconds);
                setIsInWarningPhase(phase.warning);
                setShowInactivityPopup(phase.warning);
                saveTurnStartTime(Date.now());
            } else {
                // Fallback to persisted time
                const persistedStartTime = getTurnStartTime();
                if (persistedStartTime) {
                    const elapsed = Math.floor((Date.now() - persistedStartTime) / 1000);
                    const remaining = Math.max(0, 20 - elapsed);
                    
                    if (remaining <= 0) {
                        setTurnTimeRemaining(0);
                        handleInactivityTimeout();
                    } else {
                        setTurnTimeRemaining(remaining);
                    }
                    setIsInWarningPhase(false);
                    setShowInactivityPopup(false);
                } else {
                    const now = Date.now();
                    setTurnTimeRemaining(20);
                    setIsInWarningPhase(false);
                    setShowInactivityPopup(false);
                    saveTurnStartTime(now);
                }
            }
        }
        
        lastTurnStateRef.current = gameState.isOnTurn;
        lastHadPlayedCardRef.current = hasPlayedCard;

        // Start the countdown interval. Reaching nought calls the server, so it
        // is decided here and runs once — never inside a state update, which
        // React may run twice: the doubled timeout report it caused let the
        // server surrender a player who had pressed Continue.
        turnTimerRef.current = setInterval(() => {
            const remaining = turnTimeRemainingRef.current;
            if (remaining <= 1) {
                clearInterval(turnTimerRef.current!);
                turnTimerRef.current = null;
                turnTimeRemainingRef.current = 0;
                setTurnTimeRemaining(0);
                if (!isInWarningPhase) {
                    // Main phase ended - call inactivity endpoint
                    handleInactivityTimeout();
                } else {
                    // Warning phase ended - auto surrender
                    handleInactivitySurrender();
                }
                return;
            }
            turnTimeRemainingRef.current = remaining - 1;
            setTurnTimeRemaining(remaining - 1);
        }, 1000);

        return () => {
            if (turnTimerRef.current) {
                clearInterval(turnTimerRef.current);
                turnTimerRef.current = null;
            }
        };
    }, [gameState?.isOnTurn, gameState?.winnerUsername, gameState?.playedCard, gameState?.nextMoveTimeInSeconds, trickResult, isConnected, finalWinner, isInWarningPhase, dealing]);

    // Auto-reconnect on mount if we have an active game
    useEffect(() => {
        // Check if we have a game state but no active connection
        if (gameState && gameIdRef.current && (!stompClient.current || !stompClient.current.connected)) {
            if (!isReconnectingRef.current && !connectionLockRef.current) {
                isReconnectingRef.current = true;
                connectWebSocket(true);
            }
        }
    }, [gameState]);

    // Retry reconnection with exponential backoff
    const attemptReconnect = () => {
        // Clear any existing timeout
        if (reconnectTimeoutRef.current) {
            clearTimeout(reconnectTimeoutRef.current);
            reconnectTimeoutRef.current = null;
        }

        if (!gameIdRef.current) {
            isReconnectingRef.current = false;
            retryAttemptRef.current = 0;
            return;
        }

        // Check both React state and actual STOMP connection state
        const stompConnected = stompClient.current && stompClient.current.connected;
        if (isConnected && stompConnected) {
            isReconnectingRef.current = false;
            retryAttemptRef.current = 0;
            return;
        }

        if (connectionLockRef.current) {
            // Schedule retry after current attempt completes
            const delay = 2000; // Max 10 seconds
            reconnectTimeoutRef.current = setTimeout(() => {
                attemptReconnect();
            }, delay);
            return;
        }

        // Calculate delay with exponential backoff (2s, 4s, 8s, max 10s)
        const delay = 2000;

        reconnectTimeoutRef.current = setTimeout(() => {
            if (!gameIdRef.current || isConnected) {
                // Game ended or connection restored
                isReconnectingRef.current = false;
                retryAttemptRef.current = 0;
                return;
            }

            // Increment retry counter before attempting connection
            retryAttemptRef.current++;
            isReconnectingRef.current = true;
            reconnectStartTimeRef.current = Date.now();
            connectWebSocket(true);

            // After connectWebSocket completes (success or failure), 
            // onError/onClose handlers will call attemptReconnect() again if needed
        }, delay);
    };

    // Auto-reconnect when connection is lost during active game
    useEffect(() => {
        if (!isConnected && gameState && gameIdRef.current) {
            // Only start reconnection if not already reconnecting
            if (!isReconnectingRef.current) {
                isReconnectingRef.current = true;
                reconnectStartTimeRef.current = Date.now();
                retryAttemptRef.current = 0;
                attemptReconnect();
            }
        } else if (isConnected) {
            // Connection restored, reset retry counter
            retryAttemptRef.current = 0;
        }
    }, [isConnected, gameState]);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
            }
            if (connectionTimeoutRef.current) {
                clearTimeout(connectionTimeoutRef.current);
            }
            if (connectionCheckIntervalRef.current) {
                clearInterval(connectionCheckIntervalRef.current);
            }
            if (gameSubscriptionRef.current) {
                gameSubscriptionRef.current.unsubscribe();
            }
            if (stompClient.current) {
                try {
                    stompClient.current.disconnect();
                } catch (e) {
                    console.error('Error disconnecting on unmount:', e);
                }
            }
        };
    }, []);

    // Handle leaving the game
    const handleLeaveGame = () => {
        setConfirmAction({
            title: t('game.leaveTitle'),
            message: t('game.leaveText'),
            isDestructive: true,
            confirmText: t('game.leave'),
            cancelText: t('game.stay'),
            action: async () => {
                try {
                    await gameService.surrender();

                    try {
                        if (gameSubscriptionRef.current) {
                            gameSubscriptionRef.current.unsubscribe();
                            gameSubscriptionRef.current = null;
                        }
                    } catch (e) {
                        // ignore
                    }
                    try { if (stompClient.current) stompClient.current.disconnect(); } catch (e) {}
                    try { if (socketRef.current) socketRef.current.close(); } catch (e) {}
                    gameIdRef.current = null;
                    if (reconnectTimeoutRef.current) { clearTimeout(reconnectTimeoutRef.current); reconnectTimeoutRef.current = null; }
                    if (connectionTimeoutRef.current) { clearTimeout(connectionTimeoutRef.current); connectionTimeoutRef.current = null; }
                    if (connectionCheckIntervalRef.current) { clearInterval(connectionCheckIntervalRef.current); connectionCheckIntervalRef.current = null; }
                    connectionLockRef.current = false;
                    isReconnectingRef.current = false;
                    setIsConnected(false);
                    setGameState(null);
                    setFinalWinner(null);

                    // Refresh profile after finishing
                    await refreshProfileAndCheckRank();
                } catch (e) {
                    console.error(e);
                }
                setConfirmAction(null);
            },
            onCancel: () => {
                setConfirmAction(null);
            }
        });
    };

    useEffect(() => {
        if (!gameState) return;
        const newBubbles: { id: number, val: number, isOpponent: boolean }[] = [];

        if (gameState.bonus && gameState.bonus > 0) {
            newBubbles.push({id: Date.now(), val: gameState.bonus, isOpponent: false});
        }
        if (gameState.opponentPlayerBonus && gameState.opponentPlayerBonus > 0) {
            newBubbles.push({id: Date.now() + 1, val: gameState.opponentPlayerBonus, isOpponent: true});
        }

        if (newBubbles.length > 0) {
            // Said as it is shown: "двайсет" or "четирсет", once per call.
            newBubbles.forEach((bubble) => playSound(bubble.val === 40 ? 'forty' : 'twenty'));
            setActiveBonuses(prev => [...prev, ...newBubbles]);
            setTimeout(() => {
                setActiveBonuses(prev => prev.filter(b => !newBubbles.find(nb => nb.id === b.id)));
            }, 2500);
        }
    }, [gameState?.bonus, gameState?.opponentPlayerBonus]);

    const [isUiLocked, setIsUiLocked] = useState(false);

    /* A new game deals a new table.

       announcedSuit is the one that carried over. It is cleared when a deal
       finishes, but a game also ends on a surrender, on an inactivity loss, or
       on the deal that wins it — and each of those three exit paths clears its
       own set of state. The component never unmounts between games, so the
       King or Queen you announced kept its gold ring on a card in the next
       game's hand. Keyed on the id of the game being played: however the last
       one ended, the next starts clean.

       finalWinner is deliberately not here — it is what the result dialog is
       showing when the game ends, and the exit paths own it. */
    useEffect(() => {
        setAnnouncedSuit(null);
        setTrickResult(null);
        setIsUiLocked(false);
        // Not the time-up card: the turn timer, which runs before this, puts
        // it up on a reload in the last seconds of a turn, and clearing it
        // here hid it while its count ran on to a surrender. Every way a game
        // ends takes the card down already.
    }, [gameState?.gameId]);

    /* A new deal forgets the last deal's 20 or 40. It was cleared when a trick
       was taken, but announcing and then saying 66 ends the deal with no trick
       after it: the suit carried over, ringed a king or queen of it in the new
       hand, and kept a new 20 or 40 in that suit from being announced. */
    useEffect(() => {
        setAnnouncedSuit(null);
    }, [gameState?.dealNumber]);

    const messageQueue = useRef<GameState[]>([]);
    const isProcessingQueue = useRef(false);

    const processNextMessage = async () => {
        if (isProcessingQueue.current || messageQueue.current.length === 0) return;
        isProcessingQueue.current = true;
        const nextState = messageQueue.current.shift()!;
        const prevState = prevGameStateRef.current;
        const isTrickFinished = (nextState.playedCard && nextState.opponentPlayedCard)
            || (nextState.remainingCardsCount === 24 && !nextState.playedCard && !nextState.opponentPlayedCard);

        // Detect card replacement - when trump card changes but remainingCardsCount stays same
        if (prevState && prevState.trumpCard && nextState.trumpCard &&
            prevState.trumpCard.id !== nextState.trumpCard.id &&
            prevState.remainingCardsCount === nextState.remainingCardsCount &&
            prevState.remainingCardsCount < 12 && prevState.remainingCardsCount > 2) {
            // Card was replaced - determine who replaced it
            // The nine slid out from under the deck and the trump slid into the hand:
            // two slides, a beat apart (the same gap stops them being heard as one).
            playDealSound();
            setTimeout(playDealSound, 220);
            const replacedBy = nextState.isOnTurn ? username : (nextState.firstPlayerUsername === username ? nextState.secondPlayerUsername : nextState.firstPlayerUsername);
            const notificationId = Date.now();
            setNotifications(prev => [...prev, {id: notificationId, message: t('santase.replaced', { name: replacedBy })}]);
            setTimeout(() => {
                setNotifications(prev => prev.filter(n => n.id !== notificationId));
            }, 3000);
        }

        // A card put on the table, by either player: the one that was not
        // there before. Not on the first state, which is a table being opened.
        if (prevState) {
            const mineNew = nextState.playedCard && nextState.playedCard.id !== prevState.playedCard?.id;
            const theirsNew = nextState.opponentPlayedCard && nextState.opponentPlayedCard.id !== prevState.opponentPlayedCard?.id;
            if (mineNew || theirsNew) playCardSound();
        }

        // A new deal is shuffled as its deck is spread for the cut: see useSantaseDeal.

        // Detect deck closing - isClosed changed from false to true
        if (prevState && !prevState.isClosed && nextState.isClosed) {
            // Deck was closed - determine who closed it
            const closedBy = nextState.isOnTurn ? username : (nextState.firstPlayerUsername === username ? nextState.secondPlayerUsername : nextState.firstPlayerUsername);
            const notificationId = Date.now();
            setNotifications(prev => [...prev, {id: notificationId, message: t('santase.closed', { name: closedBy })}]);
            playSound('closed');
            setTimeout(() => {
                setNotifications(prev => prev.filter(n => n.id !== notificationId));
            }, 3000);
        }

        if (prevState && nextState.trickWinnerUsername
            && (nextState.firstPlayerResult !== prevState.firstPlayerResult
                || nextState.secondPlayerResult !== prevState.secondPlayerResult)) {
            setHeldScore({ first: prevState.firstPlayerResult, second: prevState.secondPlayerResult });
        }

        // The deal's result comes with the last trick's two cards still in it:
        // the same trick, already held. Held again, it kept the result back a
        // further moment and showed a clock for a move nobody could make.
        const sameTrick = !!prevState && !!nextState.playedCard && !!nextState.opponentPlayedCard
            && prevState.playedCard?.id === nextState.playedCard.id
            && prevState.opponentPlayedCard?.id === nextState.opponentPlayedCard.id;

        if (isTrickFinished && !sameTrick) {
            setGameState(nextState);
            setIsUiLocked(true);
            await new Promise(resolve => setTimeout(resolve, 1500));
            // The trick is taken as its two cards leave the table: heard then,
            // for a trick both cards of which were played while this was open.
            if (prevState && nextState.playedCard && nextState.opponentPlayedCard) playTrickTakenSound();
            setIsUiLocked(false);
            setAnnouncedSuit(null); // Fix for reset highlight
        } else {
            setGameState(nextState);
        }

        prevGameStateRef.current = nextState;

        if (nextState.trickWinnerUsername) {
            // What the hand added to the game: the winner's result now, less
            // what it was before the hand ended.
            const winnerIsFirst = nextState.trickWinnerUsername === nextState.firstPlayerUsername;
            const before = prevState
                ? (winnerIsFirst ? prevState.firstPlayerResult : prevState.secondPlayerResult)
                : undefined;
            const after = winnerIsFirst ? nextState.firstPlayerResult : nextState.secondPlayerResult;
            setTrickResult({
                winner: nextState.trickWinnerUsername,
                p1Name: nextState.firstPlayerUsername,
                p1Score: nextState.trickFirstPlayerScore || 0,
                p2Name: nextState.secondPlayerUsername,
                p2Score: nextState.trickSecondPlayerScore || 0,
                gained: before === undefined ? 0 : Math.max(0, after - before),
            });
        }
        if (nextState.winnerUsername) setFinalWinner(nextState.winnerUsername);

        isProcessingQueue.current = false;
        processNextMessage();
    };

    const handleGameUpdate = (newState: GameState) => {
        // Update last message time
        lastMessageTimeRef.current = Date.now();

        // Store gameId when we receive game state
        if (newState.gameId && !gameIdRef.current) {
            gameIdRef.current = newState.gameId;
        }
        // Initialize prevGameStateRef on first game state
        if (!prevGameStateRef.current && newState) {
            prevGameStateRef.current = newState;
        }
        messageQueue.current.push(newState);
        processNextMessage();
    };

    const SUIT_COLOR_GROUP: Record<Suit, 'BLACK' | 'RED'> = {
        SPADES: 'BLACK',
        CLUBS: 'BLACK',
        HEARTS: 'RED',
        DIAMONDS: 'RED'
    };

    /**
     * The order the suits in a hand are laid out in: colours alternating as
     * far as the hand allows, and the trump at an edge - first if it can be.
     *
     * Every order of the suits held is tried (four suits are 24 orders) and
     * the one with fewest same-colour neighbours kept. Built one suit at a
     * time instead, a hand of hearts, spades and clubs came out ♥ ♠ ♣, the
     * two black suits side by side, when ♠ ♥ ♣ alternates.
     */
    const buildSuitOrderForHand = (
        cards: Card[],
        trump: Suit
    ): Suit[] => {
        const base: Suit[] = ['HEARTS', 'SPADES', 'DIAMONDS', 'CLUBS'];
        const present = base.filter(s => cards.some(c => c.suit === s));

        const orders: Suit[][] = [];
        const permute = (rest: Suit[], built: Suit[]) => {
            if (rest.length === 0) {
                orders.push(built);
                return;
            }
            rest.forEach((s, i) => permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...built, s]));
        };
        permute(present, []);

        const sameColourNeighbours = (order: Suit[]) =>
            order.slice(1).filter((s, i) => SUIT_COLOR_GROUP[s] === SUIT_COLOR_GROUP[order[i]]).length;
        // The trump first is best, last is allowed, anywhere else is not.
        const trumpPlace = (order: Suit[]) => {
            if (!order.includes(trump) || order[0] === trump) return 0;
            return order[order.length - 1] === trump ? 1 : 2;
        };

        // Fewest same-colour neighbours, then the trump first; the first
        // found wins what is left of a tie, so the layout does not wander.
        let best: Suit[] | null = null;
        for (const order of orders) {
            if (trumpPlace(order) === 2) continue;
            const better = best === null
                || sameColourNeighbours(order) < sameColourNeighbours(best)
                || (sameColourNeighbours(order) === sameColourNeighbours(best)
                    && trumpPlace(order) < trumpPlace(best));
            if (better) best = order;
        }
        return best ?? present;
    };

    const getSortedCards = (cards: Card[]) => {
        if (!gameState?.trumpCard) return cards;

        const trumpSuit = gameState.trumpCard.suit;
        const suitOrder = buildSuitOrderForHand(cards, trumpSuit);

        return [...cards].sort((a, b) => {
            if (a.suit !== b.suit) {
                return suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit);
            }
            return RANK_ORDER[a.rank] - RANK_ORDER[b.rank];
        });
    };

    /**
     * @param ask what to ask for once the socket is up, in place of a search:
     *            a game against the computer, announced on the same topic.
     */
    const connectWebSocket = async (isReconnect: boolean = false, resumeOnly: boolean = false,
                                    ask?: () => Promise<unknown>) => {
        // Prevent multiple simultaneous connection attempts
        if (connectionLockRef.current) {
            return;
        }

        // Set connection lock
        connectionLockRef.current = true;
        setIsConnected(false);

        // The access token, sent in the CONNECT frame below and never in the
        // URL, where it would be written to the access logs. Renewed first if
        // it is nearly out: the socket presents it once and then holds the
        // connection for as long as it lasts.
        const sockToken = await socketToken();
        if (!sockToken) {
            connectionLockRef.current = false;
            setIsConnected(false);
            return;
        }

        // Leaving the game while the token was being renewed released the lock;
        // building the socket now would leave one nobody closes.
        if (!connectionLockRef.current) {
            return;
        }

        // Clean up old connection before creating new one
        const cleanupOldConnection = () => {
            // Clear old subscription
            if (gameSubscriptionRef.current) {
                try {
                    gameSubscriptionRef.current.unsubscribe();
                } catch (e) {
                    // Error unsubscribing old subscription
                }
                gameSubscriptionRef.current = null;
            }

            // Disconnect old STOMP client
            if (stompClient.current) {
                try {
                    if (stompClient.current.connected) {
                        stompClient.current.disconnect();
                    }
                } catch (e) {
                    // Error disconnecting old STOMP client
                }
                stompClient.current = null;
            }

            // Close old socket
            if (socketRef.current) {
                try {
                    socketRef.current.close();
                } catch (e) {
                    // Error closing old socket
                }
                socketRef.current = null;
            }

            // Clear intervals and timeouts
            if (connectionCheckIntervalRef.current) {
                clearInterval(connectionCheckIntervalRef.current);
                connectionCheckIntervalRef.current = null;
            }
            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
                reconnectTimeoutRef.current = null;
            }
            if (connectionTimeoutRef.current) {
                clearTimeout(connectionTimeoutRef.current);
                connectionTimeoutRef.current = null;
            }
        };

        cleanupOldConnection();

        // Clear any existing connection timeout
        if (connectionTimeoutRef.current) {
            clearTimeout(connectionTimeoutRef.current);
            connectionTimeoutRef.current = null;
        }

        const socket = new SockJS(API_BASE_URL + '/ws-game');
        socketRef.current = socket;
        const client = Stomp.over(socket);

        // Disable STOMP auto-reconnect to avoid conflicts with manual reconnection
        client.reconnect_delay = 0;
        // The default prints every frame to the console - the sign-in frame
        // with the token in it, and every card dealt.
        client.debug = () => undefined;

        // Set a timeout to detect failed connection attempts
        // If connection doesn't succeed within 3 seconds, treat it as failure
        connectionTimeoutRef.current = setTimeout(() => {
            if (!isConnected && connectionLockRef.current) {
                connectionLockRef.current = false;
                
                // If we have an active game, trigger retry
                if (gameIdRef.current && isReconnectingRef.current) {
                    attemptReconnect();
                } else if (!gameIdRef.current) {
                    // If no active game (searching), reset searching state
                    setIsSearching(false);
                    setIsResuming(false);
                }
            }
        }, 3000);

        // Handle socket close events for reconnection
        socket.onclose = (event: CloseEvent) => {
            setIsConnected(false);
            connectionLockRef.current = false;

            // Clear connection timeout
            if (connectionTimeoutRef.current) {
                clearTimeout(connectionTimeoutRef.current);
                connectionTimeoutRef.current = null;
            }

            // Stop connection monitoring
            if (connectionCheckIntervalRef.current) {
                clearInterval(connectionCheckIntervalRef.current);
                connectionCheckIntervalRef.current = null;
            }

            // If we're searching and connection closed, stop searching
            if (!isReconnect && !gameIdRef.current) {
                setIsSearching(false);
            }

            // Only attempt reconnect if we have an active game
            // Reconnect even if wasClean is true (backend might have restarted)
            if (gameIdRef.current) {
                // Ensure we're in reconnecting state
                if (!isReconnectingRef.current) {
                    isReconnectingRef.current = true;
                    reconnectStartTimeRef.current = Date.now();
                    retryAttemptRef.current = 0;
                } else {
                    // Already reconnecting, but connection failed, so retry with current attempt count
                    // Don't reset retryAttemptRef - keep it so exponential backoff continues
                }
                // Always call attemptReconnect to schedule the next retry
                attemptReconnect();
            }
        };

        // Handle socket error events
        socket.onerror = (error: Event) => {
            console.error('WebSocket error:', error);
        };

        stompClient.current = client;

        const onConnect = () => {
            setIsConnected(true);
            subscribeReactions(client, username);
            connectionLockRef.current = false;
            isReconnectingRef.current = false;
            reconnectStartTimeRef.current = null;
            retryAttemptRef.current = 0; // Reset retry counter on successful connection
            lastMessageTimeRef.current = Date.now();

            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
                reconnectTimeoutRef.current = null;
            }

            if (connectionTimeoutRef.current) {
                clearTimeout(connectionTimeoutRef.current);
                connectionTimeoutRef.current = null;
            }

            // Start connection monitoring
            if (connectionCheckIntervalRef.current) {
                clearInterval(connectionCheckIntervalRef.current);
            }
            connectionCheckIntervalRef.current = setInterval(() => {
                // Only monitor if we have an active game
                if (!gameIdRef.current) {
                    return;
                }

                // Check STOMP connection status
                const stompConnected = stompClient.current && stompClient.current.connected;

                // Only trigger reconnection if STOMP is actually disconnected AND we're not already reconnecting
                // Don't rely on timeSinceLastMessage - games can have quiet periods without messages
                if (!isReconnectingRef.current && !stompConnected) {
                    // STOMP reports disconnected - definitely need to reconnect
                    setIsConnected(false);
                    isReconnectingRef.current = true;
                    reconnectStartTimeRef.current = Date.now();
                    retryAttemptRef.current = 0;
                    attemptReconnect();
                } else if (isReconnectingRef.current && reconnectStartTimeRef.current) {
                    // If we've been trying to reconnect for more than 60 seconds, reset the flag and try again
                    const reconnectDuration = Date.now() - reconnectStartTimeRef.current;
                    if (reconnectDuration > 60000) {
                        isReconnectingRef.current = false;
                        reconnectStartTimeRef.current = null;
                        retryAttemptRef.current = 0;
                        // Will be picked up by next interval check if still disconnected
                    }
                }
            }, 10000); // Check every 10 seconds

            // If we have an active game, reconnect to it (use gameIdRef instead of gameState in case state was lost)
            if (gameIdRef.current) {
                // Unsubscribe from old subscription if exists
                if (gameSubscriptionRef.current) {
                    try {
                        gameSubscriptionRef.current.unsubscribe();
                    } catch (e) {
                        // Error unsubscribing (expected if already unsubscribed)
                    }
                }
                // Resubscribe to game updates
                gameSubscriptionRef.current = client.subscribe(
                    `/topic/game/${gameIdRef.current}/${username}`,
                    (m: any) => {
                        lastMessageTimeRef.current = Date.now();
                        handleGameUpdate(JSON.parse(m.body));
                    }
                );
                // Get current state
                gameService.getInitialState().then(res => {
                    if (res.data) {
                        lastMessageTimeRef.current = Date.now();
                        handleGameUpdate(res.data);
                    }
                }).catch(err => {
                    console.error('Failed to get initial state on reconnect:', err);
                });
            } else if (!isReconnect) {
                // Only subscribe to game search if not reconnecting and no active game
                client.subscribe(`/topic/game/${username}`, (msg: any) => {
                    lastMessageTimeRef.current = Date.now();
                    const data = JSON.parse(msg.body);
                    if (data.status === 'GAME_STARTED') {
                        setIsSearching(false);
                        gameIdRef.current = data.gameId;
                        gameSubscriptionRef.current = client.subscribe(
                            `/topic/game/${data.gameId}/${username}`,
                            (m: any) => {
                                lastMessageTimeRef.current = Date.now();
                                handleGameUpdate(JSON.parse(m.body));
                            }
                        );
                        gameService.getInitialState().then(res => {
                            if (res.data) {
                                lastMessageTimeRef.current = Date.now();
                                handleGameUpdate(res.data);
                            }
                        });
                    }
                });
                // Opening the screen: a game already under way is joined at
                // once — its id comes on the search topic above — and only a
                // player in none is offered a search. Nobody is queued by it.
                if (resumeOnly) {
                    const offerSearch = () => {
                        try { client.disconnect(); } catch { /* already gone */ }
                        try { socket.close(); } catch { /* already gone */ }
                        stompClient.current = null;
                        socketRef.current = null;
                        if (connectionCheckIntervalRef.current) {
                            clearInterval(connectionCheckIntervalRef.current);
                            connectionCheckIntervalRef.current = null;
                        }
                        setIsResuming(false);
                    };
                    gameService.getActiveGame()
                        .then((response) => { if (response.status === 204) offerSearch(); })
                        .catch(offerSearch);
                    return;
                }
                (ask ?? gameService.searchGame)().catch((error: any) => {
                    setIsSearching(false);
                    // A 404 here is the server saying сантасе is not on offer —
                    // switched off, or not for this account. The lobby explains
                    // it; anything else is an ordinary failure to search.
                    if (error?.response?.status === 404) {
                        noteUnavailable('SANTASE');
                        navigate('/', { replace: true });
                    }
                });
            }
        };

        const onError = (error: any) => {
            console.error('WebSocket connection error:', error);
            setIsConnected(false);
            setIsResuming(false);
            connectionLockRef.current = false;

            // Clear connection timeout
            if (connectionTimeoutRef.current) {
                clearTimeout(connectionTimeoutRef.current);
                connectionTimeoutRef.current = null;
            }

            // If we're searching and connection failed, stop searching
            if (!isReconnect && !gameIdRef.current) {
                setIsSearching(false);
            }

            // Attempt to reconnect if we have an active game (use gameIdRef to avoid closure issues)
            if (gameIdRef.current) {
                if (!isReconnectingRef.current) {
                    isReconnectingRef.current = true;
                    reconnectStartTimeRef.current = Date.now();
                    retryAttemptRef.current = 0;
                    attemptReconnect();
                } else {
                    // Already reconnecting, but connection failed, so retry with current attempt count
                    // Don't reset retryAttemptRef - keep it so exponential backoff continues
                    attemptReconnect();
                }
            }
        };

        client.connect({'Authorization': `Bearer ${sockToken}`}, onConnect, onError);
    };

    // On opening the screen: back into the game the player is already in.
    //
    // Asked over plain HTTP before any socket is opened, as in useGameSession:
    // a player in no game sees the way in after one round trip, and a player in
    // one has its id before the socket is up, so the socket joins it directly.
    // A 202 from an older server, and a failure, fall back to asking once the
    // socket is up.
    useEffect(() => {
        if (!username) {
            setIsResuming(false);
            return undefined;
        }
        let current = true;
        gameService.getActiveGame()
            .then((response) => {
                if (!current) return;
                if (response.status === 204) {
                    setIsResuming(false);
                    return;
                }
                const gameId = response.data ? response.data.gameId : undefined;
                if (gameId) gameIdRef.current = gameId;
                void connectWebSocket(false, true);
            })
            .catch(() => {
                if (current) void connectWebSocket(false, true);
            });
        return () => {
            current = false;
        };
        // Once, for this player: every later connection is a search or a reconnect.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [username]);
    useEffect(() => {
        if (gameState) setIsResuming(false);
    }, [gameState]);

    const startSearch = (ask?: () => Promise<unknown>) => {
        if (isSearching) return;
        setIsSearching(true);
        // Still connected from a search that was stopped: ask again on the
        // same socket. A new one would close the old, and the server answers
        // a closed socket by taking its player off the queue - late enough,
        // on a slow transport, to take this new search off with it.
        if (stompClient.current?.connected && !gameIdRef.current) {
            (ask ?? gameService.searchGame)().catch(() => setIsSearching(false));
            return;
        }
        connectWebSocket(false, false, ask);
    };

    const cancelSearch = () => {
        if (gameIdRef.current) return;
        setIsSearching(false);
        // A game found a moment before still arrives on the search topic, and
        // is joined as usual.
        gameService.cancelSearch().catch(() => undefined);
    };

    const handlePlayCard = async (card: Card) => {
        if (!gameState || !card.isPlayable || !gameState.isOnTurn || isUiLocked || !isConnected || dealing) return;
        
        // Hide inactivity popup if showing (player made a move)
        setShowInactivityPopup(false);
        
        const isKingOrQueen = card.rank === 'KING' || card.rank === 'QUEEN';
        const partnerRank = card.rank === 'KING' ? 'QUEEN' : 'KING';
        const hasPartner = gameState.deck.some(c => c.rank === partnerRank && c.suit === card.suit);
        const isLeadingTurn = gameState.isOnTurn && !gameState.opponentPlayedCard;

        if (isKingOrQueen && hasPartner && isLeadingTurn && announcedSuit !== card.suit && gameState.remainingCardsCount < 12) {
            const pts = card.suit === gameState.trumpCard?.suit ? 40 : 20;
            setConfirmAction({
                title: t('santase.announceTitle'),
                message: t('santase.announceAsk', { pts }),
                action: async () => {
                    try {
                        setShowInactivityPopup(false);
                        await gameService.announce(card.id);
                        setAnnouncedSuit(card.suit);
                        // Reset timer to 22 seconds after announce
                        setTurnTimeRemaining(22);
                        setIsInWarningPhase(false);
                        saveTurnStartTime(Date.now());
                    } catch (e) {
                        console.error(e);
                    }
                    setConfirmAction(null);
                },
                onCancel: () => {
                    setConfirmAction(null);
                    setShowInactivityPopup(false);
                    gameService.playCard(card.id).catch(console.error);
                }
            });
            return;
        }
        gameService.playCard(card.id).catch(console.error);
    };

    const isFirstPlayerMe = gameState?.firstPlayerUsername === username;

    // Called at game end to ensure backend finish endpoint is invoked, then refresh profile and return to lobby
    const finishGameAndReturn = async () => {
        try {
            // Clean up local connection/subscription/timeouts similar to leaving
            try {
                if (gameSubscriptionRef.current) {
                    gameSubscriptionRef.current.unsubscribe();
                    gameSubscriptionRef.current = null;
                }
            } catch (e) {
                // ignore
            }
            try {
                if (stompClient.current) {
                    stompClient.current.disconnect();
                }
            } catch (e) {
                // ignore
            }
            try {
                if (socketRef.current) {
                    socketRef.current.close();
                }
            } catch (e) {
                // ignore
            }

            // Clear refs and local flags
            gameIdRef.current = null;
            if (reconnectTimeoutRef.current) {
                clearTimeout(reconnectTimeoutRef.current);
                reconnectTimeoutRef.current = null;
            }
            if (connectionTimeoutRef.current) {
                clearTimeout(connectionTimeoutRef.current);
                connectionTimeoutRef.current = null;
            }
            if (connectionCheckIntervalRef.current) {
                clearInterval(connectionCheckIntervalRef.current);
                connectionCheckIntervalRef.current = null;
            }
            connectionLockRef.current = false;
            isReconnectingRef.current = false;
            setIsConnected(false);

            // Go to lobby
            setGameState(null);
            setFinalWinner(null);

            // Refresh profile and check rank-up
            await refreshProfileAndCheckRank();
        } catch (err) {
            console.error('Error finishing game and returning to lobby', err);
            // As a fallback, still try to return to lobby
            setGameState(null);
            setFinalWinner(null);
        }
    };

    return (
        <div style={styles.table}>
            {intro.show && gameState && (
                <MatchIntro
                    line={t('game.vs')}
                    waitingLine={t('game.waitingOpponent')}
                    waitingNote={t('game.noShowNote')}
                    starting={!!gameState.starting}
                    connected={isConnected}
                    onReady={gameService.ready}
                    onDone={intro.done}
                    players={[
                        {
                            name: gameState.firstPlayerUsername === username ? gameState.secondPlayerUsername : gameState.firstPlayerUsername,
                            place: 'top',
                            note: gameState.opponentBot ? t('game.computer') : undefined,
                        },
                        { name: username, place: 'bottom', you: true },
                    ]}
                />
            )}

            {/* Connection lost: a blocking layer, because no move can land while offline */}
            {gameState && !isConnected && (
                <div className="blocking" role="alert" aria-live="assertive">
                    <span className="spinner spinner--lg" style={{color: 'var(--accent)'}}/>
                    <div>
                        <p style={{fontSize: 'var(--fs-lg)', fontWeight: 700}}>{t('game.reconnecting')}</p>
                        <p style={{marginTop: 'var(--sp-2)', color: 'var(--text-3)', fontSize: 'var(--fs-sm)'}}>
                            {t('game.pleaseWait')}
                        </p>
                    </div>
                </div>
            )}

            {!gameState && isResuming ? (
                <StatusScreen tone="neutral" icon="cards" title={t('game.connecting')} />
            ) : !gameState ? (
                <div style={styles.lobby}>
                    <GamePrelude
                        title={t('games.SANTASE.title')}
                        rule={t('santase.rule')}
                        Art={SantaseArt}
                        isSearching={isSearching}
                        onStart={() => startSearch()}
                        onCancel={cancelSearch}
                        onBack={() => navigate('/')}
                        practice={{
                            label: t('game.practice'),
                            note: t('game.practiceNote'),
                            // Through the search, so the socket is up before the
                            // game is announced on it, as a found opponent is.
                            onPick: () => startSearch(() => askForComputerGame(() => gameService.searchBot(false))),
                        }}
                        fallback={{
                            afterSeconds: BOT_OFFER_SECONDS,
                            title: t('game.noOpponentTitle'),
                            text: t('game.noOpponentText'),
                            label: t('game.playBtn'),
                            onPick: () => { void gameService.searchBot(true).catch(() => undefined); },
                        }}
                    />
                </div>
            ) : (
                <div style={styles.gameWrapper}>

                    {dealt.run && (
                        <SantaseDealOverlay
                            run={dealt.run}
                            onCutDone={dealt.cutDone}
                            serverCutAt={gameState.awaitingCut ? null : (gameState.cutAt ?? null)}
                            cutStartedAt={gameState.cutStartedAt}
                            cutDeadline={gameState.cutDeadline}
                        />
                    )}

                    {activeBonuses.map(b => (
                        <div key={b.id} className="bonus-bubble" style={{top: b.isOpponent ? '25%' : '65%'}}>
                            {t('santase.bonus', { n: b.val })}
                        </div>
                    ))}

                    {/* Transient game messages. aria-live so they are announced
                        without stealing focus; wrapping instead of nowrap so long
                        Bulgarian strings do not overflow a narrow phone. */}
                    {notifications.map(notification => (
                        <div key={notification.id} className="game-toast" role="status" aria-live="polite">
                            {notification.message}
                        </div>
                    ))}

                    {/* Scoreboard. One markup path for phone and desktop — only the
                        offsets differ, and those come from clamp(). Scores are tabular
                        so the digits do not jitter as they change. */}
                    <div
                        className="hud"
                        style={{
                            ...styles.scoreBoard,
                            top: 'calc(var(--sa-top) + clamp(10px, 2.5vw, 32px))',
                            left: 'calc(var(--sa-left) + clamp(10px, 2.5vw, 20px))',
                        }}
                    >
                        <div style={{...styles.scoreRow, paddingBottom: 'var(--sp-2)', borderBottom: '1px solid var(--line)'}}>
                            {/* The computer is marked where its name is: nobody
                                should take it for a person. */}
                            <span className="seat-who">
                                {gameState.opponentBot && (
                                    <span className="seat-bot" title={t('game.computerTitle')} aria-hidden="true">
                                        <Icon name="bot" size={16} />
                                    </span>
                                )}
                                <span className="truncate">
                                    {playerName(isFirstPlayerMe ? gameState.secondPlayerUsername : gameState.firstPlayerUsername)}
                                </span>
                            </span>
                            <span className="tabular" style={scoreValueStyle('opponent')}>
                                {isFirstPlayerMe
                                    ? (heldScore?.second ?? gameState.secondPlayerResult)
                                    : (heldScore?.first ?? gameState.firstPlayerResult)}
                            </span>
                        </div>
                        <div style={styles.scoreRow}>
                            <span className="truncate" style={{color: 'var(--text-1)', fontWeight: 700}}>{playerName(username)}</span>
                            <span className="tabular" style={scoreValueStyle('me')}>
                                {isFirstPlayerMe
                                    ? (heldScore?.first ?? gameState.firstPlayerResult)
                                    : (heldScore?.second ?? gameState.secondPlayerResult)}
                            </span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={handleLeaveGame}
                        className="round-btn round-btn--danger"
                        data-exit
                        aria-label={t('game.leaveLabel')}
                        style={{
                            position: 'absolute',
                            top: 'calc(var(--sa-top) + clamp(10px, 2.5vw, 20px))',
                            right: 'calc(var(--sa-right) + clamp(10px, 2.5vw, 20px))',
                            zIndex: 'var(--z-hud)' as unknown as number,
                        }}
                    >
                        <Icon name="x" size={20}/>
                    </button>

                    {/* The sound on or off, beside the way out: both are about the
                        session rather than the hand. */}
                    <button
                        type="button"
                        onClick={toggleSound}
                        className="round-btn round-btn--quiet"
                        aria-label={soundOn ? t('game.soundOff') : t('game.soundOn')}
                        aria-pressed={!soundOn}
                        style={{
                            position: 'absolute',
                            top: 'calc(var(--sa-top) + clamp(10px, 2.5vw, 20px))',
                            right: 'calc(var(--sa-right) + clamp(10px, 2.5vw, 20px) + var(--tap) + var(--sp-2))',
                            zIndex: 'var(--z-hud)' as unknown as number,
                        }}
                    >
                        <Icon name={soundOn ? 'volume' : 'volumeOff'} size={20}/>
                    </button>

                    {/* Reactions: the button in the bottom-right corner, as at
                        every table, and the pictures in the air over the table. */}
                    <ReactionButton onSend={(code) => { void gameService.react(code).catch(() => undefined); }} />
                    <ReactionLayer shown={reactions} placeOf={(from) => (from === username ? 'bottom' : 'top')} />


                    {(() => {
                                                
                        return (
                            <>
                                <div style={{
                                    ...styles.topSection,
                                    height: 'clamp(18vh, 20vh, 25vh)',
                                    // clears the absolutely positioned scoreboard on phones
                                    paddingTop: isMobile ? 'clamp(66px, 17vw, 78px)' : '0',
                                }}>
                                    <div className="opponent-hand">
                                        <div
                                            style={{...styles.handOpponent, gap: 'clamp(-14px, -3vw, -8px)'}}
                                            // Their reactions pop beside their cards: where they sit.
                                            data-reaction-anchor={isFirstPlayerMe ? gameState.secondPlayerUsername : gameState.firstPlayerUsername}
                                            data-reaction-side="right"
                                            role="img"
                                            aria-label={t('santase.opponentCards', { n: gameState.opponentPlayerCardsCount || 0 })}
                                        >
                                            {Array.from({length: dealt.shown
                                                ? Math.min(dealt.shown.opponent, gameState.opponentPlayerCardsCount || 0)
                                                : Math.max(0, (gameState.opponentPlayerCardsCount || 0) - (drawHeld.theirs ? 1 : 0)),
                                            }).map((_, i) => (
                                                <div
                                                    key={i}
                                                    className="card-back opponent-hand__card"
                                                    style={{aspectRatio: '71 / 103'}}
                                                />
                                            ))}
                                        </div>
                                        {/* Their time under their cards, burning down while the
                                            move is theirs: the server's own two moments, so a
                                            Continue on their side refills it here. The slot is
                                            always there, so the hand never moves between turns. */}
                                        {(() => {
                                            const opponent = isFirstPlayerMe ? gameState.secondPlayerUsername : gameState.firstPlayerUsername;
                                            const theirTurn = !gameState.isOnTurn && !gameState.winnerUsername
                                                && !!gameState.opponentDeadline && !dealing && !trickResult
                                                && (gameState.opponentPlayerCardsCount ?? 0) > 0;
                                            return (
                                                <div className="santase-time">
                                                    {theirTurn ? (
                                                        <TurnBar
                                                            startedAt={gameState.opponentTurnStartedAt}
                                                            deadline={gameState.opponentDeadline}
                                                            urgentSeconds={OPPONENT_URGENT_SECONDS}
                                                            label={opponent}
                                                        />
                                                    ) : null}
                                                </div>
                                            );
                                        })()}
                                    </div>
                                </div>

                                <div className="santase-mid" style={{
                                    ...styles.midSection,
                                    padding: '0 clamp(10px, 4vw, 60px)',
                                    gap: 'clamp(15px, 4vw, 30px)',
                                }}>
                                    <div className="santase-deck-side" style={{
                                        ...styles.deckSide,
                                        width: DECK_SIDE_WIDTH,
                                        justifyContent: 'flex-start',
                                    }}>
                                        {dealt.shown && dealt.shown.table === 0 ? null
                                        : gameState.remainingCardsCount > 0 && !gameState.isClosed ? (
                                            <div className="deck-cluster" style={{
                                                // One token sets the whole cluster: the pile is this
                                                // wide, the trump is one card turned on its side and
                                                // placed against it. They used to carry three
                                                // unrelated clamps and drifted apart at every width.
                                                '--deck-w': 'clamp(80px, 22vw, 120px)',
                                            } as React.CSSProperties}>
                                                <div
                                                    className={`trump-slot ${dealt.shown?.table === 1 ? 'is-turning' : ''}`}
                                                    role="img"
                                                    aria-label={t('santase.trump', { card: cardName(gameState.trumpCard!.rank, gameState.trumpCard!.suit) })}
                                                    onClick={async () => {
                                                        if (gameState.isOnTurn && gameState.remainingCardsCount < 12 && gameState.remainingCardsCount > 2 && isConnected) {
                                                            setShowInactivityPopup(false);
                                                            try {
                                                                await gameService.replaceCard();
                                                                // Reset timer to 22 seconds after replace card
                                                                setTurnTimeRemaining(22);
                                                                setIsInWarningPhase(false);
                                                                saveTurnStartTime(Date.now());
                                                            } catch (e) {
                                                                console.error(e);
                                                            }
                                                        }
                                                    }}
                                                >
                                                    {/* The same card the hand is dealt, at the pile's
                                                        size. role="img" above carries the name, so
                                                        this is not announced twice. */}
                                                    <CardComponent card={gameState.trumpCard!} width="var(--deck-w)"/>
                                                </div>
                                                {!(dealt.shown && dealt.shown.table < 2) && <div className="deck-pile" onClick={() => {
                                                    if (gameState.isOnTurn && gameState.remainingCardsCount < 12 && gameState.remainingCardsCount > 2 && isConnected) {
                                                        setConfirmAction({
                                                            title: t('santase.closeTitle'),
                                                            message: t('santase.closeAsk'),
                                                            action: async () => {
                                                                setShowInactivityPopup(false);
                                                                try {
                                                                    await gameService.closeDeck();
                                                                    // Reset timer to 22 seconds after close deck
                                                                    setTurnTimeRemaining(22);
                                                                    setIsInWarningPhase(false);
                                                                    saveTurnStartTime(Date.now());
                                                                } catch (e) {
                                                                    console.error(e);
                                                                }
                                                                setConfirmAction(null);
                                                            }
                                                        });
                                                    }
                                                }}>
                                                    <div style={{
                                                        ...styles.deckCount,
                                                        fontSize: 'clamp(1.3rem, 4.4vw, 1.8rem)',
                                                    }}>{gameState.remainingCardsCount}</div>
                                                </div>}
                                            </div>
                                        ) : (
                                            <div style={{
                                                ...styles.closedTrump,
                                                width: 'clamp(60px, 16vw, 80px)',
                                                height: 'clamp(60px, 16vw, 80px)',
                                                fontSize: 'clamp(1.8rem, 6vw, 2.5rem)',
                                            }}>
                                                <span style={{
                                                    fontSize: 'var(--fs-xs)',
                                                    letterSpacing: '0.08em',
                                                    color: 'var(--text-3)',
                                                }}>{t('santase.trumpMark')}</span>
                                                {gameState.trumpCard && (() => {
                                                    const suit = SUIT_MAP[gameState.trumpCard.suit];
                                                    const isRed = suit?.color === SUIT_COLOR.red;
                                                    return (
                                                        <span style={{color: isRed ? SUIT_ON_DARK.red : SUIT_ON_DARK.black, lineHeight: 1}}>
                                                            {suit?.symbol ?? '?'}
                                                        </span>
                                                    );
                                                })()}
                                            </div>
                                        )}
                                    </div>

                                    <div style={{
                                        ...styles.tableCenter,
                                        gap: 'clamp(15px, 5vw, 30px)',
                                    }}>
                                        <div style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                        }}>{gameState.opponentPlayedCard &&
                                            <CardComponent
                                                card={gameState.opponentPlayedCard}
                                                isPlayable={true}
                                                isTaken={!!gameState.trickTakenBy && gameState.trickTakenBy !== username}
                                            />}</div>
                                        <div style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                        }}>{gameState.playedCard &&
                                            <CardComponent
                                                card={gameState.playedCard}
                                                isPlayable={true}
                                                isTaken={gameState.trickTakenBy === username}
                                            />}</div>
                                    </div>
                                    {/* The deck's twin on the right, empty. With the deck alone
                                        on the left the trick was centred in what was left of the
                                        row — half a deck right of the hands above and below it.
                                        Not on a phone, where the middle cannot spare the room. */}
                                    {!isMobile && (
                                        <div aria-hidden="true" style={{width: DECK_SIDE_WIDTH, flex: 'none'}}/>
                                    )}
                                </div>

                                <div style={{
                                    ...styles.bottomSection,
                                    height: 'clamp(30vh, 32vh, 35vh)',
                                    position: 'relative',
                                    paddingBottom: 'clamp(15px, 4vw, 25px)',
                                }}>
                                    {/* Turn state + the "66" claim, in a plain centred flex row.
                                        The button used to be absolutely positioned with magic
                                        pixel offsets measured from the pill's centre. */}
                                    {(() => {
                                        // Not before the hand's first trick: with nothing
                                        // taken there are no points to have 66 of, and the
                                        // press could only lose the hand. Until then the
                                        // stock is whole and both hands hold six.
                                        const noTrickYet = gameState.remainingCardsCount === 12
                                            && gameState.deck.length === 6
                                            && (gameState.opponentPlayerCardsCount ?? 6) === 6;
                                        const canFinishDeal = gameState.isOnTurn && !gameState.playedCard
                                            && !gameState.opponentPlayedCard && isConnected && !noTrickYet && !dealing;

                                        return (
                                            <div style={turnRowStyle}>
                                              <div className="santase-claim">
                                                {/* Your time and the 66, one group centred over your
                                                    hand: the bar only on your move, the 66 only when
                                                    it can be pressed. The row keeps its height when
                                                    both are gone, so the hand below never moves. The
                                                    words are for a screen reader. */}
                                                <span className="clock-slot" role="status" aria-live="polite">
                                                    <span className="sr-only">
                                                        {gameState.isOnTurn ? t('game.yourTurn') : t('game.opponentTurn')}
                                                    </span>
                                                    {/* Not once the deal is played out: with no card
                                                        left, the last trick's pause and the result
                                                        showed a clock for a move nobody could make. */}
                                                    {gameState.isOnTurn && !gameState.winnerUsername && !dealing
                                                        && !trickResult && gameState.deck.length > 0 && (
                                                        <ClockChip
                                                            seconds={turnTimeRemaining}
                                                            total={OWN_TURN_SECONDS}
                                                            urgentSeconds={5}
                                                            label={username}
                                                        />
                                                    )}
                                                </span>

                                                {canFinishDeal && (
                                                <button
                                                    type="button"
                                                    className="round-btn round-btn--claim santase-claim__66"
                                                    aria-label={t('santase.claim')}
                                                    onClick={() => setConfirmAction({
                                                        title: t('santase.claimTitle'),
                                                        message: t('santase.claimAsk'),
                                                        action: async () => {
                                                            setShowInactivityPopup(false);
                                                            await gameService.finishDeal();
                                                            setConfirmAction(null);
                                                        }
                                                    })}
                                                >
                                                    66
                                                </button>
                                                )}
                                              </div>
                                            </div>
                                        );
                                    })()}

                                    {/* Cards section. Your reactions pop beside your cards,
                                        across the table from theirs. */}
                                    <div
                                        className="santase-hand"
                                        data-reaction-anchor={username}
                                        data-reaction-side="right"
                                        data-reaction-avoid
                                        style={{
                                        ...styles.handPlayer,
                                        // phones fan the cards with a negative margin instead of a gap
                                        gap: isMobile ? '0' : 'var(--sp-3)',
                                        flexWrap: 'nowrap' as const,
                                        width: '100%',
                                        // clip sideways so a wide fan cannot push the table into a
                                        // horizontal scroll, but stay open upwards: a lifted or
                                        // selected card rises 10px and wears a ring, and plain
                                        // overflow:hidden cut both off.
                                        overflowX: 'clip' as const,
                                        overflowY: 'visible' as const,
                                        padding: '0 clamp(10px, 3vw, 20px)',
                                        marginTop: isMobile ? 'clamp(20px, 5vw, 25px)' : '0',
                                    }}>
                                        {getSortedCards(gameState.deck)
                                            .filter((card) => card.id !== drawHeld.mine)
                                            .slice(0, dealt.shown ? dealt.shown.you : undefined)
                                            .map((card, index) => (
                                            <div
                                                key={card.id}
                                                style={{
                                                    /* The fan is set by how much of each card stays
                                                       visible, not by a fixed negative margin: that
                                                       left ~23px showing on a 390px phone, half the
                                                       44px a finger needs. The margin is the card's
                                                       own width minus the strip we want to keep, so
                                                       the strip is never below 44px however the card
                                                       scales. Six cards still fit: at 320px the hand
                                                       is 74 + 5x44 = 294px inside ~300px of room. */
                                                    // As much of each card shows as on a
                                                    // belot hand of the same size: six fit
                                                    // at 320px (74 + 5 x 44 = 294px) and
                                                    // every card's middle stays in view.
                                                    marginLeft: isMobile && index > 0
                                                        ? 'calc(clamp(74px, 20vw, 104px) * -0.4)'
                                                        : '0',
                                                }}
                                            >
                                                <CardComponent
                                                    card={card}
                                                    isPlayable={card.isPlayable && gameState.isOnTurn}
                                                    isSelected={announcedSuit === card.suit && (card.rank === 'KING' || card.rank === 'QUEEN')}
                                                    isLastDrawn={card.isLastDrawn}
                                                    inHand
                                                    onClick={() => handlePlayCard(card)}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </>
                        );
                    })()}

                    {finalWinner && !trickResult && gameState && (() => {
                        const surrenderedPlayer = gameState.surrenderPlayerUsername;
                        const isSurrender = !!surrenderedPlayer;
                        const opponentSurrendered = surrenderedPlayer && surrenderedPlayer !== username;
                        const iWon = finalWinner === username;

                        const myScore = isFirstPlayerMe ? gameState.firstPlayerResult : gameState.secondPlayerResult;
                        const theirScore = isFirstPlayerMe ? gameState.secondPlayerResult : gameState.firstPlayerResult;
                        const opponentName = isFirstPlayerMe ? gameState.secondPlayerUsername : gameState.firstPlayerUsername;
                        // Someone did not come to the table: the game ended
                        // before a card was dealt, so there is no score to show.
                        const noShow = noShowWords(gameState.noShow, username, opponentName, !!gameState.friendly);
                        const looksWon = noShow ? noShow.won : iWon;

                        return (
                            <Modal
                                // Same wording as табла, and in the same case:
                                // the two result dialogs disagreed on both.
                                title={noShow ? noShow.title : iWon ? t('game.won') : t('game.lost')}
                                // The game is over, so this is the lobby
                                // talking, not the table: same card the sign-in
                                // and the logout are printed on. modal--result
                                // keeps the title centred over the mark.
                                className={`lobby sheet result modal--result ${looksWon ? '' : 'modal--loss'}`}
                                width="narrow"
                                dismissOnScrim={false}
                                actions={
                                    <Button variant="primary" size="lg" onClick={() => finishGameAndReturn()}>
                                        {t('game.toStart')}
                                    </Button>
                                }
                            >
                                <div className="result__body">
                                    {/* icon + wording both carry the outcome, so it reads
                                        the same in grayscale or to a screen reader */}
                                    <span className={`result__mark ${looksWon ? 'result__mark--win' : 'result__mark--loss'}`}>
                                        <Icon name={looksWon ? 'trophy' : 'flag'} size="50%"/>
                                    </span>

                                    {noShow && (
                                        <>
                                            <p className="result__line">{noShow.line}</p>
                                            <p className="result__note">{noShow.note}</p>
                                        </>
                                    )}
                                    {!noShow && (<>

                                    {/* The title carries the outcome; this line
                                        says against whom, or how it ended. Same
                                        wording as табла. */}
                                    <p className="result__line">
                                        {isSurrender
                                            ? (opponentSurrendered
                                                ? t('game.theySurrendered', { name: surrenderedPlayer ?? '' })
                                                : t('game.youSurrendered', { name: opponentName }))
                                            : (iWon
                                                ? t('game.youBeat', { name: opponentName })
                                                : t('game.youLostTo', { name: opponentName }))}
                                    </p>
                                    {gameState.opponentBot && (
                                        <p className="result__note">
                                            {gameState.friendly
                                                ? t('game.botFriendly')
                                                : t('game.botRanked')}
                                        </p>
                                    )}

                                    <div className="result__score">
                                        <div className="result__score-side">
                                            <div className="truncate result__score-name">{playerName(username)}</div>
                                            <div className={`tabular result__score-num ${iWon ? 'result__score-num--won' : ''}`}>{myScore}</div>
                                        </div>
                                        <span className="result__score-colon">:</span>
                                        <div className="result__score-side">
                                            <div className="truncate result__score-name">{playerName(opponentName)}</div>
                                            <div className={`tabular result__score-num ${iWon ? '' : 'result__score-num--won'}`}>{theirScore}</div>
                                        </div>
                                    </div>
                                    </>)}
                                    {isGuest && <GuestInvite variant="result" game={{ id: gameState.gameId, won: iWon }} />}
                                </div>
                            </Modal>
                        );
                    })()}
                </div>
            )}

            {/* Your time ran out: табла's card, word for word — Continue, or
                the count runs on and the game is lost on its own. Not
                dismissible by scrim or Escape. */}
            {showInactivityPopup && gameState && (
                <Modal
                    title={t('game.stillHere')}
                    width="narrow"
                    className="lobby sheet urgent"
                    dismissOnScrim={false}
                    actions={
                        <Button variant="primary" size="lg" onClick={() => void handleInactivityContinue()}>
                            {t('game.continue')}
                        </Button>
                    }
                >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                        <div
                            className={`tabular sheet__countdown ${turnTimeRemaining <= 3 ? 'sheet__countdown--critical' : ''}`}
                            role="timer"
                            aria-live="assertive"
                            aria-label={tc('common.secondsLeft', turnTimeRemaining)}
                        >
                            {turnTimeRemaining}
                        </div>
                        <p className="sheet__text" style={{ textAlign: 'center' }}>
                            {t('game.pressContinue')}
                        </p>
                        {missedTurns > 0 && (
                            <p className="sheet__text" style={{ textAlign: 'center' }}>
                                {missedTurnsLeft(missedTurns)}
                            </p>
                        )}
                    </div>
                </Modal>
            )}

            {confirmAction && (
                <AppModal
                    title={confirmAction.title}
                    message={confirmAction.message}
                    isDestructive={confirmAction.isDestructive}
                    confirmText={confirmAction.confirmText}
                    cancelText={confirmAction.cancelText}
                    onConfirm={confirmAction.action}
                    onCancel={confirmAction.onCancel ? confirmAction.onCancel : () => setConfirmAction(null)}
                />
            )}

            {/* One-time rank-up modal shown when user's rank improved compared to last stored rank */}
            {showRankUpModal && (
                <AppModal
                    title={t('game.congrats')}
                    message={(
                        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px'}}>
                            <div style={{fontWeight: 700}}>{rankUpNewRank ? t('game.rankUpTo', { rank: getRankLabel(rankUpNewRank) }) : t('game.rankUp')}</div>
                            <div style={{display: 'flex', gap: '12px', alignItems: 'center'}}>
                                <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
                                    <div style={{padding: 6, borderRadius: 12, background: 'rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                                        <RankIcon rank={rankUpNewRank ?? 'UNRANKED'} size={80} />
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                    onConfirm={() => setShowRankUpModal(false)}
                    confirmText={t('game.ok')}
                />
            )}

            {trickResult && <TrickResultPopup 
                trickResult={trickResult}
                me={username}
                onDismiss={() => {
                    setTrickResult(null);
                    setHeldScore(null);
                }}
            />}

            {showProfile && (
                <ProfilePage
                    username={username}
                    onClose={() => setShowProfile(false)}
                />
            )}
        </div>
    );
};

/* ---------------------------------------------------------------------------
   Table styles. Every value is a token; sizes that used to be picked from a
   measured window width are clamp() expressions so they scale continuously.
   --------------------------------------------------------------------------- */

const styles: Record<string, React.CSSProperties> = {
    table: {
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: 'var(--felt)',
        touchAction: 'manipulation',
    },
    gameWrapper: {
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        paddingTop: 'var(--sa-top)',
        paddingBottom: 'var(--sa-bottom)',
    },
    lobby: {
        flex: 1,
        display: 'flex',
        // Stretch, not centre: the prelude centres its own body, and a short
        // phone in landscape needs this box to scroll rather than clip — the
        // table around it hides overflow for the game.
        alignItems: 'stretch',
        justifyContent: 'center',
        overflowY: 'auto',
        padding: 'var(--sp-5)',
        paddingBottom: 'calc(var(--sp-5) + var(--sa-bottom))',
    },
    scoreBoard: {
        position: 'absolute',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--sp-2)',
        padding: 'var(--sp-3) var(--sp-4)',
        minWidth: 'clamp(150px, 42vw, 200px)',
        zIndex: 'var(--z-hud)' as unknown as number,
    },
    scoreRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 'var(--sp-3)',
        color: 'var(--text-2)',
        fontSize: 'var(--fs-sm)',
    },
    topSection: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    handOpponent: {
        display: 'flex',
        justifyContent: 'center',
    },
    midSection: {
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        overflow: 'hidden',
    },
    deckSide: {
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    tableCenter: {
        flex: 1,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
    },
    deckCount: {
        fontFamily: 'var(--font-display)',
        fontWeight: 800,
        color: '#fff',
        // dark halo keeps the count legible over any card back artwork
        textShadow: '0 1px 3px rgba(0,0,0,.9), 0 0 10px rgba(0,0,0,.7)',
    },
    closedTrump: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 'var(--sp-1)',
        border: '1px solid var(--line-gold)',
        borderRadius: '50%',
        background: 'rgba(5, 14, 9, 0.8)',
        color: 'var(--text-1)',
        boxShadow: 'var(--sh-2)',
        backdropFilter: 'blur(10px)',
    },
    bottomSection: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        overflow: 'hidden',
    },
    handPlayer: {
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-end',
    },
};

/** Score colour: my score reads as progress, the opponent's as pressure. */
const scoreValueStyle = (who: 'me' | 'opponent'): React.CSSProperties => ({
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(1.05rem, 3.6vw, 1.5rem)',
    fontWeight: 800,
    color: who === 'me' ? 'var(--success)' : 'var(--danger)',
});

const turnRowStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 'var(--sp-3)',
    width: '100%',
    padding: '0 var(--sp-4)',
    marginBottom: 'clamp(12px, 3vw, 18px)',
};

export default SantaseGame;