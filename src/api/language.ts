import apiClient from './apiClient';
import { Language, setLanguage } from '../i18n';

/**
 * The language picked on screen: the site switches at once, and a signed-in
 * player's profile keeps it — so it follows them to another device, and their
 * emails are written in it. A guest's stays on this device, and goes with the
 * registration.
 *
 * The profile is told in the background. If it cannot be (no connection, an
 * older server), the site has still switched, and the next pick tries again.
 */
export function chooseLanguage(next: Language): void {
    setLanguage(next);
    let signedIn = false;
    try {
        signedIn = !!localStorage.getItem('token');
    } catch {
        // Storage blocked: nobody is signed in on this device.
    }
    if (signedIn) {
        apiClient.put('/user/language', { language: next }).catch(() => undefined);
    }
}
