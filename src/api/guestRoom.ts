import { useSyncExternalStore } from 'react';

/**
 * The server holds only so many guest games at once, and answers a guest's
 * game against the computer with 429 past that. The start screen says so,
 * rather than the button simply coming back.
 */
let full = false;
const listeners = new Set<() => void>();

function set(value: boolean): void {
    if (full === value) return;
    full = value;
    listeners.forEach((listener) => listener());
}

/**
 * Asks for a game against the computer, noting whether the server was full
 * of guests. The answer is passed on as it came.
 */
export function askForComputerGame<T>(ask: () => Promise<T>): Promise<T> {
    set(false);
    return ask().catch((error: unknown) => {
        if ((error as { response?: { status?: number } })?.response?.status === 429) set(true);
        throw error;
    });
}

/** Whether the last game against the computer was turned away for room. */
export function useGuestsFull(): boolean {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => full,
    );
}
