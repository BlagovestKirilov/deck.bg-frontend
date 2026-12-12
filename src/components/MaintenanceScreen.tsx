import React from 'react';
import Brand from './ui/Brand';

interface MaintenanceScreenProps {
    /** Laid over a screen that was already open, rather than standing alone. */
    over?: boolean;
}

/** The fan's angles, left to right; the middle card stays upright. */
const FAN = [-28, -14, 0, 14, 28];

/**
 * What everyone sees while the site is closed for an update - and while the
 * server cannot be reached, which a player cannot tell apart and need not:
 * either way the table is being looked after and will be back.
 *
 * Nothing to press: the gate asks the server by itself and the page opens on
 * its own. The team signs in at /admin, which shows the sign-in form instead. The one moving thing is a hand of cards fanning open and closing.
 */
const MaintenanceScreen: React.FC<MaintenanceScreenProps> = ({ over = false }) => (
    <main
        className={`screen lobby lobby-auth maint${over ? ' maint--over' : ''}`}
        aria-labelledby="maint-title"
        role={over ? 'alertdialog' : undefined}
        aria-modal={over ? true : undefined}
    >
        <header className="lobby-auth__bar"><Brand tone="felt" size="lg" /></header>

        <div className="maint__body">
            <div className="maint__deck" aria-hidden="true">
                {FAN.map((angle) => (
                    <span
                        key={angle}
                        className="card-back maint__card"
                        style={{ '--fan': `${angle}deg` } as React.CSSProperties}
                    />
                ))}
            </div>

            <h1 id="maint-title" className="maint__title">Разбъркваме тестето</h1>
            <p className="maint__lead">
                DECK.bg е в профилактика. Връщаме картите на масата след няколко минути.
            </p>
            <p className="maint__note">Страницата ще се отвори сама.</p>
        </div>

    </main>
);

export default MaintenanceScreen;
