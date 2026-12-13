import apiClient from './apiClient';

/** Answered fast or not at all: a server that takes this long is as good as down. */
const TIMEOUT_MS = 8000;

/** Throws when the server is not up - no answer, a gateway error, a web page. */
export async function checkHealth(): Promise<void> {
    await apiClient.get('/health', { timeout: TIMEOUT_MS });
}

/** Whether an admin has closed the site for an update. */
export async function fetchMaintenance(): Promise<boolean> {
    const { data } = await apiClient.get<{ maintenance?: boolean }>('/maintenance', { timeout: TIMEOUT_MS });
    return data?.maintenance === true;
}

/**
 * Whether the stored session is an admin's, read from the access token's own
 * role claim - no request. The server decides for itself on every call; this
 * only chooses which screen to show.
 */
export function isAdminSession(): boolean {
    return sessionRole() === 'ROLE_ADMIN';
}

/**
 * Whether the stored session is a guest's - a visitor playing the computer
 * without an account. Read from the token, like the admin check.
 */
export function isGuestSession(): boolean {
    return sessionRole() === 'ROLE_GUEST';
}

function sessionRole(): string | null {
    try {
        const token = localStorage.getItem('token');
        if (!token) return null;
        const [, payload] = token.split('.');
        const { role } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
        return typeof role === 'string' ? role : null;
    } catch {
        return null;
    }
}

export { onSiteTrouble, reportSiteTrouble } from './siteTrouble';
