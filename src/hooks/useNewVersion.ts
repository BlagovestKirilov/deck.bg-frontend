import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

/** How often an open lobby looks for a newer build. */
const CHECK_EVERY_MS = 5 * 60 * 1000;

/**
 * Whether a newer build of the site has been deployed since this page loaded.
 *
 * Compares the build baked into the bundle with /version.json, which every
 * deploy writes beside it. Asked when the screen appears, when the tab comes
 * back into view, and every few minutes. Only the lobby asks — a game in play
 * is never interrupted to reload.
 *
 * The phone apps carry their bundle inside them and update through the store,
 * and the dev server has no version.json: neither asks.
 */
export function useNewVersion(): boolean {
    const [newer, setNewer] = useState(false);

    useEffect(() => {
        if (import.meta.env.DEV || Capacitor.isNativePlatform()) return undefined;

        let stopped = false;
        const check = () => {
            fetch(`/version.json?at=${Date.now()}`, { cache: 'no-store' })
                .then((response) => (response.ok ? response.json() : null))
                .then((data: { version?: unknown } | null) => {
                    if (!stopped && typeof data?.version === 'string' && data.version !== __APP_VERSION__) {
                        setNewer(true);
                    }
                })
                .catch(() => {
                    // Offline, or mid-deploy: the next check will tell.
                });
        };

        check();
        const timer = setInterval(check, CHECK_EVERY_MS);
        const onVisible = () => {
            if (document.visibilityState === 'visible') check();
        };
        document.addEventListener('visibilitychange', onVisible);

        return () => {
            stopped = true;
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, []);

    return newer;
}
