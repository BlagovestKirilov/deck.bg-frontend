import React, { useState } from 'react';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import { friendService } from '../../api/friendService';
import { Friends } from '../../hooks/useFriends';
import { FriendView, TableInviteView, TableRole, TableSeatView } from '../../types/friends.types';
import { CountdownRing, useSecondsLeft } from './countdown';

/** How long a table waits for its last seat: the ring's full turn. */
const GATHER_SECONDS = 180;

/** Where a chair is drawn, once the table is turned so the one looking sits at the bottom. */
type Place = 'you' | 'right' | 'partner' | 'left';

/** The game's own chairs: the host sits south, as the server seats them. */
type Chair = 'SOUTH' | 'NORTH' | 'WEST' | 'EAST';
const CHAIR_OF: Record<TableRole | 'HOST', Chair> = { HOST: 'SOUTH', PARTNER: 'NORTH', LEFT: 'WEST', RIGHT: 'EAST' };
/** The order of play round the table, the same as the belot screen turns it. */
const ORDER: Chair[] = ['NORTH', 'WEST', 'SOUTH', 'EAST'];

/** Where a chair is drawn for the one sitting in another: the table turned as the game will turn it. */
function placeOf(chair: Chair, from: Chair): Place {
    const steps = (ORDER.indexOf(chair) - ORDER.indexOf(from) + ORDER.length) % ORDER.length;
    return (['you', 'right', 'partner', 'left'] as Place[])[steps];
}

/** What the host calls each seat while choosing who sits in it. */
const SEAT_QUESTION: Record<TableRole, string> = {
    PARTNER: 'Кой ще е твой партньор?',
    LEFT: 'Кой да седне вляво?',
    RIGHT: 'Кой да седне вдясно?',
};

type ChairState = 'you' | 'empty' | 'invited' | 'accepted' | 'declined';

interface ChairView {
    name: string | null;
    /** Partner or opponent, said from the point of view of the one looking. */
    label: string;
    state: ChairState;
    /** Chosen to be filled now: its question is the one under the table. */
    active?: boolean;
    onPick?: () => void;
}

const STATE_WORD: Record<Exclude<ChairState, 'you' | 'empty'>, string> = {
    invited: 'поканен',
    accepted: 'прие',
    declined: 'отказа',
};

/**
 * A belot table seen from above: four chairs round the cloth, whoever is
 * looking at the bottom, their partner across, the opponents at the sides —
 * turned the way the game itself will turn it for them. Each chair says who
 * sits in it and where their answer stands.
 */
const MiniTable: React.FC<{ chairs: Record<Place, ChairView>; caption: string }> = ({ chairs, caption }) => (
    <div className="mini-table" role="group" aria-label={caption}>
        <span className="mini-table__cloth" aria-hidden="true" />
        {(['partner', 'left', 'right', 'you'] as Place[]).map((place) => {
            const chair = chairs[place];
            const body = (
                <>
                    <span className="mini-table__name truncate">{chair.name ?? 'Избери'}</span>
                    <span className="mini-table__label">
                        {chair.state === 'accepted' && <Icon name="check" size={14} />}
                        {chair.state === 'declined' && <Icon name="x" size={14} />}
                        {/* The chair's place already says partner or opponent;
                            once answered, the answer is what matters. */}
                        {chair.state === 'you' || chair.state === 'empty' || chair.state === 'invited'
                            ? chair.label
                            : STATE_WORD[chair.state]}
                    </span>
                </>
            );
            const className = [
                'mini-table__chair',
                `mini-table__chair--${place}`,
                `mini-table__chair--${chair.state}`,
                chair.active ? 'mini-table__chair--active' : '',
            ].filter(Boolean).join(' ');
            return chair.onPick ? (
                <button key={place} type="button" className={className} aria-pressed={!!chair.active}
                        onClick={chair.onPick}>
                    {body}
                </button>
            ) : (
                <span key={place} className={className}>{body}</span>
            );
        })}
    </div>
);

/** Partner if across from the one looking, opponent if at their side. */
const labelFor = (place: Place, you: string) =>
    place === 'you' ? you : place === 'partner' ? 'партньор' : 'противник';

const stateOf = (seat: TableSeatView): ChairState =>
    seat.status === 'ACCEPTED' ? 'accepted' : seat.status === 'DECLINED' ? 'declined' : 'invited';

/** The four chairs of a gathered table, as the one at `me` sees them. */
function chairsOf(table: TableInviteView, me: string, pick?: (seat: TableSeatView) => (() => void) | undefined,
                  active?: TableRole | null): Record<Place, ChairView> {
    const mine = table.host === me ? 'HOST' : table.seats.find((seat) => seat.username === me)?.role ?? 'HOST';
    const from = CHAIR_OF[mine];
    const chairs = {} as Record<Place, ChairView>;
    const hostPlace = placeOf('SOUTH', from);
    chairs[hostPlace] = {
        name: table.host,
        label: labelFor(hostPlace, 'ти'),
        state: hostPlace === 'you' ? 'you' : 'accepted',
    };
    table.seats.forEach((seat) => {
        const place = placeOf(CHAIR_OF[seat.role], from);
        chairs[place] = {
            name: seat.username,
            label: labelFor(place, 'ти'),
            state: place === 'you' ? 'you' : stateOf(seat),
            active: active === seat.role,
            onPick: pick?.(seat),
        };
    });
    return chairs;
}

