import MatchIntro, { type IntroPlace } from '../lobby/MatchIntro';
import { useMatchIntro } from '../../hooks/useMatchIntro';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthContext } from '../../context/AuthContext';
import { belotService } from '../../api/belotService';
import { noteUnavailable } from '../../api/unavailable';
import { useBelotTable } from '../../hooks/useBelotTable';
import { useCountdown } from '../../hooks/useCountdown';
import {
    BelotBidKind,
    BelotBidView,
    BelotCard,
    BelotContract,
    BelotDealRow,
    BelotPlayedCard,
    BelotSeatName,
    BelotSeatView,
    BelotTeam,
    BelotState,
} from '../../types/belot.types';
import Button from '../ui/Button';
import GamePrelude from '../lobby/GamePrelude';
import { askForComputerGame } from '../../api/guestRoom';
import { BelotArt } from '../lobby/GameArt';
import Icon from '../ui/Icon';
import { ReactionButton, ReactionLayer, ReactionPlace } from '../ui/Reactions';
import { useReactionFeed } from '../../hooks/useReactionFeed';
import Modal from '../ui/Modal';
import StatusScreen from '../ui/StatusScreen';
import TurnBar from '../ui/TurnBar';
import BelotCardFace from './BelotCardFace';
import { DeclarePanel, keyOf } from './BelotChoices';
import Announced, { announcementsBySeat, soundOfAnnouncement } from './BelotDeclarations';
import { isSoundOn, playCardSound, playSound, preloadSounds, playTrickTakenSound, setSoundOn, Sound } from '../../utils/sounds';
import { DealOverlay, useDealRun } from './BelotDealAnimation';
import BelotHandResult from './BelotHandResult';
import BelotResult from './BelotResult';
import BelotScoreSheet from './BelotScoreSheet';
import { ContractMark, contractWord } from './ContractMark';
import { sortedHand } from './handOrder';
import { useAuctionHold } from './useAuctionHold';
import '../../styles/belot.css';

import { buzzTimeUp } from '../../utils/vibrate';
import { belotHurry, playedForYou } from '../../utils/missedTurns';
import { playerName, t, tc } from '../../i18n';

/** Play runs counter-clockwise, so the seat after yours sits to your right. */
const ORDER: BelotSeatName[] = ['NORTH', 'WEST', 'SOUTH', 'EAST'];

/** What a call is called, when it has to be a word rather than a glyph. */
const callWord = (contract: BelotContract): string => contractWord(contract);

/**
 * Every call there is, in the order they beat one another, laid out in the
 * two columns a Bulgarian table calls them in: the suits down the left, and
 * the two that beat all four suits — then the two answers to them — down the
 * right. The same eight places whoever is bidding, so a player learns where
 * their call is rather than reading a row that is a different length each
 * time round.
 */
const LADDER: { kind: BelotBidKind; contract: BelotContract | null; multiplier?: string }[] = [
    { kind: 'BID', contract: 'CLUBS' },
    { kind: 'BID', contract: 'NO_TRUMPS' },
    { kind: 'BID', contract: 'DIAMONDS' },
    { kind: 'BID', contract: 'ALL_TRUMPS' },
    { kind: 'BID', contract: 'HEARTS' },
    { kind: 'CONTRA', contract: null, multiplier: '×2' },
    { kind: 'BID', contract: 'SPADES' },
    { kind: 'RECONTRA', contract: null, multiplier: '×4' },
];

/** Under this many seconds the clock is the thing to look at, so it turns red. */
const URGENT_SECONDS = 6;

/** How long a table waits for players before filling it with computers is offered. */
const BOT_OFFER_SECONDS = 15;

/**
 * How many times a player's time may run out in one game: the third gives
 * their pair's game away. The server's rule (BelotService.MISSED_TURNS_TO_FORFEIT);
 * here only to say it.
 */
const MISSED_TURNS_TO_FORFEIT = 3;

/** How long "played for you" stays up: the length of its .game-toast animation. */
const MISSED_NOTE_MS = 3000;

/** From how many seconds left your own turn warns you, as santase's does. */
const HURRY_SECONDS = 10;
/** How long a closed warning goes on catching taps: past a double tap. */
const HURRY_LEAVE_MS = 400;

/**
 * How long an announcement stays up at the seat that made it.
 *
 * Said, heard, gone — the way santase shows +20 and +40. It used to stay on
 * the player's plate for the rest of the hand, which is not how anything said
 * at a table works; what it came to is counted out when the hand ends.
 */
const ANNOUNCED_FOR_MS = 3500;

/**
 * How long the last trick of a hand stays out before the hand is counted:
 * the longer hold of `.belot__trick.is-last`, its sweep, and a beat after.
 */
const LAST_TRICK_FOR_MS = 2500;

/**
 * When a trick's sweep begins after it is complete: the animation-delay of
 * `.belot__trick.is-collected`, and of the last trick's longer hold
 * (`.is-collected.is-last`). The sweep is heard as it starts.
 */
const SWEEP_STARTS_MS = 1100;
const LAST_SWEEP_STARTS_MS = 1800;

/**
 * How long a finished trick is being taken: held, then swept to whoever took
 * it (`.belot__trick.is-collected`). The next card cannot be led until it is
 * gone — the server refuses one sooner (`deck.belot.trick-pause`), and the
 * hand is locked here for the same time so the refusal is never met.
 */
const TRICK_TAKEN_MS = 1600;

/** Long enough for the last card of a packet to finish turning face up. */
const DEAL_MS = 1200;

/** A call and where in the auction it was made: the same word twice is two calls. */
type HeardCall = BelotBidView & { at: number };

/** One thing a seat said, for as long as it is being said. */
type Heard = { key: string; seat: BelotSeatName; word: string };

/** Where each seat is drawn, once the table is turned so you are at the bottom. */
type Place = 'you' | 'right' | 'partner' | 'left';

/**
 * Where a seat is drawn, counting round from the chair this player is in.
 *
 * With no chair of their own — a reload whose state came back before the seat
 * did, or a table this player is not sitting at — the table is turned as if
 * they were in the south one. Anything is better than the answer this used to
 * give, which was "partner" for all four of them: the map is keyed by place,
 * so the four of them overwrote each other and the whole table was drawn as
 * one player standing in the middle.
 */
function placeOf(seat: BelotSeatName, you: BelotSeatName | null): Place {
    const from = you ?? 'SOUTH';
    const steps = (ORDER.indexOf(seat) - ORDER.indexOf(from) + ORDER.length) % ORDER.length;
    return (['you', 'right', 'partner', 'left'] as Place[])[steps];
}

/** The recording of a bid, said the way the table says it. */
const CONTRACT_SOUND: Record<BelotContract, Sound> = {
    CLUBS: 'clubs',
    DIAMONDS: 'diamonds',
    HEARTS: 'hearts',
    SPADES: 'spades',
    NO_TRUMPS: 'noTrumps',
    ALL_TRUMPS: 'allTrumps',
};

