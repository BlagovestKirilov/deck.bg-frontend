import React, { useEffect, useRef, useState } from 'react';
import { playPileSound } from '../../utils/sounds';
import { t } from '../../i18n';

/** For a cut made on another screen, the deck first opens where it was made. */
const OPEN_MS = 160;
/** The two packets drawn apart, crossed, and the bottom one landed on top. */
const CUT_MS = 900;
/** How far into that the packets meet, as in the cut-under keyframes. */
const LANDS_AT = 0.9;
/** The squared deck seen for a moment before it is dealt from. */
const REST_MS = 40;
/** How far off the deck a finger may slide and still be cutting it. */
const SLACK_PX = 28;
/** Fewer cards than this cannot be cut off either end. */
const MIN_PACKET = 2;

function reducedMotion(): boolean {
    return typeof window !== 'undefined'
        && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * A deck spread out to be cut, at belot's table and at сантасе's.
 *
 * It opens under the finger, or the mouse, where it is going to be cut, and is
 * cut there when let go of; a finger slid off the deck cuts nothing. Then the
 * two packets are drawn apart and the bottom one put on top - as one movement
 * each, squared, and not card by card. By keyboard every card is a button.
 *
 * Placed by its parent, whose `.card-back` rule says how big a card is.
 */
const CutDeck: React.FC<{
    count: number;
    /** From one card of the spread to the next, and the size of a card, in pixels. */
    step: number;
    card: { width: number; height: number };
    /** The height of the squared deck, so that the one dealt from takes its place unseen. */
    depth: number;
    /** This player is the one cutting. */
    yours: boolean;
    /** Where the server says it was cut; null or 0 while it waits. */
    serverCutAt: number | null;
    onCut: (at: number) => void;
    onDone: () => void;
    /** What is said over the deck, before the cut is made and after. */
    label: (made: boolean) => React.ReactNode;
}> = ({ count, step, card, depth, yours, serverCutAt, onCut, onDone, label }) => {
    const [aim, setAim] = useState<number | null>(null);
    const [cut, setCut] = useState<{ at: number; wait: number } | null>(null);
    const made = useRef(false);
    const strip = useRef<HTMLSpanElement>(null);
    const choosing = yours && !cut;

    // The cut is the server's: every screen waits until the player cutting has
    // touched the deck - or the server has cut it for them - and shows the same.
    useEffect(() => {
        if (made.current || !serverCutAt || serverCutAt < 0) return;
        made.current = true;
        setAim(serverCutAt);
        setCut({ at: serverCutAt, wait: OPEN_MS });
    }, [serverCutAt]);

    useEffect(() => {
        if (!cut) return undefined;
        if (reducedMotion()) {
            const now = window.setTimeout(onDone, 0);
            return () => window.clearTimeout(now);
        }
        const lands = window.setTimeout(playPileSound, cut.wait + CUT_MS * LANDS_AT);
        const done = window.setTimeout(onDone, cut.wait + CUT_MS + REST_MS);
        return () => {
            window.clearTimeout(lands);
            window.clearTimeout(done);
        };
    }, [cut, onDone]);

    const clamp = (at: number) => Math.min(count - MIN_PACKET, Math.max(MIN_PACKET, at));
    const make = (at: number) => {
        if (made.current) return;
        made.current = true;
        setAim(at);
        setCut({ at, wait: 0 });
        onCut(at);
    };

    const middle = (count - 1) / 2;
    /** Where the deck would be cut from here; null off the deck. */
    const under = (event: React.PointerEvent): number | null => {
        const box = strip.current!.getBoundingClientRect();
        const off = event.clientX < box.left - SLACK_PX || event.clientX > box.right + SLACK_PX
            || event.clientY < box.top - SLACK_PX || event.clientY > box.bottom + SLACK_PX;
        // The card whose near edge is closest: that edge is where it opens.
        const x = event.clientX - (box.left + box.width / 2);
        return off ? null : clamp(Math.round((x + card.width / 2) / step + middle));
    };

    const gap = Math.min(12, card.width * 0.22);
    const thickness = depth / (count - 1);

    return (
        <>
            {label(!!cut)}
            {Array.from({ length: count }, (_, i) => {
                const offset = (i - middle) * step;
                const top = aim !== null && i >= aim;
                const style: Record<string, string | number> = {
                    left: `${offset}px`,
                    zIndex: i + 1,
                    '--i': i,
                    // Back to the middle of the spread, whence it opened and
                    // where the two packets meet again.
                    '--home': `${-offset}px`,
                };
                if (aim !== null) style.translate = top ? `${gap}px ${-gap / 2}px` : `${-gap}px 0`;
                if (cut) {
                    const inPacket = top ? i - cut.at : i;
                    const after = top ? inPacket : count - cut.at + i;
                    style['--apart'] = `${(top ? 0.75 : -0.75) * card.width}px`;
                    style['--level'] = `${-inPacket * thickness}px`;
                    style['--rest'] = `${-after * thickness}px`;
                    style['--arc'] = `${card.height * 0.5}px`;
                    style['--z'] = i + 1;
                    style['--z-after'] = after + 1;
                    style['--cut-for'] = `${CUT_MS}ms`;
                    style['--cut-wait'] = `${cut.wait}ms`;
                }
                const className = `card-back cut-deck__card${cut ? (top ? ' is-top' : ' is-under') : ''}`;
                return choosing ? (
                    <button
                        key={i}
                        type="button"
                        className={className}
                        style={style as React.CSSProperties}
                        aria-label={t('deal.cutHere', { n: i + 1, total: count })}
                        onFocus={() => setAim(clamp(i))}
                        onBlur={() => !made.current && setAim(null)}
                        onClick={() => make(clamp(i))}
                    />
                ) : (
                    <span key={i} className={className} style={style as React.CSSProperties} aria-hidden="true" />
                );
            })}
            {/* What a finger touches: the cards move away from it as the deck opens, this does not. */}
            {choosing && (
                <span
                    ref={strip}
                    className="cut-deck__touch"
                    aria-hidden="true"
                    style={{ width: (count - 1) * step + card.width, height: card.height }}
                    onPointerDown={(event) => {
                        if (event.button !== 0) return;
                        event.currentTarget.setPointerCapture(event.pointerId);
                        setAim(under(event));
                    }}
                    onPointerMove={(event) => {
                        if (event.pointerType === 'mouse' || event.currentTarget.hasPointerCapture(event.pointerId)) {
                            setAim(under(event));
                        }
                    }}
                    onPointerUp={(event) => {
                        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                        const at = under(event);
                        if (at === null) setAim(null);
                        else make(at);
                    }}
                    onPointerCancel={() => !made.current && setAim(null)}
                    onPointerLeave={() => !made.current && setAim(null)}
                />
            )}
        </>
    );
};

export default CutDeck;
