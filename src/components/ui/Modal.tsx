import React, { useCallback, useEffect, useId, useRef } from 'react';
import Icon from './Icon';
import { t } from '../../i18n';

interface ModalProps {
    title?: string;
    /** The dialog's name for screen readers when it has no visible title. */
    label?: string;
    /**
     * Show the corner close button. Default true. Turn it off only when the
     * dialog has its own way out in `actions`; Escape still closes it.
     */
    closeButton?: boolean;
    /** Omit to make the dialog non-dismissible (e.g. a forced choice). */
    onClose?: () => void;
    children: React.ReactNode;
    /** Buttons rendered in the footer row. */
    actions?: React.ReactNode;
    tone?: 'default' | 'danger';
    width?: 'narrow' | 'default' | 'wide';
    /** Close when the scrim behind the dialog is clicked. Default true. */
    dismissOnScrim?: boolean;
    /**
     * Where focus goes on open. 'first' (default) puts it on the first
     * control. 'dialog' puts it on the dialog itself — for a result that is
     * read first, where a ring on one of its buttons reads as that button
     * being chosen already. Tab still reaches every button from there.
     */
    initialFocus?: 'first' | 'dialog';
    className?: string;
}

const FOCUSABLE =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Accessible dialog.
 *
 * - traps Tab inside while open, restores focus to the trigger on close
 * - Escape closes (an escape route is required for every modal)
 * - locks background scroll so the page behind cannot move under the scrim
 * - scrim is opaque enough that foreground text stays legible
 */
const Modal: React.FC<ModalProps> = ({
    title,
    label,
    closeButton = true,
    onClose,
    children,
    actions,
    tone = 'default',
    width = 'default',
    dismissOnScrim = true,
    initialFocus = 'first',
    className = '',
}) => {
    const uid = useId();
    const titleId = `m-${uid}`;
    const dialogRef = useRef<HTMLDivElement>(null);
    const restoreTo = useRef<HTMLElement | null>(null);

    // Remember what had focus, move focus into the dialog, give it back on close.
    useEffect(() => {
        restoreTo.current = document.activeElement as HTMLElement | null;

        const node = dialogRef.current;
        const first = initialFocus === 'first' ? node?.querySelector<HTMLElement>(FOCUSABLE) : null;
        (first ?? node)?.focus();

        const { overflow } = document.body.style;
        document.body.style.overflow = 'hidden';

        return () => {
            document.body.style.overflow = overflow;
            restoreTo.current?.focus?.();
        };
    }, []);

    // Escape is heard on the dialog itself — and also on the page, for when
    // focus has fallen out of it: a button pressed inside can take itself off
    // the screen, which leaves focus on the body, where the dialog's own
    // handler never hears a key. Only the topmost dialog answers, and only
    // while focus is in no dialog at all.
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    useEffect(() => {
        const onPageKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || !onCloseRef.current) return;
            if ((document.activeElement as HTMLElement | null)?.closest('[role="dialog"]')) return;
            const dialogs = document.querySelectorAll('[role="dialog"]');
            if (dialogs[dialogs.length - 1] !== dialogRef.current) return;
            onCloseRef.current();
        };
        document.addEventListener('keydown', onPageKey);
        return () => document.removeEventListener('keydown', onPageKey);
    }, []);

    const onKeyDown = useCallback(
        (e: React.KeyboardEvent) => {
            if (e.key === 'Escape' && onClose) {
                e.stopPropagation();
                onClose();
                return;
            }
            if (e.key !== 'Tab') return;

            const nodes = dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
            if (!nodes || nodes.length === 0) return;

            const first = nodes[0];
            const last = nodes[nodes.length - 1];

            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        },
        [onClose],
    );

    return (
        <div
            className="scrim"
            onMouseDown={(e) => {
                if (dismissOnScrim && onClose && e.target === e.currentTarget) onClose();
            }}
        >
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                aria-label={title ? undefined : label}
                tabIndex={-1}
                onKeyDown={onKeyDown}
                className={[
                    'modal',
                    tone === 'danger' ? 'modal--danger' : '',
                    width === 'narrow' ? 'modal--narrow' : '',
                    width === 'wide' ? 'modal--wide' : '',
                    className,
                ]
                    .filter(Boolean)
                    .join(' ')}
            >
                {(title || (onClose && closeButton)) && (
                    <div className="panel__header">
                        {title ? (
                            <h2
                                id={titleId}
                                className="panel__title"
                                style={tone === 'danger' ? { color: 'var(--danger-bright)' } : undefined}
                            >
                                {title}
                            </h2>
                        ) : (
                            <span />
                        )}
                        {onClose && closeButton && (
                            <button
                                type="button"
                                className="btn btn--icon"
                                onClick={onClose}
                                aria-label={t('common.close')}
                            >
                                <Icon name="close" size={20} />
                            </button>
                        )}
                    </div>
                )}

                <div className="modal__body">{children}</div>

                {actions && <div className="modal__actions">{actions}</div>}
            </div>
        </div>
    );
};

export default Modal;
