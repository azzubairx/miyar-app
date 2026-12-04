import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './Icons';

interface SheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** A sheet that asks for a decision should not close on a stray backdrop tap. */
  dismissible?: boolean;
}

/**
 * A bottom sheet, the mobile equivalent of a modal. It keeps the page behind
 * it in place, traps the reading order, and respects the home indicator.
 * It renders in a portal so the screen transition cannot clip it.
 */
export default function Sheet({
  open,
  title,
  onClose,
  children,
  dismissible = true,
}: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.documentElement.classList.add('sheet-open');
    const timer = window.setTimeout(() => {
      const focusable = panelRef.current?.querySelector<HTMLElement>(
        'input, button, [href], select, textarea',
      );
      focusable?.focus({ preventScroll: true });
    }, 60);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('sheet-open');
      window.clearTimeout(timer);
    };
  }, [open, onClose, dismissible]);

  if (!open) return null;

  return createPortal(
    <div
      className="sheet-backdrop"
      role="presentation"
      onClick={(event) => {
        if (dismissible && event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={panelRef}>
        <span className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2>{title}</h2>
          {dismissible && (
            <button type="button" className="sheet-close" onClick={onClose} aria-label="إغلاق">
              <CloseIcon size={20} />
            </button>
          )}
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