/** Friends who can be asked to a seat now: here, not playing, and not at this table already. */
const freeFriends = (friends: FriendView[], seated: string[]) =>
    friends.filter((friend) => friend.online && !friend.playing && !seated.includes(friend.username));

/** The list under the table that fills the chosen seat. */
const Picker: React.FC<{
    question: string;
    candidates: FriendView[];
    onPick: (username: string) => void;
    busy?: boolean;
}> = ({ question, candidates, onPick, busy }) => (
    <div className="mini-table-picker">
        <p className="mini-table-picker__question">{question}</p>
        {candidates.length === 0 ? (
            <p className="mini-table-picker__empty">
                Няма други свободни приятели на линия. Поканете ги, когато влязат.
            </p>
        ) : (
            <ul className="mini-table-picker__list">
                {candidates.map((friend) => (
                    <li key={friend.username}>
                        <button type="button" className="mini-table-picker__friend" disabled={busy}
                                onClick={() => onPick(friend.username)}>
                            <span className="friends__dot friends__dot--here" aria-hidden="true" />
                            <span className="truncate">{friend.username}</span>
                        </button>
                    </li>
                ))}
            </ul>
        )}
    </div>
);

interface BuilderProps {
    /** You: the bottom chair. */
    me: string;
    /** The friend whose Покани opened this: your partner, until you choose otherwise. */
    first: string;
    friends: FriendView[];
    error: string | null;
    onClose: () => void;
    /** Asks the three; true when it went out. */
    onSend: (partner: string, left: string, right: string) => Promise<boolean>;
}

/**
 * Gathering a belot table: you at the bottom, the friend you invited across
 * from you as your partner, and two more friends at the sides. Tap a chair to
 * choose who sits in it.
 */
export const BelotTableBuilder: React.FC<BuilderProps> = ({ me, first, friends, error, onClose, onSend }) => {
    const [seats, setSeats] = useState<Record<TableRole, string | null>>({ PARTNER: first, LEFT: null, RIGHT: null });
    const [choosing, setChoosing] = useState<TableRole | null>('LEFT');
    const [sending, setSending] = useState(false);

    const seated = Object.values(seats).filter((name): name is string => !!name);
    const ready = seated.length === 3;

    const seatAt = (role: TableRole, username: string) => {
        const next = { ...seats, [role]: username };
        setSeats(next);
        // On to the next empty chair, so three taps fill the table.
        const empty = (['PARTNER', 'LEFT', 'RIGHT'] as TableRole[]).find((r) => !next[r]);
        setChoosing(empty ?? null);
    };

    const chair = (role: TableRole, place: Place): ChairView => ({
        name: seats[role],
        label: labelFor(place, 'ти'),
        state: seats[role] ? 'invited' : 'empty',
        active: choosing === role,
        onPick: () => {
            setSeats({ ...seats, [role]: null });
            setChoosing(role);
        },
    });

    const chairs: Record<Place, ChairView> = {
        you: { name: me, label: 'ти', state: 'you' },
        partner: chair('PARTNER', 'partner'),
        left: chair('LEFT', 'left'),
        right: chair('RIGHT', 'right'),
    };

    return (
        <Modal
            title="Маса за белот"
            width="narrow"
            className="lobby sheet belot-table"
            onClose={onClose}
            actions={
                <>
                    <Button variant="ghost" disabled={sending} onClick={onClose}>Отказ</Button>
                    <Button
                        variant="primary"
                        disabled={!ready}
                        loading={sending}
                        onClick={async () => {
                            setSending(true);
                            const sent = await onSend(seats.PARTNER!, seats.LEFT!, seats.RIGHT!);
                            if (!sent) setSending(false);
                        }}
                    >
                        Покани
                    </Button>
                </>
            }
        >
            <div className="belot-table__body">
                <p className="belot-table__lede">
                    Ти и партньорът срещу двама. Приятелска игра: не влияе на ранга.
                </p>
                <MiniTable chairs={chairs} caption="Масата, която събирате" />
                {choosing && (
                    <Picker
                        question={SEAT_QUESTION[choosing]}
                        candidates={freeFriends(friends, seated)}
                        onPick={(username) => seatAt(choosing, username)}
                    />
                )}
                {error && <p className="friends__error" role="alert">{error}</p>}
            </div>
        </Modal>
    );
};

/**
 * A belot table among friends, on whatever screen is up: asked to a seat, a
 * dialog to answer; gathering one, or sat down at one, a bar at the foot of the
 * screen counting down the three minutes, which opens the table.
 */
