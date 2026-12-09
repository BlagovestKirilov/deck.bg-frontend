/**
 * The one vibration in the app: your time has run out and the game is
 * waiting on you — santase's and tabla's "still there?" card, belot's last
 * seconds. Nothing else buzzes.
 *
 * Android only: iOS browsers do not vibrate. A browser that refuses (no tap
 * on the page yet) or has no motor is simply skipped.
 */
export function buzzTimeUp(): void {
    try {
        navigator.vibrate?.([80, 60, 80]);
    } catch {
        // Not offered here: no buzz.
    }
}