/** Everything that can be said at the table, fetched as the screen opens. */
const CALL_SOUNDS: Sound[] = [
    'pass', ...Object.values(CONTRACT_SOUND), 'contra', 'recontra', 'belote', 'terz', 'quarte', 'quinte', 'carre',
];

function soundOfBid(bid: BelotBidView): Sound | undefined {
    switch (bid.kind) {
        case 'PASS': return 'pass';
        case 'CONTRA': return 'contra';
        case 'RECONTRA': return 'recontra';
        case 'BID': return bid.contract ? CONTRACT_SOUND[bid.contract] : undefined;
    }
}

function callLabel(bid: BelotBidView): string {
    switch (bid.kind) {
        case 'PASS': return t('belot.pass');
        case 'CONTRA': return t('belot.contraCall');
        case 'RECONTRA': return t('belot.recontraCall');
        case 'BID': return bid.contract ? callWord(bid.contract) : t('belot.announce');
    }
}

/**
 * A table of belot.
 *
 * The table is turned so this player is always at the bottom and their partner
 * opposite, whichever seat the server gave them — a player should not have to
 * work out where they are sitting before they can read the table.
 *
 * Nothing here decides a rule. What may be bid and what may be played arrive
 * from the server as lists, and this screen draws buttons for exactly those.
 */
