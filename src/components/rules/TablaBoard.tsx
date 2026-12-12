import React from 'react';
import {
    CHECKER_DARK,
    CHECKER_LIGHT,
    POINT_DARK,
    POINT_LIGHT,
    WOOD_FIELD,
    WOOD_FRAME,
} from '../lobby/GameArt';

/**
 * Where the checkers stand when a game of табла starts, seen by the player
 * with the white ones: the same position the server sets up
 * (`BoardState.initial`), drawn in the hub picture's wood.
 *
 * Points are numbered the way the rules below count them — 24 to 1 in the
 * direction white moves, home being 1 to 6 at the bottom right.
 */

/** Checkers on each point at the start: positive white, negative black. */
const START: Record<number, number> = {
    1: -2, 6: 5, 8: 3, 12: -5, 13: 5, 17: -3, 19: -5, 24: 2,
};

const FRAME = 10;
const NUM_BAND = 14;
const COL = 20;
const BAR = 16;
const HALF = COL * 6;
const LEFT_X = FRAME;
const RIGHT_X = FRAME + HALF + BAR;
const WIDTH = RIGHT_X + HALF + FRAME;
const FIELD_TOP = NUM_BAND;
const FIELD_BOTTOM = NUM_BAND + 172;
const HEIGHT = FIELD_BOTTOM + NUM_BAND;
const TRIANGLE = 70;
const R = 8.5;
const STEP = 16;

/** The left edge of a point's column, and whether it hangs from the top. */
function place(point: number): { x: number; top: boolean } {
    if (point <= 6) return { x: RIGHT_X + (6 - point) * COL, top: false };
    if (point <= 12) return { x: LEFT_X + (12 - point) * COL, top: false };
    if (point <= 18) return { x: LEFT_X + (point - 13) * COL, top: true };
    return { x: RIGHT_X + (point - 19) * COL, top: true };
}

const POINTS = Array.from({ length: 24 }, (_, i) => i + 1);

const TablaBoard: React.FC = () => (
    <figure className="rules-board">
        <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            role="img"
            aria-label="Начална позиция: белите имат 2 пула на точка 24, 5 на 13, 3 на 8 и 5 на 6; черните стоят огледално."
        >
            <rect x="0" y="0" width={WIDTH} height={HEIGHT} rx="8" fill={WOOD_FRAME} />
            <rect x={LEFT_X} y={FIELD_TOP} width={HALF} height={FIELD_BOTTOM - FIELD_TOP} fill={WOOD_FIELD} />
            <rect x={RIGHT_X} y={FIELD_TOP} width={HALF} height={FIELD_BOTTOM - FIELD_TOP} fill={WOOD_FIELD} />

            {POINTS.map((point) => {
                const { x, top } = place(point);
                const base = top ? FIELD_TOP : FIELD_BOTTOM;
                const tip = top ? FIELD_TOP + TRIANGLE : FIELD_BOTTOM - TRIANGLE;
                const fill = point % 2 === 0 ? POINT_DARK : POINT_LIGHT;
                return (
                    <g key={point}>
                        <polygon points={`${x},${base} ${x + COL},${base} ${x + COL / 2},${tip}`} fill={fill} />
                        <text
                            x={x + COL / 2}
                            y={top ? NUM_BAND - 4 : HEIGHT - 4}
                            textAnchor="middle"
                            className="rules-board__num"
                        >
                            {point}
                        </text>
                    </g>
                );
            })}

            {Object.entries(START).flatMap(([at, count]) => {
                const point = Number(at);
                const { x, top } = place(point);
                const white = count > 0;
                return Array.from({ length: Math.abs(count) }, (_, k) => (
                    <circle
                        key={`${point}-${k}`}
                        cx={x + COL / 2}
                        cy={top ? FIELD_TOP + R + 0.5 + k * STEP : FIELD_BOTTOM - R - 0.5 - k * STEP}
                        r={R}
                        fill={white ? CHECKER_LIGHT : CHECKER_DARK}
                        stroke={white ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.18)'}
                        strokeWidth="1"
                    />
                ));
            })}
        </svg>
        <figcaption className="rules-board__caption">
            Белите се движат от точка 24 към точка 1. Домът им е долу вдясно, точки 1–6.
            Черните вървят обратно и се прибират горе вдясно.
        </figcaption>
    </figure>
);

export default TablaBoard;
