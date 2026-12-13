import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthContext } from '../context/AuthContext';
import { userService } from '../api/userService';
import { firstTime, takeUnavailableNote } from '../api/unavailable';
import { rankIn, remember as rememberRank } from '../api/rankBaseline';
import { belotService } from '../api/belotService';
import { useAvailableServices } from '../hooks/useAvailableServices';
import { useNewVersion } from '../hooks/useNewVersion';
import { GameKey, GameStats } from '../types/user.types';
import { BelotProfile } from '../types/belot.types';
import { RankMedal, rankName } from './RankBadge';
import Brand from './ui/Brand';
import Button from './ui/Button';
import Icon from './ui/Icon';
import Modal from './ui/Modal';
import Toast from './ui/Toast';
import ProfilePage from './ProfilePage';
import AccountMenu, { AccountView } from './lobby/AccountMenu';
import { GAMES } from './lobby/gameCatalogue';
import { useFriendsContext } from '../context/FriendsContext';
import GuestInvite, { useRegisterFromGuest } from './lobby/GuestInvite';
import FriendsPanel from './friends/FriendsPanel';
import { adoptLanguage, useLanguage } from '../i18n';

/** Set once this tab has offered the newer build. */
const VERSION_SEEN = 'versionNoticeSeen';

/**
 * Picks a game. Deliberately a dumb picker: each game keeps its own lobby, so
 * adding табла moved no lines of the working Santase screen.
 */