const BelotGame: React.FC = () => {
    const navigate = useNavigate();
    const { user } = useAuthContext();
    const username = user?.username ?? '';
    useEffect(() => preloadSounds(CALL_SOUNDS), []);

    const { state: live, isConnected, noTable, searching, startSearch, cancelSearch, unavailable } = useBelotTable(username);
    // The bidding's last word stays on the table a moment before the hand goes on.
    const state = useAuctionHold(live);

    // One clock for the screen: the seat that is being waited for shows it,
    // and it is the server’s deadline rather than a timer of our own.
    const secondsLeft = useCountdown(state?.turn?.deadline);

    // At nought, say so: the server acts for whoever ran out at once rather
    // than on its next pass, which left the clock standing at 0. Once per
    // deadline, from every screen — the first to arrive is acted on and the
    // others find nothing left to do.
    const myTurn = !!state?.yourSeat && state.turn?.seat === state.yourSeat;

    // A turn the table played for you: said for a moment, with the count,
    // so someone who looked away comes back knowing how close the third is.
    // Not on the third - that one ends the game, and the result says so.
    const myMissed = state?.seats.find((taken) => taken.seat === state.yourSeat)?.missedTurns ?? 0;
    const seenMissed = useRef<number | null>(null);
    const [missedNote, setMissedNote] = useState<number | null>(null);
    useEffect(() => {
        // Nothing to compare with until the table is known: opening a game
        // with a turn already missed is not a turn missed just now.
        if (!state?.yourSeat) return;
        const before = seenMissed.current;
        seenMissed.current = myMissed;
        if (before === null || myMissed <= before || state?.status === 'FINISHED') return;
        setMissedNote(myMissed);
    }, [myMissed, state?.status, state?.yourSeat]);
    useEffect(() => {
        if (missedNote === null) return undefined;
        const done = window.setTimeout(() => setMissedNote(null), MISSED_NOTE_MS);
        return () => window.clearTimeout(done);
    }, [missedNote]);

    const timedOut = useRef<string | null>(null);
    const deadline = state?.turn?.deadline ?? null;
    useEffect(() => {
        if (secondsLeft !== 0 || !deadline || timedOut.current === deadline) return;
        timedOut.current = deadline;
        belotService.timeout().catch(() => undefined);
    }, [secondsLeft, deadline]);

    // The warning is closed for the turn it was closed on, not for the game.
    const [hurryClosed, setHurryClosed] = useState<string | null>(null);

    const [sheetOpen, setSheetOpen] = useState(false);
    const [soundOn, setSoundOnState] = useState(isSoundOn);
    const reactions = useReactionFeed();
    const toggleSound = () => {
        setSoundOn(!soundOn);
        setSoundOnState(!soundOn);
    };
    const [confirmGiveUp, setConfirmGiveUp] = useState(false);

    // What is said with a card, ticked off a list once the card is tapped and
    // confirmed with Продължи, which plays it: with the first card, the
    // announcements, the richest ticked already; with the first king or queen
    // of a belote, in whichever trick, the belote. The clock runs on
    // throughout: whoever lets it run out is played for, as always.
    const announcements = useMemo(() => state?.play?.announcements ?? [], [state?.play?.announcements]);
    const offered = announcements.map((option) => option.key).join('|');
    const [ticked, setTicked] = useState<Set<string>>(new Set());
    useEffect(() => {
        setTicked(new Set((announcements[0]?.declarations ?? []).map(keyOf)));
    }, [offered]); // eslint-disable-line react-hooks/exhaustive-deps
    // Two that are never in one way of reading the hand share a card.
    const together = (one: string, other: string) => announcements.some((option) => {
        const keys = option.declarations.map(keyOf);
        return keys.includes(one) && keys.includes(other);
    });
    const tick = (key: string) => setTicked((before) => {
        const next = new Set(before);
        if (next.has(key)) next.delete(key);
        else {
            [...next].forEach((other) => { if (!together(key, other)) next.delete(other); });
            next.add(key);
        }
        return next;
    });
    const announce = ticked.size === 0 ? 'NONE' : [...ticked].sort().join(',');
    // The card tapped and waiting for Продължи.
    const [pending, setPending] = useState<BelotCard | null>(null);
    const [sayBelote, setSayBelote] = useState(true);
    const isBeloteCard = (card: BelotCard) => (state?.play?.beloteCards ?? [])
        .some((each) => each.suit === card.suit && each.rank === card.rank);
    const send = (card: BelotCard, belote?: boolean) => {
        void belotService.play(card, {
            announce: announcements.length > 0 ? announce : undefined,
            belote,
        });
    };
    const playCard = (card: BelotCard) => {
        // Nothing to say with it: played at once.
        if (announcements.length === 0 && !isBeloteCard(card)) {
            setPending(null);
            send(card);
            return;
        }
        // Tapping the waiting card again puts it back; another card waits
        // instead of it.
        const same = pending && pending.suit === card.suit && pending.rank === card.rank;
        setSayBelote(true);
        setPending(same ? null : card);
    };
    // A card waits only while it is still this player's turn.
    const myTurnKey = state?.play ? `${state.dealNumber}:${state.play.trickNo}:${state.play.toAct}` : null;
    useEffect(() => setPending(null), [myTurnKey]);

    // The count of the hand that has just ended, shown once when its line
    // lands on the sheet. The sheet a reload brings back is history, not
    // news: it is taken as already seen, so only a hand finished while this
    // screen is open is counted out on it.
    //
    // The last card of a hand deals the next one in the same moment, so
    // before the count the last trick is put back on the table to be seen
    // falling and taken, the way every other trick is. Without it the fourth
    // card is never seen at all: the table jumps straight to the count.
    const [handResult, setHandResult] = useState<BelotDealRow | null>(null);
    const [closingTrick, setClosingTrick] = useState<BelotState['lastTrick']>(null);
    const rowsSeen = useRef<number | null>(null);
    const countTimer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(countTimer.current), []);
    const sheetRows = state?.sheet.length;
    // Before paint: the next hand's bid panel must not flash up for a frame
    // in the place the last trick is about to be put back.
    useLayoutEffect(() => {
        if (sheetRows === undefined || !state) return;
        if (rowsSeen.current !== null && sheetRows > rowsSeen.current) {
            const row = state.sheet[sheetRows - 1];
            const last = state.lastTrick;
            window.clearTimeout(countTimer.current);
            if (last && last.dealNumber === row.dealNumber) {
                setClosingTrick(last);
                countTimer.current = window.setTimeout(() => {
                    setClosingTrick(null);
                    setHandResult(row);
                }, LAST_TRICK_FOR_MS);
            } else {
                setHandResult(row);
            }
        }
        rowsSeen.current = sheetRows;
        // Keyed on the length alone: only a new line on the sheet is news, and
        // every other change to the state would otherwise count it out again.
    }, [sheetRows]);
    const closeHandResult = useCallback(() => setHandResult(null), []);

    // The hand is laid out once, when play starts — all eight, by the
    // contract — and from then on only loses the cards that are played. Sorted
    // again on every card, the suits swapped places whenever one ran out,
    // because which suits alternate red and black depends on which are left.
    const handOrder = useRef<{ deal: number | null; keys: string[] }>({ deal: null, keys: [] });
    const shownHand = useMemo(() => {
        if (!state) return [];
        if (!state.play) return sortedHand(state.yourHand, null);

        const keyOf = (card: BelotCard) => `${card.suit}-${card.rank}`;
        const kept = handOrder.current;
        const known = new Set(kept.keys);
        if (kept.deal !== state.dealNumber || state.yourHand.some((card) => !known.has(keyOf(card)))) {
            const sorted = sortedHand(state.yourHand, state.play.contract);
            handOrder.current = { deal: state.dealNumber, keys: sorted.map(keyOf) };
            return sorted;
        }
        const byKey = new Map(state.yourHand.map((card) => [keyOf(card), card]));
        return kept.keys.filter((key) => byKey.has(key)).map((key) => byKey.get(key)!);
    }, [state]);

    // The cut and the deal, played out once the last hand has been counted;
    // until a seat's packet lands, its cards are not there yet.
    // A hand that has only just been counted — its line on the sheet arrived
    // in this very render — blocks the deal as well. The last trick and the
    // count are put up by an effect a moment later, and without this the cut
    // started in that moment, on top of the last trick.
    const handJustCounted = rowsSeen.current !== null && (state?.sheet.length ?? 0) > rowsSeen.current;
    // The last trick, from the very render that brings the hand's line. The
    // effect above only puts it back after that render, and in between the
    // trick on the table was taken off and drawn again — so the three cards
    // already down played their arrival a second time with the fourth, a
    // flicker at the end of every hand.
    const lastRow = state?.sheet[state.sheet.length - 1];
    const closing = closingTrick
        ?? (handJustCounted && state?.lastTrick && lastRow && state.lastTrick.dealNumber === lastRow.dealNumber
            ? state.lastTrick
            : null);
    const dealt = useDealRun(
        state,
        handJustCounted || !!closingTrick || !!handResult || state?.status === 'FINISHED',
        ORDER,
        (seat) => placeOf(seat, state?.yourSeat ?? null),
    );
    const handOnTable = useMemo(() => {
        if (!dealt.shown) return shownHand;
        let arriving = Math.max(0, dealt.shown.you - dealt.keep.size);
        return shownHand.filter((card) => {
            if (dealt.keep.has(`${card.suit}-${card.rank}`)) return true;
            if (arriving > 0) {
                arriving -= 1;
                return true;
            }
            return false;
        });
    }, [shownHand, dealt.shown, dealt.keep]);

    const seats = useMemo(() => {
        const byPlace = new Map<Place, BelotSeatView>();
        state?.seats.forEach((seat) => byPlace.set(placeOf(seat.seat, state.yourSeat), seat));
        return byPlace;
    }, [state]);

    // A table that has just filled after a search here: who sits where.
    const intro = useMatchIntro(state?.gameId, state?.starting);

    // What each seat has announced this hand, kept at the seat that announced
    // it — a терца is called out from a chair, not printed on the table.
    const announced = useMemo(() => state ? announcementsBySeat(state) : new Map(), [state]);

    // Only what has just been said is shown, and only for a moment. What was
    // said before this screen opened (a reload mid-hand) is taken as already
    // heard, so it is not said a second time.
    const [fresh, setFresh] = useState<Heard[]>([]);
    const heardKeys = useRef<Set<string> | null>(null);
    const fadeTimers = useRef<number[]>([]);
    useEffect(() => () => fadeTimers.current.forEach(window.clearTimeout), []);
    useEffect(() => {
        if (!state) return;
        const now: Heard[] = [];
        announced.forEach((words: string[], seat: BelotSeatName) => words.forEach((word, i) =>
            now.push({ key: `${state.dealNumber}:${seat}:${i}:${word}`, seat, word })));

        if (heardKeys.current === null) {
            heardKeys.current = new Set(now.map((heard) => heard.key));
            return;
        }
        const seen = heardKeys.current;
        const newly = now.filter((heard) => !seen.has(heard.key));
        if (newly.length === 0) return;

        newly.forEach((heard) => seen.add(heard.key));
        // Each word once per seat: two карета are said as one "каре", as the
        // bubble says them as one "Две карета".
        const voiced = new Set<string>();
        newly.forEach((heard) => {
            const once = `${heard.seat}:${heard.word}`;
            if (voiced.has(once)) return;
            voiced.add(once);
            const sound = soundOfAnnouncement(heard.word);
            if (sound) playSound(sound);
        });
        setFresh((shown) => [...shown, ...newly]);
        const said = new Set(newly.map((heard) => heard.key));
        fadeTimers.current.push(window.setTimeout(
            () => setFresh((shown) => shown.filter((heard) => !said.has(heard.key))),
            ANNOUNCED_FOR_MS));
    }, [announced, state]);
    // A card put on the table: one more on it than there was, in the same
    // trick, or the first of a new one. The card that ends a hand never
    // reaches play — it is drawn from lastTrick as the hand closes, so that
    // one is heard as the closing trick goes up. Not on the first state.
    const cardsHeard = useRef<{ trick: string | null; count: number } | undefined>(undefined);
    const onTable = state?.play?.onTable.length ?? 0;
    const trickKey = state?.play ? `${state.dealNumber}:${state.play.trickNo}` : null;
    useEffect(() => {
        if (!state) return;
        const before = cardsHeard.current;
        cardsHeard.current = { trick: trickKey, count: onTable };
        if (before === undefined || trickKey === null) return;
        const more = before.trick === trickKey ? onTable > before.count : onTable > 0;
        if (more) playCardSound();
        // Keyed on the trick and how many are on it: those are what a card changes.
    }, [trickKey, onTable]);
    const closingDeal = closing?.dealNumber ?? null;
    useEffect(() => {
        if (closingDeal === null) return;
        playCardSound();
        // The last trick of the hand is swept too, after its longer hold.
        const sweep = window.setTimeout(playTrickTakenSound, LAST_SWEEP_STARTS_MS);
        return () => window.clearTimeout(sweep);
    }, [closingDeal]);


    // Every bid is said out loud as it is made, the one that closes the auction
    // too (the hold adds it). What was bid before this screen opened is taken
    // as already heard, as the announcements are.
    const bidsHeard = useRef<{ deal: number; count: number } | null>(null);
    useEffect(() => {
        if (!state) return;
        const said = state.bidding?.said ?? [];
        const deal = state.dealNumber ?? -1;
        const before = bidsHeard.current;
        bidsHeard.current = { deal, count: said.length };
        if (before === null) return;
        const from = before.deal === deal ? before.count : 0;
        said.slice(from).forEach((bid) => {
            const sound = soundOfBid(bid);
            if (sound) playSound(sound);
        });
    }, [state]);

    const saying = useMemo(() => {
        const bySeat = new Map<BelotSeatName, string[]>();
        fresh.forEach((heard) => bySeat.set(heard.seat, [...(bySeat.get(heard.seat) ?? []), heard.word]));
        return bySeat;
    }, [fresh]);

    // What each seat said last, kept at the seat that said it. An auction read
    // as four chips around the table is the auction; read as one line naming
    // the best call so far, it is a summary of one.
    // A trick that has just been decided is still being taken, and nobody
    // may lead the next one until it has gone to whoever took it. Counted
    // from when it arrived here, which is never before the server's own
    // pause started, so a card played once this ends is never refused.
    const takenKey = state?.play?.wonBy ? `${state.dealNumber}:${state.play.trickNo}` : null;
    const [settledKey, setSettledKey] = useState<string | null>(null);
    useEffect(() => {
        if (!takenKey) return;
        const settle = window.setTimeout(() => setSettledKey(takenKey), TRICK_TAKEN_MS);
        return () => window.clearTimeout(settle);
    }, [takenKey]);
    const trickBeingTaken = takenKey !== null && settledKey !== takenKey;

    // A trick taken: heard as its cards are swept to whoever took it. Not a
    // trick already taken when the table opened.
    const sweptHeard = useRef<string | null | undefined>(undefined);
    const hasTable = !!state;
    useEffect(() => {
        if (!state) return;
        const before = sweptHeard.current;
        sweptHeard.current = takenKey;
        if (before === undefined || !takenKey || takenKey === before) return;
        const sweep = window.setTimeout(playTrickTakenSound, SWEEP_STARTS_MS);
        return () => window.clearTimeout(sweep);
        // Keyed on the trick taken — one sweep each — and on the table having
        // come at all, so the first one is not taken for one seen on opening.
    }, [takenKey, hasTable]);

    const lastCalls = useMemo(() => {
        const bySeat = new Map<BelotSeatName, HeardCall>();
        state?.bidding?.said.forEach((bid, at) => bySeat.set(bid.seat, { ...bid, at }));
        return bySeat;
    }, [state]);

    if (unavailable) {
        noteUnavailable('BELOT');
        navigate('/', { replace: true });
        return null;
    }

    // Where the player is has not come back yet: a reload mid-game should go
    // straight back to the table, not show the way in for a moment first.
    if (!state && !noTable) {
        return <StatusScreen tone="neutral" icon="cards" title={t('game.connecting')} />;
    }

    // At no table, or at one still short of four: the way in, as at the other
    // two games. Sitting down is the button, and the table is not shown until
    // it is full — the four places filling one by one were a waiting room.
    if (!state || state.status === 'WAITING') {
        const seated = state?.seats.length ?? 0;
        // Computers fill the free seats only once every person at the table
        // has said yes, so nobody is put at a ranked game with a computer
        // for a partner without choosing it.
        const people = state?.seats.filter((seat) => !seat.bot) ?? [];
        const agreed = people.filter((seat) => seat.wantsComputers);
        const iAgreed = agreed.some((seat) => seat.username === username);
        const othersAgreed = agreed.filter((seat) => seat.username !== username);
        return (
            <main className="screen screen--flow">
                <GamePrelude
                    title={t('games.BELOT.title')}
                    rule={t('belot.rule')}
                    Art={BelotArt}
                    isSearching={searching || !!state}
                    onStart={() => startSearch()}
                    onCancel={cancelSearch}
                    onBack={() => navigate('/')}
                    practice={{
                        label: t('game.practice'),
                        note: t('game.practiceNote'),
                        // Through the search, so the socket is up before the
                        // table is announced on it.
                        onPick: () => startSearch(() => askForComputerGame(() => belotService.searchBot(false))),
                    }}
                    fallback={{
                        afterSeconds: BOT_OFFER_SECONDS,
                        title: othersAgreed.length > 0 ? t('belot.fillAskedTitle') : t('belot.notFilling'),
                        text: othersAgreed.length > 0
                            ? t('belot.fillAsked', { names: othersAgreed.map((seat) => seat.username).join(', ') })
                            : people.length > 1 ? t('belot.fillTextShared') : t('belot.fillText'),
                        label: t('belot.fill'),
                        onPick: () => { void belotService.searchBot(true).catch(() => undefined); },
                        askNow: othersAgreed.length > 0,
                        agreed: iAgreed,
                    }}
                    startLabel={t('belot.findTable')}
                    searchingText={iAgreed
                        ? t('belot.searchingAgreed', { n: agreed.length, total: people.length })
                        : seated > 0 ? t('belot.searchingSeated', { n: seated }) : t('belot.searching')}
                />
            </main>
        );
    }

    // Only when there is a chair to be in. Without one the bottom of the
    // table is somebody else's, and naming them as you would be a lie.
    const you = state.yourSeat ? seats.get('you') : undefined;
    // The server's own answer first: before the bidding opens it is the
    // player cutting the deck who is being waited for, not the first bidder.
    const toAct = state.turn?.seat ?? state.play?.toAct ?? state.bidding?.toAct ?? null;

    // What has been called and by whom, kept on the score plate from the
    // moment it is said until the hand is over. It is the one fact a player
    // checks most often and the one they cannot work out from the table.
    const contract = state.play?.contract ?? state.bidding?.highestBid ?? null;
    const declarerSeat = state.play?.declarer ?? state.bidding?.bidder ?? null;
    const declarer = state.seats.find((seat) => seat.seat === declarerSeat)?.username;
    const doubling = state.bidding?.doubling ?? 'NONE';
    const partner = seats.get('partner');
    const ourTeam = state.seats.find((seat) => seat.seat === state.yourSeat)?.team ?? 'NORTH_SOUTH';
    const theirTeam = ourTeam === 'NORTH_SOUTH' ? 'EAST_WEST' : 'NORTH_SOUTH';
    // Whoever is taking the trick on the table: their plate lights up as the
    // pile is swept to them, so the answer is at the chair and not only on
    // the card.
    const takingSeat = closing?.wonBy ?? state.play?.wonBy ?? null;
    // The next hand is dealt the moment the last card of this one falls, but
    // it is only put on the table once this one has been taken and counted —
    // cards arriving under the count read as the table moving on without
    // anyone. And nothing is dealt at all once the game is over.
    const dealing = handJustCounted || !!closing || !!handResult || state.status === 'FINISHED';
    // The cut is not counted as a turn, so it is not warned about.
    const hurrying = myTurn && !dealing && state.cutAt !== null && secondsLeft !== null && secondsLeft <= HURRY_SECONDS;
    // The score as it stood before the hand that is being counted, until its
    // count has been seen and closed: the hand that ends a hand already
    // carries the new totals, and the score bar told the table the outcome
    // while the last trick was still being taken.
    const scored = handJustCounted || !!closing || !!handResult ? beforeLastHand(state) : state;

    return (
        <main className="screen belot">
            {intro.show && state.yourSeat && (
                <MatchIntro
                    line={t('belot.starts')}
                    waitingLine={t('belot.waitingPlayers')}
                    waitingNote={t('belot.noShowNote')}
                    starting={!!state.starting}
                    connected={isConnected}
                    onReady={belotService.ready}
                    onDone={intro.done}
                    players={(['partner', 'left', 'right', 'you'] as Place[]).flatMap((place) => {
                        const seat = seats.get(place);
                        if (!seat) return [];
                        const at: Record<Place, IntroPlace> = { partner: 'top', left: 'left', right: 'right', you: 'bottom' };
                        const note = place === 'you' ? undefined
                            : place === 'partner' ? (seat.bot ? t('belot.partnerBot') : t('belot.partner'))
                            : seat.bot ? t('game.computer') : undefined;
                        return [{ name: seat.username, place: at[place], note, you: place === 'you' }];
                    })}
                />
            )}
            {/* The sheet on the left where it is kept at a table, and the one
                way off the table on the right. There is no third thing up
                here: leaving a hand of belot is conceding it, and a door
                marked otherwise would be a lie about what it does. */}
            <header className="belot__bar">
                {/* The score is kept on paper at a real table, so it is paper
                    here too — and tapping the sheet opens the sheet. */}
                {/* The slot is always as tall as a plate with a contract on
                    it, held open by an invisible copy of one. The plate itself
                    is only as tall as what it says, so it has no empty line
                    before anything is called — and the table under it still
                    does not jump when a hand ends or the first bid comes in. */}
                <div className="belot__score-slot">
                <span className="belot__score belot__score--ghost" aria-hidden="true">
                    <span className="belot__score-col">
                        <span className="belot__side">{t('belot.we')}</span>
                        <span className="belot__points">0</span>
                    </span>
                    <span className="belot__score-col">
                        <span className="belot__side">{t('belot.you')}</span>
                        <span className="belot__points">0</span>
                    </span>
                    <span className="belot__declared">
                        <span className="belot__suit">♠</span>
                        <span className="belot__declared-by">—</span>
                    </span>
                </span>
                <button
                    type="button"
                    className="belot__score"
                    onClick={() => setSheetOpen(true)}
                    aria-label={t('belot.seeSheet')}
                >
                    <span className="belot__score-col">
                        <span className="belot__side">{t('belot.we')}</span>
                        <span className="belot__points">{scoreOf(scored, ourTeam)}</span>
                    </span>
                    <span className="belot__score-col">
                        <span className="belot__side">{t('belot.you')}</span>
                        <span className="belot__points">{scoreOf(scored, theirTeam)}</span>
                    </span>
                    {contract && (
                        <span className="belot__declared">
                            <ContractMark contract={contract} />
                            {doubling !== 'NONE' && (
                                <span className="belot__doubled">
                                    {doubling === 'CONTRA' ? '×2' : '×4'}
                                </span>
                            )}
                            {declarer && <span className="belot__declared-by">{playerName(declarer)}</span>}
                        </span>
                    )}
                    {state.hangingPoints > 0 && (
                        <span className="belot__hanging">{t('belot.hangingN', { n: state.hangingPoints })}</span>
                    )}
                </button>
                </div>
                <div className="belot__bar-actions">
                    <ReactionButton onSend={(code) => { void belotService.react(code).catch(() => undefined); }} />
                    <ReactionLayer
                        shown={reactions}
                        placeOf={(from): ReactionPlace | undefined => {
                            const sat = state.seats.find((seat) => seat.username === from);
                            if (!sat) return undefined;
                            const place = placeOf(sat.seat, state.yourSeat);
                            return place === 'you' ? 'bottom' : place === 'partner' ? 'top' : place;
                        }}
                    />
                    {/* The sound on or off, beside the way out: both are about
                        the session rather than the hand. */}
                    <button
                        type="button"
                        className="round-btn round-btn--quiet"
                        onClick={toggleSound}
                        aria-label={soundOn ? t('game.soundOff') : t('game.soundOn')}
                        aria-pressed={!soundOn}
                    >
                        <Icon name={soundOn ? 'volume' : 'volumeOff'} size={20} />
                    </button>
                    {state.status !== 'FINISHED' && (
                        <button
                            type="button"
                            className="round-btn round-btn--danger"
                            data-exit
                            onClick={() => setConfirmGiveUp(true)}
                            aria-label={t('belot.surrenderLabel')}
                        >
                            <Icon name="x" size={20} />
                        </button>
                    )}
                </div>
            </header>

            <div className="belot__table">
                {(['partner', 'left', 'right'] as Place[]).map((place) => (
                    <Opponent
                        key={place}
                        place={place}
                        seat={seats.get(place)}
                        dealing={dealing}
                        given={dealt.shown?.[place] ?? null}
                        toAct={toAct}
                        taking={!!seats.get(place) && takingSeat === seats.get(place)!.seat}
                        last={!!closing}
                        lastCall={seats.get(place) && lastCalls.get(seats.get(place)!.seat)}
                        announced={seats.get(place) && saying.get(seats.get(place)!.seat)}
                        state={state}
                    />
                ))}

                {/* The middle of the felt, which is where both of these are
                    put down at a table. The three other players sit at the
                    edges of the screen, so the bid panel laid here covers
                    none of them — which is what kept it out of the middle
                    while they were sitting close in around it. */}
                <div className="belot__middle">
                    {closing ? (
                        <Trick
                            cards={closing.cards}
                            wonBy={closing.wonBy}
                            yourSeat={state.yourSeat}
                            last
                        />
                    ) : state.play ? (
                        <Trick
                            cards={state.play.onTable}
                            wonBy={state.play.wonBy}
                            yourSeat={state.yourSeat}
                        />
                    ) : dealt.run ? null : <Bidding state={state} />}
                </div>
                {dealt.run && <DealOverlay key={dealt.run.id} run={dealt.run} onCutDone={dealt.cutDone} serverCutAt={state.cutAt} />}
                {pending && !dealt.run && (
                    <DeclarePanel
                        announcements={announcements}
                        ticked={ticked}
                        onTick={tick}
                        belote={isBeloteCard(pending)
                            ? { suit: pending.suit, say: sayBelote, onToggle: () => setSayBelote((say) => !say) }
                            : undefined}
                        onContinue={() => {
                            send(pending, isBeloteCard(pending) && !sayBelote ? false : undefined);
                            setPending(null);
                        }}
                    />
                )}
            </div>

            <section className="belot__hand" aria-label={t('belot.yourCards')}>
                {/* Your name, and the clock beside it when the table is
                    waiting for you. When it is waiting for somebody else the
                    clock is at their seat instead: one clock, always at the
                    player it is counting for. */}
                <div className="belot__hand-head">
                    {!state.yourSeat && (
                        <p className="belot__you">{t('belot.watching')}</p>
                    )}
                    {you && (
                        <p className={[
                            'belot__you',
                            toAct === you.seat ? 'is-turn' : '',
                            takingSeat === you.seat ? 'is-taking' : '',
                            closing ? 'is-last' : '',
                        ].filter(Boolean).join(' ')}
                        data-reaction-anchor={you.username}
                        >
                            <span className="belot__you-name">{playerName(you.username)}</span>
                            {toAct === you.seat && (
                                <TurnBar startedAt={state.turn?.startedAt} deadline={state.turn?.deadline}
                                         urgentSeconds={URGENT_SECONDS} className="belot__turnbar" />
                            )}
                            {hurrying && hurryClosed === deadline && (
                                <span className="tabular belot__you-seconds" role="timer"
                                      aria-label={tc('common.secondsLeft', secondsLeft)}>
                                    {secondsLeft}
                                </span>
                            )}
                            {!state.play && state.dealerSeat === you.seat && <Dealer />}
                            <SeatBubble
                                lastCall={lastCalls.get(you.seat)}
                                announced={saying.get(you.seat)}
                            />
                        </p>
                    )}
                </div>
                {/* Laid out by the contract only once it is settled. Sorted by
                    the best call so far, the hand rearranged itself under the
                    player's eyes every time somebody raised the bidding. */}
                <Held
                    cards={dealing ? [] : handOnTable}
                    state={state}
                    locked={trickBeingTaken}
                    onPlay={playCard}
                />
            </section>


            {sheetOpen && <BelotScoreSheet state={scored} onClose={() => setSheetOpen(false)} />}

            {confirmGiveUp && (
                <Modal
                    title={t('belot.surrenderTitle')}
                    width="narrow"
                    className="belot sheet"
                    onClose={() => setConfirmGiveUp(false)}
                    actions={
                        <>
                            <Button variant="ghost" onClick={() => setConfirmGiveUp(false)}>
                                {t('game.continue')}
                            </Button>
                            {/* Danger, because it ends the game for two people. */}
                            <Button
                                variant="danger"
                                onClick={() => {
                                    setConfirmGiveUp(false);
                                    void belotService.surrender();
                                }}
                            >
                                {t('belot.surrender')}
                            </Button>
                        </>
                    }
                >
                    {/* What it costs, and whom: the game goes to the other
                        pair, it costs you twice the rating, and your partner
                        is not made to pay for it. */}
                    <p className="sheet__text">
                        {state.friendly
                            ? t('belot.surrenderFriendly')
                            : <>
                                {t('belot.surrenderRanked')}
                                {partner ? t('belot.surrenderPartner', { name: partner.username }) : t('belot.surrenderMate')}
                            </>}
                    </p>
                </Modal>
            )}

            {handResult && (
                <BelotHandResult
                    row={handResult}
                    state={state}
                    ourTeam={ourTeam}
                    onClose={closeHandResult}
                />
            )}

            {/* Santase's "time is running out", without its Continue: here the
                table plays for you when it runs out, and the third time loses
                the game. Not a dialog — a card in reach can be played without
                closing it. It lies over the trick, the bids and the
                announcements, so it can always be closed. */}
            {hurrying && hurryClosed !== deadline && (
                <Hurry
                    key={deadline}
                    onClose={() => setHurryClosed(deadline)}
                    friendly={!!state.friendly}
                    secondsLeft={secondsLeft}
                    missed={myMissed}
                />
            )}

            {missedNote !== null && state.status !== 'FINISHED' && (
                <div key={missedNote} className="game-toast" role="status">
                    {playedForYou(missedNote)}
                </div>
            )}

            {/* After the last hand's own count, not over it: the game is won on
                that hand, and the count is how. */}
            {state.status === 'FINISHED' && (state.winnerTeam || state.forfeit === 'NO_SHOW') && !sheetOpen && !handResult && !closing && (
                <BelotResult
                    state={state}
                    ourTeam={ourTeam}
                    onLeave={() => navigate('/')}
                    onAgain={() => { void belotService.search(); }}
                />
            )}
        </main>
    );
};