const BelotTableCard: React.FC<{ friends: Friends; me: string }> = ({ friends, me }) => {
    const table = friends.page?.table ?? null;
    if (!table) return null;
    const mine = table.seats.find((seat) => seat.username === me);
    if (mine?.status === 'INVITED') return <Invited key={table.id} table={table} me={me} friends={friends} />;
    return <Gathering key={table.id} table={table} me={me} friends={friends} />;
};

const Invited: React.FC<{ table: TableInviteView; me: string; friends: Friends }> = ({ table, me, friends }) => {
    const seconds = useSecondsLeft(table.expiresAt);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const answer = async (change: () => ReturnType<typeof friendService.page>) => {
        setBusy(true);
        const failed = await friends.act(change);
        setError(failed);
        setBusy(false);
    };
    const decline = () => void answer(() => friendService.declineTable(table.id));

    if (seconds === 0) return null;

    return (
        <Modal
            title="Покана за белот"
            width="narrow"
            className="lobby sheet belot-table"
            dismissOnScrim={false}
            onClose={decline}
            actions={
                <>
                    <Button variant="ghost" disabled={busy} onClick={decline}>Откажи</Button>
                    <Button variant="primary" loading={busy}
                            onClick={() => void answer(() => friendService.acceptTable(table.id))}>
                        Приемам
                    </Button>
                </>
            }
        >
            <div className="belot-table__body">
                <p className="challenge__line"><strong>{table.host}</strong> те кани на белот.</p>
                <MiniTable chairs={chairsOf(table, me)} caption="Масата, на която си поканен" />
                <p className="challenge__note">
                    Приятелска игра: не влияе на ранга. Започва, щом и тримата приемат.
                </p>
                <div className="challenge__clock" role="timer" aria-label={`Остават ${seconds} секунди`}>
                    <span className="challenge__fuse" style={{ transform: `scaleX(${seconds / GATHER_SECONDS})` }} />
                </div>
                {error && <p className="friends__error" role="alert">{error}</p>}
            </div>
        </Modal>
    );
};

const Gathering: React.FC<{ table: TableInviteView; me: string; friends: Friends }> = ({ table, me, friends }) => {
    const seconds = useSecondsLeft(table.expiresAt);
    const [open, setOpen] = useState(false);
    const [choosing, setChoosing] = useState<TableRole | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const host = table.host === me;
    // Belot is played by four, so the count is of four: the host is at the
    // table from the start, and each friend who accepts joins them.
    const atTable = 1 + table.seats.filter((seat) => seat.status === 'ACCEPTED').length;

    const run = async (change: () => ReturnType<typeof friendService.page>) => {
        setBusy(true);
        const failed = await friends.act(change);
        setError(failed);
        setBusy(false);
        return failed === null;
    };

    if (seconds === 0) return null;

    // The host may hand any seat nobody has taken yet to another friend.
    const pick = host
        ? (seat: TableSeatView) => (seat.status === 'ACCEPTED' ? undefined : () => setChoosing(seat.role))
        : undefined;
    const seated = [table.host, ...table.seats.filter((seat) => seat.status !== 'DECLINED').map((seat) => seat.username)];

    return (
        <>
            <div className="challenge-bar" role="status" aria-live="polite">
                <CountdownRing seconds={seconds} total={GATHER_SECONDS} />
                <span className="challenge-bar__text">
                    <span className="challenge-bar__who">Маса за белот</span>
                    <span className="challenge-bar__what">{atTable} от 4 на масата</span>
                </span>
                <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Масата</Button>
            </div>

            {open && (
                <Modal
                    title="Маса за белот"
                    width="narrow"
                    className="lobby sheet belot-table"
                    onClose={() => { setOpen(false); setChoosing(null); }}
                    actions={
                        <>
                            <Button
                                variant="ghost"
                                disabled={busy}
                                onClick={async () => {
                                    const left = await run(() => host
                                        ? friendService.cancelTable(table.id)
                                        : friendService.declineTable(table.id));
                                    if (left) setOpen(false);
                                }}
                            >
                                {host ? 'Разтури масата' : 'Стани от масата'}
                            </Button>
                            <Button variant="secondary" onClick={() => { setOpen(false); setChoosing(null); }}>
                                Затвори
                            </Button>
                        </>
                    }
                >
                    <div className="belot-table__body">
                        <p className="belot-table__lede">
                            {host
                                ? 'Играта започва, щом и тримата приемат. Докоснете стол, който още не е приет, за да поканите друг.'
                                : `Масата на ${table.host}. Играта започва, щом и тримата приемат.`}
                        </p>
                        <MiniTable chairs={chairsOf(table, me, pick, choosing)} caption="Масата" />
                        {host && choosing && (
                            <Picker
                                question={SEAT_QUESTION[choosing]}
                                candidates={freeFriends(friends.page?.friends ?? [], seated)}
                                busy={busy}
                                onPick={async (username) => {
                                    if (await run(() => friendService.replaceSeat(table.id, choosing, username))) {
                                        setChoosing(null);
                                    }
                                }}
                            />
                        )}
                        {error && <p className="friends__error" role="alert">{error}</p>}
                    </div>
                </Modal>
            )}
        </>
    );
};

export default BelotTableCard;