const GameHub: React.FC = () => {
    const navigate = useNavigate();
    const { t } = useLanguage();
    const { user, logout, isGuest } = useAuthContext();
    const registerFromGuest = useRegisterFromGuest();
    const [accountView, setAccountView] = useState<AccountView | null>(null);
    // The way to the admin page. Only shown, never trusted: the page asks the
    // server, which reads the role from the database.
    const [isAdmin, setIsAdmin] = useState(false);
    const [confirmLogout, setConfirmLogout] = useState(false);
    const username = user?.username ?? '';

    // Friends: the list and the requests. Held for the whole app, so a
    // challenge reaches this player on any screen; the hub opens the panel.
    const friends = useFriendsContext();
    const [showFriends, setShowFriends] = useState(false);
    // What is waiting for this player's answer: requests and a challenge.
    const waiting = (friends.page?.incoming.length ?? 0) + (friends.page?.incomingChallenge ? 1 : 0);

    // Which games are being offered to this player. Null while nothing is known
    // yet — the first visit in a browser — and then every card is drawn, since
    // the server turns away anything it is not offering anyway.
    const { services } = useAvailableServices();
    const newVersion = useNewVersion();
    // A newer build, offered once per tab; a reload picks it up anyway.
    const [versionNotice, setVersionNotice] = useState(false);
    useEffect(() => {
        if (newVersion && firstTime(VERSION_SEEN)) setVersionNotice(true);
    }, [newVersion]);
    const offered = Array.isArray(services)
        ? GAMES.filter((game) => services.includes(game.key))
        : GAMES;

    // A game screen that was turned away leaves word here. It is said once,
    // out loud and briefly, and then the lobby is just the lobby again.
    const [turnedAwayFrom, setTurnedAwayFrom] = useState(takeUnavailableNote);

    // Each game is rated separately, so the picker shows the record for that
    // game rather than one account-wide number.
    const [stats, setStats] = useState<Partial<Record<GameKey, GameStats>> | null>(null);

    // Belot keeps its own record in its own schema, so it is asked
    // separately — and only when belot is being offered at all, which for
    // now is a handful of testers.
    const [belot, setBelot] = useState<BelotProfile | null>(null);

    useEffect(() => {
        // A guest has no profile: no rank, no record, no saved language.
        if (isGuest) return undefined;
        const controller = new AbortController();
        userService
            .getProfile(controller.signal)
            .then((profile) => {
                if (controller.signal.aborted) return;
                setStats(profile.stats ?? {});
                setIsAdmin(profile.role === 'ADMIN');
                // The account's language wins over this device's: it is what
                // the player chose last, wherever they chose it.
                adoptLanguage(profile.language);

                // The rank each game screen will compare against when a game of
                // its own ends. Recorded here because this profile is already in
                // hand: a game screen that fetched its own would be asking the
                // server the same question twice within a few seconds.
                GAMES.forEach((game) => rememberRank(game.key, rankIn(profile, game.key)));
            })
            .catch(() => {
                // A missing record just means the cards show no rank line; the
                // hub must still be usable offline or on an older server.
            });
        return () => controller.abort();
    }, [isGuest]);

    const offersBelot = offered.some((game) => game.key === 'BELOT');

    useEffect(() => {
        if (!offersBelot || isGuest) return undefined;

        const controller = new AbortController();
        belotService.profile(controller.signal)
            .then((profile) => {
                if (!controller.signal.aborted) setBelot(profile);
            })
            .catch(() => {
                // An older server, or none reachable: the card simply shows no
                // record, which is what a player with no games would see anyway.
            });
        return () => controller.abort();
    }, [offersBelot, isGuest]);

    // screen--flow, not the pinned .screen: the hub scrolls the document, which
    // is what lets a phone pull down to refresh.
    return (
        <main className="screen screen--flow lobby" style={{ alignItems: 'flex-start' }}>
            <div className="hub">
                <nav className="hub-nav" aria-label={t('hub.navLabel')}>
                    {/* Home for a guest is the sign-in card, so the mark ends the
                        guest's visit as the menu's Изход does; a player is
                        already home here, and it takes them back to the top. */}
                    <Brand
                        home={isGuest ? 'start' : 'games'}
                        onHome={isGuest ? logout : () => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    />
                    <div className="hub-nav__actions">
                        {/* Everything besides the games, under the name: friends
                            (with how many wait for an answer), the player's own
                            two pages, for an admin the admin page, and signing out. */}
                        <AccountMenu
                            username={username}
                            items={isGuest ? [
                                // A guest has nothing of an account: the way to
                                // one, and the way out.
                                { key: 'register', icon: 'userPlus', label: t('guest.registerMenu'), onSelect: registerFromGuest },
                                {
                                    key: 'logout',
                                    icon: 'logout',
                                    label: t('guest.exit'),
                                    ariaLabel: t('guest.exitLabel'),
                                    apart: true,
                                    quiet: true,
                                    onSelect: logout,
                                },
                            ] : [
                                {
                                    key: 'friends',
                                    icon: 'users',
                                    label: t('hub.friends'),
                                    count: waiting,
                                    ariaLabel: waiting ? t('hub.friendsWaiting', { count: waiting }) : undefined,
                                    onSelect: () => setShowFriends(true),
                                },
                                { key: 'stats', icon: 'barChart', label: t('hub.menuStats'), onSelect: () => setAccountView('stats') },
                                { key: 'settings', icon: 'sliders', label: t('hub.menuSettings'), onSelect: () => setAccountView('settings') },
                                ...(isAdmin
                                    ? [{ key: 'admin', icon: 'userCog' as const, label: t('hub.admin'), apart: true, onSelect: () => navigate('/admin') }]
                                    : []),
                                // Last and set apart, so it is never pressed for one of the others.
                                {
                                    key: 'logout',
                                    icon: 'logout',
                                    label: t('hub.logout'),
                                    ariaLabel: t('hub.logoutLabel'),
                                    apart: true,
                                    quiet: true,
                                    onSelect: () => setConfirmLogout(true),
                                },
                            ]}
                        />

                    </div>
                </nav>

                <header className="hub__head">
                    <p className="hub__hello">{isGuest ? t('guest.hello') : t('hub.hello', { username })}</p>
                    <h1 className="hub__title">{t('hub.title')}</h1>
                </header>

                {isGuest && <GuestInvite variant="strip" />}

                {/* One popup at a time. */}
                {versionNotice && !turnedAwayFrom && (
                    <Toast
                        tone="info"
                        ms={9000}
                        onDone={() => setVersionNotice(false)}
                        action={{ label: t('hub.reload'), onClick: () => window.location.reload() }}
                    >
                        {t('hub.newVersion')}
                    </Toast>
                )}

                {turnedAwayFrom && (
                    <Toast tone="warning" onDone={() => setTurnedAwayFrom(null)}>
                        {t('hub.unavailable', {
                            game: GAMES.find((game) => game.key === turnedAwayFrom)?.title ?? turnedAwayFrom,
                        })}
                    </Toast>
                )}

                <ul className="hub__games">
                    {offered.map(({ key, title, tagline, Art, path }) => (
                        <li key={key}>
                            <button type="button" className="game-pick" onClick={() => navigate(path)}>
                                <span className="game-pick__art">
                                    <Art />
                                </span>
                                <span className="game-pick__text">
                                    <span className="game-pick__name">{title}</span>
                                    <span className="game-pick__rule">{tagline}</span>
                                    {isGuest ? (
                                        <span className="hub-record hub-record--computer">
                                            <Icon name="bot" size={18} />
                                            {t('guest.computerOnly')}
                                        </span>
                                    ) : key === 'BELOT'
                                        ? belot && <GameRecord stats={belot} />
                                        : stats?.[key] && <GameRecord stats={stats[key]!} />}
                                </span>
                                <span className="game-pick__go" aria-hidden="true">
                                    <Icon name="chevronRight" size={22} />
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>

                <p className="hub__foot">
                    <Link to="/rules">{t('hub.rules')}</Link>
                </p>
            </div>

            {accountView && (
                <ProfilePage
                    key={accountView}
                    view={accountView}
                    username={username}
                    onClose={() => setAccountView(null)}
                />
            )}

            {showFriends && (
                <FriendsPanel
                    friends={friends}
                    me={username}
                    offered={offered.map((game) => game.key)}
                    onClose={() => setShowFriends(false)}
                />
            )}

            {confirmLogout && (
                <Modal
                    title={t('hub.logoutTitle')}
                    width="narrow"
                    className="lobby sheet"
                    onClose={() => setConfirmLogout(false)}
                    actions={
                        <>
                            <Button variant="ghost" onClick={() => setConfirmLogout(false)}>{t('hub.stay')}</Button>
                            {/* Primary, not danger: signing out loses nothing. */}
                            <Button variant="primary" onClick={logout}>{t('hub.logout')}</Button>
                        </>
                    }
                >
                    <p className="sheet__text">{t('hub.logoutText')}</p>
                </Modal>
            )}
        </main>
    );
};

/**
 * The rank line on a game card. Purely presentational — the card itself is the
 * button, so this must not contain one.
 *
 * Belot goes through here too: its record is kept in another schema and asked
 * for separately, but it is the same ladder, so it reads the same on the card.
 */
const GameRecord: React.FC<{ stats: GameStats }> = ({ stats }) => {
    const { tc } = useLanguage();
    const { rank, placementGamesRemaining } = stats;
    const inPlacement = placementGamesRemaining > 0;

    return (
        <span className="hub-record">
            <RankMedal rank={rank} size="small" />
            {inPlacement
                ? tc('ranks.gamesToRank', placementGamesRemaining)
                : rankName(rank)}
        </span>
    );
};

export default GameHub;