/**
 * Somebody else at the table.
 *
 * The same plate whether they are your partner or against you; which of the
 * two they are is said by the ink their name is set in, because a player needs
 * that at a glance and it is not worth a word.
 */
const Opponent: React.FC<{
    place: Place;
    seat?: BelotSeatView;
    toAct: BelotSeatName | null;
    /** Whether the table is between hands, with nothing dealt yet. */
    dealing: boolean;
    /** How many of their cards have been dealt to them so far, while a deal is played out. */
    given: number | null;
    /** Whether the trick on the table is being swept to this seat. */
    taking: boolean;
    /** Whether that trick is the last of the hand. */
    last: boolean;
    lastCall?: HeardCall;
    announced?: string[];
    state: BelotState;
}> = ({ place, seat, toAct, dealing, given, taking, last, lastCall, announced, state }) => (
    <div className={[
        'belot__seat',
        `belot__seat--${place}`,
        seat && toAct === seat.seat ? 'is-turn' : '',
        taking ? 'is-taking' : '',
        last ? 'is-last' : '',
    ].filter(Boolean).join(' ')}
    >
        {/* Behind the plate and partly under it, the way somebody's hand is
            half hidden behind the person holding it. */}
        <Fan cards={dealing ? 0 : Math.min(seat?.cardsLeft ?? 0, given ?? Infinity)} />
        <div className="belot__plate" data-reaction-anchor={seat?.username}>
            <span className="belot__who">
                {/* The computer is marked where its name is: nobody should
                    take it for a person. */}
                {seat?.bot && (
                    <span className="belot__bot" title={t('game.computerTitle')} aria-hidden="true">
                        <Icon name="bot" size={16} />
                    </span>
                )}
                <span className="belot__name">{playerName(seat?.username) ?? t('belot.free')}</span>
                {seat && !state.play && state.dealerSeat === seat.seat && <Dealer />}
                {seat && toAct === seat.seat && (
                    <TurnBar startedAt={state.turn?.startedAt} deadline={state.turn?.deadline}
                             urgentSeconds={URGENT_SECONDS} className="belot__turnbar" label={playerName(seat.username)} />
                )}
            </span>
        </div>
        <SeatBubble lastCall={lastCall} announced={announced} />
    </div>
);

