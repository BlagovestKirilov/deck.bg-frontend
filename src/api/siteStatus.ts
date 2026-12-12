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
    const token = localStorage.getItem('token');
    if (!token) return false;
    try {
        const [, payload] = token.split('.');
        const { role } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
        return role === 'ROLE_ADMIN';
    } catch {
        return false;
    }
}

export { onSiteTrouble, reportSiteTrouble } from './siteTrouble';
