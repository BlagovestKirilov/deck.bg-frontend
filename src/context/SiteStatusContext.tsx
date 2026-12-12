import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { checkHealth, fetchMaintenance, isAdminSession, onSiteTrouble } from '../api/siteStatus';
import { useAuthContext } from './AuthContext';
import MaintenanceScreen from '../components/MaintenanceScreen';

/** How often the server is asked while all is well, and while it is not. */
const OK_RECHECK_MS = 30_000;
const COVERED_RECHECK_MS = 15_000;
/** A server that was up is asked twice before it counts as down, so one dropped request does not cover the site. */
const CONFIRM_AFTER_MS = 3_000;
/** Trouble reported more often than this is one trouble. */
const TROUBLE_EVERY_MS = 4_000;

interface SiteStatusValue {
    /**
     * The maintenance screen is up: the server is down, or an admin closed the
     * site. A game's start screen shows it in its own place (see GamePrelude);
     * a game being played does not.
     */
    covered: boolean;
    /** The site is closed and this is an admin: sent to the update tab instead of the screen. */
    toAdmin: boolean;
}

const SiteStatusContext = createContext<SiteStatusValue>({ covered: false, toAdmin: false });

export const useSiteStatus = (): SiteStatusValue => useContext(SiteStatusContext);

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Two cases, one screen.
 *
 * - The server is down ({@code /health} gives no answer): everyone sees the
 *   maintenance screen.
 * - An admin closed the site ({@code /maintenance}): everyone sees it but a
 *   signed-in admin, who is taken to the admin page's update tab instead -
 *   where the site is opened again, and the only part of it the server
 *   answers an admin while it is closed.
 *
 * Except a game being played: its screen is never covered, so the game - its
 * result and rank change included - plays out. Leaving it for the main screen
 * shows the maintenance screen, and the game's start screen shows it too, so
 * no new game is started.
 *
 * Asked before anything is shown, then every half minute, when the tab is
 * looked at again, on sign-in and sign-out, and at once when a request fails.
 */
export const SiteGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { isAuthenticated } = useAuthContext();
    const { pathname } = useLocation();
    const [known, setKnown] = useState(false);
    const [down, setDown] = useState(false);
    const [maintenance, setMaintenance] = useState(false);
    // The app has been shown once: from then on it stays mounted under the screen.
    const [shown, setShown] = useState(false);

    const downRef = useRef(true);
    const busy = useRef(false);
    const lastTrouble = useRef(0);

    const check = useCallback(async () => {
        if (busy.current) return;
        busy.current = true;
        const tries = downRef.current ? 1 : 2;
        let up = false;
        let closed = false;
        for (let attempt = 0; attempt < tries && !up; attempt++) {
            try {
                await checkHealth();
                closed = await fetchMaintenance();
                up = true;
            } catch {
                if (attempt + 1 < tries) await wait(CONFIRM_AFTER_MS);
            }
        }
        downRef.current = !up;
        setDown(!up);
        if (up) setMaintenance(closed);
        setKnown(true);
        busy.current = false;
    }, []);

    // On opening, and whenever who is signed in changes.
    useEffect(() => {
        void check();
    }, [check, isAuthenticated]);

    const covered = down || maintenance;

    // On a timer, faster while covered so the site comes back soon after it can.
    useEffect(() => {
        if (!known) return undefined;
        const timer = window.setInterval(() => void check(), covered ? COVERED_RECHECK_MS : OK_RECHECK_MS);
        return () => window.clearInterval(timer);
    }, [known, covered, check]);

    // When the tab is looked at again, and when a request found trouble.
    useEffect(() => {
        const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
        const onTrouble = () => {
            const now = Date.now();
            if (now - lastTrouble.current < TROUBLE_EVERY_MS) return;
            lastTrouble.current = now;
            void check();
        };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('online', onVisible);
        const stop = onSiteTrouble(onTrouble);
        return () => {
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('online', onVisible);
            stop();
        };
    }, [check]);

    // A game's own screens stay: the game plays out, and its start screen
    // covers itself. While closed, the admin page stays for an admin, and shows
    // the sign-in form to someone signed out - the team's way in; nothing on
    // the screen points there.
    const admin = isAuthenticated && isAdminSession();
    const onAdminPage = pathname.startsWith('/admin');
    const adminPage = !down && maintenance && onAdminPage && (!isAuthenticated || admin);
    const exempt = pathname.startsWith('/play/') || adminPage;
    // An admin is never shown the screen while the site is closed: the
    // update tab is where it is opened again.
    const closedForAdmin = !down && maintenance && admin;
    const toAdmin = known && closedForAdmin && !exempt;
    const screenUp = known && covered && !exempt && !toAdmin;

    useEffect(() => {
        if (known && !screenUp) setShown(true);
    }, [known, screenUp]);

    if (!known) {
        // One short request: the felt, and nothing on it yet.
        return <main className="screen lobby lobby-auth" aria-busy="true" />;
    }
    if (toAdmin) return <Navigate to="/admin/update" replace />;
    if (screenUp && !shown) return <MaintenanceScreen />;

    return (
        <SiteStatusContext.Provider value={{ covered, toAdmin: closedForAdmin }}>
            <div inert={screenUp} aria-hidden={screenUp || undefined} style={{ display: 'contents' }}>
                {children}
            </div>
            {screenUp && <MaintenanceScreen over />}
        </SiteStatusContext.Provider>
    );
};