/**
 * The one speech bubble a seat has, and what is in it.
 *
 * A seat says one thing at a time: its call while the bidding is on, else
 * what it has just announced. Both are the same white bubble, because both
 * are something said at the table.
 */
const SeatBubble: React.FC<{
    lastCall?: HeardCall;
    announced?: string[];
}> = ({ lastCall, announced }) => {
    // Keyed on its place in the auction, so a second pass from the same seat
    // is a new bubble and is seen being said, not the old one left standing.
    if (lastCall) return <CallChip key={lastCall.at} bid={lastCall} />;
    return <Announced said={announced} />;
};

/**
 * What somebody is still holding, as the hand it is.
 *
 * Each card carries only its place in the fan, counted out from the middle:
 * --fan-step is -3.5 for the leftmost of eight and 3.5 for the last. What a
 * seat does with that is the stylesheet's business, because the player
 * opposite and the two either side of you hold their cards differently — and
 * a transform written in here would win against the stylesheet whatever it
 * said, being an inline style.
 */
const Fan: React.FC<{ cards: number }> = ({ cards }) => (
    <span className="belot__backs" aria-label={tc('belot.cards', cards)}>
        {Array.from({ length: cards }).map((_, i) => (
            <span
                key={i}
                className="card-back"
                aria-hidden="true"
                style={{
                    '--fan-step': i - (cards - 1) / 2,
                    '--deal-i': i,
                } as React.CSSProperties}
            />
        ))}
    </span>
);

