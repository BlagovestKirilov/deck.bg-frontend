import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { gameService } from '../../api/gameService';
import { GameState } from '../../types/game.types';
import { playDealSound, playShuffleSound } from '../../utils/sounds';
import TurnBar from '../ui/TurnBar';
import { t } from '../../i18n';

/** Cards in a сантасе deck, every one of them spread out for the cut. */
const DECK = 24;
/** The cut once chosen: the top part lifted, carried round and put underneath. */
const CUT_MS = 800;
/** Then the spread gathered back into a squared deck to deal from. */
const GATHER_MS = 380;
/** From one packet of three leaving the deck to the next. */
const PACKET_MS = 300;
/** Between the three cards of a packet, so three read as three and not as one. */
const CARD_MS = 45;
/** How long a card takes to cross the table. */
const FLY_MS = 460;
/** After the last packet lands, the trump is turned up beside the deck... */
const TRUMP_AFTER_MS = 200;
/** ...and the rest of the deck is laid across it. */
const PILE_AFTER_MS = 300;
/** How far ahead of a packet's landing its slide is heard. */
const DEAL_SOUND_LEAD_MS = 180;

/** Who a packet is for, as this screen sees the table. */
type Place = 'you' | 'opponent';

/** What of a deal being played out is on the table yet. */
export interface DealShown {
    you: number;
    opponent: number;
    /** 0 the deck is still in the dealer's hand; 1 the trump is up; 2 the deck lies across it. */
    table: 0 | 1 | 2;
}

export interface DealRun {
    id: string;
    /** Spread for the cut, waiting to be cut, or being dealt from. */
    phase: 'cut' | 'deal';
    cutterIsYou: boolean;
    cutterName: string;
    dealerName: string;
    /** The cutter's packets first: they lead, and are dealt to first. */
    packets: Place[];
}

export interface SantaseDealt {
    run: DealRun | null;
    /** What of the deal is on the table yet, while it is being played out or waits to be; null otherwise. */
    shown: DealShown | null;
    cutDone: () => void;
}

