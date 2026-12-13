import React, { useEffect, useId, useRef, useState } from 'react';
import Icon, { IconName } from '../ui/Icon';
import { playerName, useLanguage } from '../../i18n';

export type AccountView = 'stats' | 'settings';

export interface AccountMenuItem {
    key: string;
    icon: IconName;
    label: string;
    onSelect: () => void;
    /** Something waiting for an answer: shown on the item and summed on the name. */
    count?: number;
    /** Read out instead of the label, when the count needs saying too. */
    ariaLabel?: string;
    /** Drawn below a rule: set apart from the player's own pages. */
    apart?: boolean;
    /** Leaves rather than opens something: drawn without the gold. */
    quiet?: boolean;
}

interface AccountMenuProps {
    username: string;
    items: AccountMenuItem[];
}

/**
 * The username in the top bar, opening everything the player has besides the
 * games: their friends, record and settings, for an admin the admin page, and
 * signing out.
 * A menu button: arrows move between the items, Escape and a press outside
 * close it and give focus back to the name.
 */
const AccountMenu: React.FC<AccountMenuProps> = ({ username, items }) => {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const menuId = useId();

    // Opened from the keyboard, the first item takes focus, as in any menu.
    useEffect(() => {
        if (open) itemRefs.current[0]?.focus();
    }, [open]);

    useEffect(() => {
        if (!open) return undefined;
        const onDown = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [open]);

    const waiting = items.reduce((sum, item) => sum + (item.count ?? 0), 0);

    const close = (refocus: boolean) => {
        setOpen(false);
        if (refocus) triggerRef.current?.focus();
    };

    const onMenuKey = (event: React.KeyboardEvent) => {
        const items = itemRefs.current.filter(Boolean) as HTMLButtonElement[];
        const at = items.indexOf(document.activeElement as HTMLButtonElement);
        if (event.key === 'Escape') {
            event.preventDefault();
            close(true);
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            items[(at + step + items.length) % items.length]?.focus();
        } else if (event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            items[event.key === 'Home' ? 0 : items.length - 1]?.focus();
        } else if (event.key === 'Tab') {
            close(false);
        }
    };

    return (
        <div className="account-menu" ref={rootRef}>
            <button
                ref={triggerRef}
                type="button"
                className="btn btn--ghost btn--sm account-menu__trigger"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                aria-label={waiting
                    ? t('hub.openProfileWaiting', { username, count: waiting })
                    : t('hub.openProfile', { username })}
                onClick={() => setOpen((was) => !was)}
                onKeyDown={(event) => {
                    if (event.key === 'ArrowDown' && !open) {
                        event.preventDefault();
                        setOpen(true);
                    }
                }}
            >
                <span className="account-menu__face">
                    <span className="btn__label truncate account-menu__name">{playerName(username)}</span>
                    {waiting > 0 && <span className="account-menu__count tabular" aria-hidden="true">{waiting}</span>}
                    <Icon name="chevronDown" className="account-menu__caret" />
                </span>
            </button>

            {open && (
                <div
                    id={menuId}
                    role="menu"
                    aria-label={t('hub.menuLabel')}
                    className="account-menu__list"
                    onKeyDown={onMenuKey}
                >
                    {items.map((item, index) => (
                        <React.Fragment key={item.key}>
                            {item.apart && <span className="account-menu__rule" role="separator" />}
                            <button
                                ref={(node) => {
                                    itemRefs.current[index] = node;
                                }}
                                type="button"
                                role="menuitem"
                                className={item.quiet ? 'account-menu__item account-menu__item--quiet' : 'account-menu__item'}
                                aria-label={item.ariaLabel}
                                onClick={() => {
                                    close(false);
                                    item.onSelect();
                                }}
                            >
                                <Icon name={item.icon} className="account-menu__icon" />
                                <span className="account-menu__title">{item.label}</span>
                                {!!item.count && (
                                    <span className="account-menu__count tabular" aria-hidden="true">{item.count}</span>
                                )}
                            </button>
                        </React.Fragment>
                    ))}
                </div>
            )}
        </div>
    );
};

export default AccountMenu;