/**
 * Who is dealing, as the marker that sits by their elbow at a table.
 *
 * A round counter rather than the word: it is read once, so it does not want
 * the same room as what somebody has just announced. As a word on a line of
 * its own it put three labels under one player and turned the seat into a
 * list. It shows a fan of dealt cards, not a letter: the Cyrillic Р read as a
 * Latin P.
 *
 * Only while the hand is bid for — the dealer is what tells you who speaks
 * first. Once the cards are being played it answers nothing.
 */
/**
 * Your own last seconds: santase's warning card, printed on the same stock,
 * minus the Continue it offers there: what happens if you do not play. Not
 * a count of the times left — the last time says it is the last.
 *
 * A tap anywhere on it closes it, and the seconds go on beside your name. It
 * keeps its place while it shrinks, so a double tap does not press the pass
 * or the card that was under it.
 */
const Hurry: React.FC<{
    secondsLeft: number;
    missed: number;
    friendly: boolean;
    onClose: () => void;
}> = ({ secondsLeft, missed, friendly, onClose }) => {
    const [leaving, setLeaving] = useState(false);
    const card = useRef<HTMLDivElement>(null);
    const close = useRef(onClose);
    close.current = onClose;
    useEffect(() => {
        if (!leaving) return undefined;
        const done = window.setTimeout(() => close.current(), HURRY_LEAVE_MS);
        return () => window.clearTimeout(done);
    }, [leaving]);
    const leave = () => {
        if (leaving) return;
        const from = card.current?.getBoundingClientRect();
        const to = document.querySelector('.belot__you')?.getBoundingClientRect();
        if (from && to) {
            card.current!.style.setProperty('--to-x', `${(to.left + to.right - from.left - from.right) / 2}px`);
            card.current!.style.setProperty('--to-y', `${(to.top + to.bottom - from.top - from.bottom) / 2}px`);
        }
        setLeaving(true);
    };
    // Belot has no Continue - the table plays for you at nought - so the one
    // buzz comes when this clock shows: once per turn, as it mounts.
    useEffect(() => buzzTimeUp(), []);
    const lastTime = missed >= MISSED_TURNS_TO_FORFEIT - 1;
    return (
        <div className={`belot__hurry ${leaving ? 'is-leaving' : ''}`} onClick={leave}>
            <div ref={card} className="lobby sheet urgent belot__hurry-card" role="status">
                <p className="belot__hurry-title">{t('belot.hurryTitle')}</p>
                <div
                    className={`tabular sheet__countdown ${secondsLeft <= 3 ? 'sheet__countdown--critical' : ''}`}
                    role="timer"
                    aria-label={tc('common.secondsLeft', secondsLeft)}
                >
                    {secondsLeft}
                </div>
                <p className="sheet__text">
                    {lastTime
                        ? friendly
                            ? t('belot.lastFriendly')
                            : t('belot.lastRanked')
                        : belotHurry(missed)}
                </p>
                {/* The tap is the box's to hear, wherever on it it lands. */}
                <Button variant="primary" block>{t('common.gotIt')}</Button>
            </div>
        </div>
    );
};