function reducedMotion(): boolean {
    return typeof window !== 'undefined'
        && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The cut and the deal of a сантасе hand, played out on the table as the
 * server has already done them.
 *
 * Every deal waits to be cut. The first deal's cutter is drawn by lot; after
 * that the loser of the last deal cuts, and leads. The other deals: three to
 * the cutter, three to himself, three and three again; then the trump is
 * turned up beside the deck and the rest laid across it. Each hand's cards
 * appear as their packet lands.
 *
 * The cut is real - nothing is played until it is made, and the server makes
 * it for a player who takes too long - but where it is made changes nothing:
 * the cards were dealt before the deck was spread.
 *
 * Only for a deal this screen saw arrive: a reload in the middle of a deal
 * shows the table as it is. With reduced motion the spread is still there to
 * be cut, and the cards are simply there after it.
 *
 * @param blocked the last deal's result is still being shown, so the next
 *                one is not put on the table yet
 */
export function useSantaseDeal(state: GameState | null, blocked: boolean, username: string): SantaseDealt {
    const [run, setRun] = useState<DealRun | null>(null);
    const [shown, setShown] = useState<DealShown | null>(null);
    const seen = useRef<{ game: string; deal: number } | null>(null);
    const timers = useRef<number[]>([]);
    const clearTimers = () => {
        timers.current.forEach(window.clearTimeout);
        timers.current = [];
    };
    useEffect(() => clearTimers, []);

    const finish = useCallback(() => {
        clearTimers();
        setRun(null);
        setShown(null);
    }, []);

    const deal = useCallback((packets: Place[]) => {
        clearTimers();
        if (reducedMotion()) {
            finish();
            return;
        }
        const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
        packets.forEach((place, i) => {
            const lands = i * PACKET_MS + 2 * CARD_MS + FLY_MS;
            at(lands - DEAL_SOUND_LEAD_MS, playDealSound);
            at(lands, () => setShown((now) => now && { ...now, [place]: now[place] + 3 }));
        });
        const lastLands = (packets.length - 1) * PACKET_MS + 2 * CARD_MS + FLY_MS;
        const trumpLands = lastLands + TRUMP_AFTER_MS + FLY_MS;
        const pileLands = trumpLands + PILE_AFTER_MS + FLY_MS;
        at(trumpLands - DEAL_SOUND_LEAD_MS, playDealSound);
        at(trumpLands, () => setShown((now) => now && { ...now, table: 1 }));
        at(pileLands - DEAL_SOUND_LEAD_MS, playDealSound);
        at(pileLands, () => setShown((now) => now && { ...now, table: 2 }));
        at(pileLands + 150, finish);
    }, [finish]);

    const cutDone = useCallback(() => {
        setRun((current) => {
            if (!current || current.phase !== 'cut') return current;
            deal(current.packets);
            return { ...current, phase: 'deal' };
        });
    }, [deal]);

    const gameId = state?.gameId ?? null;
    const dealNumber = state?.dealNumber ?? 0;
    const awaitingCut = !!state?.awaitingCut;

    useEffect(() => {
        if (!state || !gameId || blocked) return;
        const prev = seen.current;
        seen.current = { game: gameId, deal: dealNumber };
        // A table opened in the middle of a deal is shown as it is; only a
        // deck still waiting to be cut is spread for its cut.
        const fresh = prev && prev.game === gameId ? prev.deal !== dealNumber : awaitingCut;
        if (!fresh || state.winnerUsername) return;

        const opponent = state.firstPlayerUsername === username ? state.secondPlayerUsername : state.firstPlayerUsername;
        // Until the leader plays, the one on turn is the one who cut.
        const cutterIsYou = state.isOnTurn;
        const cutter: Place = cutterIsYou ? 'you' : 'opponent';
        const dealer: Place = cutterIsYou ? 'opponent' : 'you';
        clearTimers();
        setShown({ you: 0, opponent: 0, table: 0 });
        setRun({
            id: `${gameId}:${dealNumber}`,
            phase: 'cut',
            cutterIsYou,
            cutterName: cutterIsYou ? username : opponent,
            dealerName: cutterIsYou ? opponent : username,
            packets: [cutter, dealer, cutter, dealer],
        });
        playShuffleSound();
        // Keyed on the deal: that is what a run is for.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gameId, dealNumber, blocked]);

    // The game ended while a deal was being shown: nothing more to show.
    useEffect(() => {
        if (state?.winnerUsername && run) finish();
    }, [state?.winnerUsername, run, finish]);

    // A deal not yet played out on this screen - waiting behind the last
    // deal's result, or for its cut - shows nothing of itself yet.
    const pending = !!state && !!gameId && !state.winnerUsername && (awaitingCut
        || (!!seen.current && seen.current.game === gameId && seen.current.deal !== dealNumber));
    const held: DealShown | null = run ? shown : pending ? { you: 0, opponent: 0, table: 0 } : null;

    return { run, shown: held, cutDone };
}

interface Layout {
    x: number;
    y: number;
    step: number;
    to: Record<Place | 'deck', { dx: number; dy: number }>;
}

/**
 * The deck on the table: spread for the cut, cut, then dealt from.
 *
 * The player cutting chooses where by touching a card in the spread; the
 * other watches it happen. Laid over the screen rather than into the table's
 * layout, so nothing moves while it plays. Where each card goes is measured
 * from the hands and the deck's place as they are drawn, so it lands where it
 * belongs at any screen size.
 */
export const SantaseDealOverlay: React.FC<{
    run: DealRun;
    onCutDone: () => void;
    serverCutAt: number | null;
    /** The cutter's clock, from the server, while the deck waits. */
    cutStartedAt?: string;
    cutDeadline?: string;
}> = ({ run, onCutDone, serverCutAt, cutStartedAt, cutDeadline }) => {
    const anchor = useRef<HTMLSpanElement>(null);
    const [layout, setLayout] = useState<Layout | null>(null);
    const [cutAt, setCutAt] = useState<number | null>(null);
    const choosing = run.cutterIsYou && cutAt === null;

    useLayoutEffect(() => {
        const screen = anchor.current?.closest('.santase-screen') ?? document.body;
        const middle = screen.querySelector('.santase-mid')?.getBoundingClientRect();
        if (!middle) return;
        const x = middle.left + middle.width / 2;
        const y = middle.top + middle.height / 2;
        const centreOf = (selector: string) => {
            const found = screen.querySelector(selector)?.getBoundingClientRect();
            return found ? { x: found.left + found.width / 2, y: found.top + found.height / 2 } : { x, y };
        };
        const spots = {
            you: centreOf('.santase-hand'),
            opponent: centreOf('.opponent-hand'),
            deck: centreOf('.santase-deck-side'),
        };
        const to = Object.fromEntries(Object.entries(spots)
            .map(([place, at]) => [place, { dx: at.x - x, dy: at.y - y }])) as Layout['to'];

        // The spread fits the middle of the table, measured with a card of the
        // size it is drawn at, which is smaller on a phone.
        const probe = document.createElement('span');
        probe.className = 'card-back';
        anchor.current!.appendChild(probe);
        const cardWidth = probe.offsetWidth;
        probe.remove();
        const step = Math.max(2, Math.min(12, (middle.width * 0.9 - cardWidth) / (DECK - 1)));
        setLayout({ x, y, step, to });
    }, [run.id]);

    // The cut is the server's: every screen waits until the player cutting has
    // touched the deck - or the server has cut it for them - and shows the same cut.
    useEffect(() => {
        if (run.phase === 'cut' && cutAt === null && serverCutAt !== null && serverCutAt > 0) {
            setCutAt(serverCutAt);
        }
    }, [run.phase, cutAt, serverCutAt]);

    useEffect(() => {
        if (cutAt === null) return undefined;
        const done = window.setTimeout(onCutDone, reducedMotion() ? 0 : CUT_MS + GATHER_MS + 80);
        return () => window.clearTimeout(done);
    }, [cutAt, onCutDone]);

    if (!layout) {
        return <span ref={anchor} className="santase-deal" style={{ visibility: 'hidden' }} aria-hidden="true" />;
    }

    if (run.phase === 'cut') {
        const middle = (DECK - 1) / 2;
        return (
            <span ref={anchor} className="santase-deal" style={{ left: layout.x, top: layout.y }}>
                <span className="santase-deal__label" role="status">
                    {run.cutterIsYou
                        ? (cutAt === null ? t('deal.cutYou') : t('deal.cutting'))
                        : t('deal.cuts', { name: run.cutterName })}
                    {/* The cutter's time, burning down on both screens, as
                        belot's: when it runs out the deck is cut for them. */}
                    {cutAt === null && cutDeadline && (
                        <TurnBar
                            startedAt={cutStartedAt}
                            deadline={cutDeadline}
                            urgentSeconds={3}
                            className="santase-deal__clock"
                            label={run.cutterName}
                        />
                    )}
                </span>
                {Array.from({ length: DECK }, (_, i) => {
                    const lifted = cutAt !== null && i >= cutAt;
                    const shift = cutAt === null ? 0 : lifted ? -cutAt * layout.step : (DECK - cutAt) * layout.step;
                    const offset = (i - middle) * layout.step;
                    const style = {
                        left: offset,
                        zIndex: i + 1,
                        '--shift': `${shift}px`,
                        '--home': `${-offset}px`,
                        '--i': i,
                    } as React.CSSProperties;
                    const className = [
                        'card-back',
                        'santase-deal__spread',
                        cutAt !== null ? (lifted ? 'is-lifted' : 'is-sliding') : '',
                    ].filter(Boolean).join(' ');
                    return choosing ? (
                        <button
                            key={i}
                            type="button"
                            className={className}
                            style={style}
                            aria-label={t('deal.cutHere', { n: i + 1, total: DECK })}
                            onClick={() => {
                                const at = Math.min(DECK - 2, Math.max(2, i));
                                setCutAt(at);
                                gameService.cut(at).catch(() => undefined);
                            }}
                        />
                    ) : (
                        <span key={i} className={className} style={style} aria-hidden="true" />
                    );
                })}
            </span>
        );
    }

    const lastLeaves = (run.packets.length - 1) * PACKET_MS + 2 * CARD_MS;
    const trumpLeaves = lastLeaves + FLY_MS + TRUMP_AFTER_MS;
    const pileLeaves = trumpLeaves + FLY_MS + PILE_AFTER_MS;
    const deck = layout.to.deck;
    let n = 0;
    return (
        <span ref={anchor} className="santase-deal" style={{ left: layout.x, top: layout.y }} aria-hidden="true">
            <span className="santase-deal__label">
                {run.cutterIsYou ? t('deal.deals', { name: run.dealerName }) : t('deal.youDeal')}
            </span>
            {run.packets.map((place, i) => Array.from({ length: 3 }, (_, j) => {
                const target = layout.to[place];
                n += 1;
                // Thrown, not slid: the top of the arc is pushed off to one
                // side, and each card turns a little its own way in the air.
                const mx = target.dx / 2 - target.dy * 0.2;
                const my = target.dy / 2 + target.dx * 0.2;
                const wobble = ((n * 37) % 25) - 12;
                return (
                    <span
                        key={`${i}-${j}`}
                        className="card-back santase-deal__flying"
                        style={{
                            '--dx': `${target.dx}px`,
                            '--dy': `${target.dy}px`,
                            '--mx': `${mx}px`,
                            '--my': `${my}px`,
                            '--spin': `${wobble}deg`,
                            '--depth': `${(14 - n) * -0.5}px`,
                            zIndex: 30 - n,
                            animationDelay: `${i * PACKET_MS + j * CARD_MS}ms`,
                        } as React.CSSProperties}
                    />
                );
            }))}
            {/* The trump, put down on its side beside the deck's place... */}
            <span
                className="card-back santase-deal__flying"
                style={{
                    '--dx': `${deck.dx}px`,
                    '--dy': `${deck.dy}px`,
                    '--mx': `${deck.dx / 2}px`,
                    '--my': `${deck.dy / 2 - 30}px`,
                    '--rot': '90deg',
                    zIndex: 3,
                    animationDelay: `${trumpLeaves}ms`,
                } as React.CSSProperties}
            />
            {/* ...and the rest of the deck laid across it. */}
            {[0, 1, 2].map((k) => (
                <span
                    key={`pile-${k}`}
                    className="card-back santase-deal__flying"
                    style={{
                        '--dx': `${deck.dx}px`,
                        '--dy': `${deck.dy}px`,
                        '--mx': `${deck.dx / 2}px`,
                        '--my': `${deck.dy / 2 - 30}px`,
                        '--depth': `${-k}px`,
                        zIndex: 2 - k,
                        animationDelay: `${pileLeaves}ms`,
                    } as React.CSSProperties}
                />
            ))}
        </span>
    );
};