const Dealer: React.FC = () => (
    <span className="belot__dealer" role="img" aria-label={t('belot.deals')} title={t('belot.dealsTitle')}>
        <Icon name="dealer" />
    </span>
);

/**
 * Your own hand, held the way a hand is held: fanned from a point below the
 * bottom of the screen, so the cards lie on an arc rather than a shelf.
 *
 * The turn and the drop of each card are on a wrapper rather than on the card
 * itself. The card lifts when it can be played, and a lift written into the
 * same transform as the fan's turn would have cancelled one or the other.
 */
const Held: React.FC<{
    cards: BelotCard[];
    state: BelotState;
    /** The last trick is still being taken: nothing can be played yet. */
    locked: boolean;
    onPlay: (card: BelotCard) => void;
}> = ({ cards, state, locked, onPlay }) => {
    const middle = (cards.length - 1) / 2;

    // When each card arrived, so only a card that has just been dealt rises
    // into the hand. Leaving the animation on every card replayed it at
    // random: when the hand is re-sorted the browser moves the card in the
    // page, and a moved element starts its animation again from the top.
    const arrived = useRef(new Map<string, number>());
    const now = Date.now();
    const held = new Set(cards.map((card) => `${card.suit}-${card.rank}`));
    arrived.current.forEach((_, key) => { if (!held.has(key)) arrived.current.delete(key); });
    held.forEach((key) => { if (!arrived.current.has(key)) arrived.current.set(key, now); });

    return (
        <div className="belot__cards" data-count={cards.length} data-reaction-avoid>
            {cards.map((card, i) => {
                const step = i - middle;
                const key = `${card.suit}-${card.rank}`;
                const playable = (state.play?.yours ?? []).some(
                    (legal) => legal.suit === card.suit && legal.rank === card.rank);
                const at = arrived.current.get(key) ?? 0;
                const dealt = now - at < DEAL_MS;
                // Turned up one after another within the packet it came in,
                // not by its place in the hand: a packet of three is three
                // turns, not one turn and a long wait.
                const turn = cards.slice(0, i)
                    .filter((other) => arrived.current.get(`${other.suit}-${other.rank}`) === at).length;
                return (
                    <span
                        key={key}
                        className={dealt ? 'belot__held is-dealt' : 'belot__held'}
                        style={{ '--fan-step': step, '--fan-arc': step * step, '--deal-i': turn } as React.CSSProperties}
                    >
                        {/* A card with two sides: it lands showing its back,
                            like the packet it came in, and is turned over. */}
                        <span className="belot__flip">
                            <BelotCardFace
                                card={card}
                                muted={!!state.play && !playable}
                                onPlay={playable && !locked ? () => onPlay(card) : undefined}
                            />
                            {dealt && <span className="card-back belot__flip-back" aria-hidden="true" />}
                        </span>
                    </span>
                );
            })}
        </div>
    );
};

/**
 * What a seat said, in a bubble pointing at the table from that seat.
 *
 * A call is spoken, so it is drawn as speech: it belongs to the player who
 * made it and it is gone when the auction is. A contract is its glyph, the
 * way it is printed on the cards; a pass and a contra are the words, the way
 * they are said.
 */
const CallChip: React.FC<{ bid: BelotBidView }> = ({ bid }) => (
    <span className={`belot__said belot__said--${bid.kind.toLowerCase()}`}>
        {/* The mark and the word: an A or a J alone was read as a card, not
            as без коз or всичко коз. */}
        {bid.kind === 'BID' && bid.contract ? (
            <>
                <span aria-hidden="true"><ContractMark contract={bid.contract} /></span>
                {callWord(bid.contract).charAt(0).toUpperCase() + callWord(bid.contract).slice(1)}
            </>
        ) : callLabel(bid)}
    </span>
);

/** The cards on the table, each shown at the seat that played it. */
const Trick: React.FC<{
    cards: BelotPlayedCard[];
    wonBy: BelotSeatName | null;
    yourSeat: BelotSeatName | null;
    /** The last trick of the hand, held a little longer: it decides the ten. */
    last?: boolean;
}> = ({ cards, wonBy, yourSeat, last = false }) => {
    // Once the trick is decided it is swept to whoever took it: held for a
    // moment so all four can see what fell, then gathered towards that chair
    // and gone. The server keeps the finished trick on the table until the
    // winner leads again, which can be the whole of their turn — thirty seconds
    // of a dead trick sitting where the next one is about to be played.
    const collectedBy = wonBy ? placeOf(wonBy, yourSeat) : null;

    return (
        <div className={[
            'belot__trick',
            collectedBy ? `is-collected belot__trick--to-${collectedBy}` : '',
            last ? 'is-last' : '',
        ].filter(Boolean).join(' ')}
        >
            <div className="belot__played">
                {cards.map((played) => (
                    <span
                        key={played.seat}
                        className={[
                            'belot__played-card',
                            `belot__played-card--${placeOf(played.seat, yourSeat)}`,
                            wonBy === played.seat ? 'is-taken' : '',
                        ].filter(Boolean).join(' ')}
                    >
                        <BelotCardFace card={played.card} size="table" />
                    </span>
                ))}
            </div>
        </div>
    );
};

/**
 * What this player may call.
 *
 * Every call is on screen, in its own place, whether it can be made or not:
 * the four suits, the two that beat them, and the two answers. A call that is
 * not available is dimmed rather than removed, so the panel is the same eight
 * places every time and a player can see what contra would cost before it is
 * theirs to say. Pass runs the width of the panel, because it is the call
 * made most often and the one nobody should have to aim at.
 */
const Bidding: React.FC<{ state: BelotState }> = ({ state }) => {
    const bidding = state.bidding;
    if (!bidding || bidding.yours.length === 0) return null;

    const offered = (kind: BelotBidKind, contract: BelotContract | null) =>
        bidding.yours.find((bid) => bid.kind === kind && (bid.contract ?? null) === contract);

    const say = (kind: BelotBidKind, contract: BelotContract | null) => {
        void belotService.bid(kind, contract ?? undefined);
    };

    return (
        <div className="belot__bidding">
            <div className="belot__ladder">
                {LADDER.map((rung) => {
                    const word = rung.contract ? callWord(rung.contract)
                        : rung.kind === 'CONTRA' ? t('belot.contra') : t('belot.recontra');

                    return (
                        <button
                            key={`${rung.kind}-${rung.contract ?? ''}`}
                            type="button"
                            className={`belot__call ${rung.contract ? '' : 'belot__call--double'}`}
                            disabled={!offered(rung.kind, rung.contract)}
                            onClick={() => say(rung.kind, rung.contract)}
                        >
                            {rung.contract
                                ? <ContractMark contract={rung.contract} />
                                : <span className="belot__multiplier">{rung.multiplier}</span>}
                            <span className="belot__call-word">{word}</span>
                        </button>
                    );
                })}
            </div>

            <button
                type="button"
                className="belot__call belot__call--pass"
                disabled={!offered('PASS', null)}
                onClick={() => say('PASS', null)}
            >
                {t('belot.pass')}
            </button>
        </div>
    );
};

function scoreOf(state: BelotState, team: BelotTeam): number {
    return team === 'NORTH_SOUTH' ? state.northSouthScore : state.eastWestScore;
}

/** The table as it stood before its newest line went on the sheet. */
function beforeLastHand(state: BelotState): BelotState {
    const last = state.sheet[state.sheet.length - 1];
    if (!last) return state;
    const toCaller = last.callerScore ?? 0;
    const toOpponents = last.opponentScore ?? 0;
    const northSouth = last.callerTeam === 'NORTH_SOUTH' ? toCaller : toOpponents;
    const eastWest = last.callerTeam === 'EAST_WEST' ? toCaller : toOpponents;
    return {
        ...state,
        northSouthScore: state.northSouthScore - northSouth,
        eastWestScore: state.eastWestScore - eastWest,
        sheet: state.sheet.slice(0, -1),
    };
}

export default BelotGame;
