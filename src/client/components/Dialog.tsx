import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');

const openDialogStack: HTMLElement[] = [];
let previousBodyOverflow: string | null = null;

function isElementVisible(element: HTMLElement): boolean {
  if (element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true') {
    return false;
  }
  const style = window.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') {
    return false;
  }
  return true;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((el) => isElementVisible(el) && !el.closest('[inert]'));
}

export interface DialogProps {
  open?: boolean;
  titleId?: string;
  ariaLabel?: string;
  busy?: boolean;
  sheetOnMobile?: boolean;
  bottomSheet?: boolean;
  backdropClassName?: string;
  dialogClassName: string;
  onClose: () => void;
  children: ReactNode;
}

export function Dialog({
  open = true,
  titleId,
  ariaLabel,
  busy = false,
  sheetOnMobile = false,
  bottomSheet = false,
  backdropClassName,
  dialogClassName,
  onClose,
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousActiveElementRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);

  onCloseRef.current = onClose;
  busyRef.current = busy;

  // Capture the opener during render, before React commits autoFocus children inside the dialog.
  if (open && !wasOpenRef.current && typeof document !== 'undefined') {
    previousActiveElementRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  wasOpenRef.current = open;

  useEffect(() => {
    if (!open) return;

    const dialogEl = dialogRef.current;
    if (!dialogEl) return;
    const dialog: HTMLDivElement = dialogEl;

    const activeOnEffect =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const captured = previousActiveElementRef.current;
    const previousActiveElement =
      captured && !dialog.contains(captured)
        ? captured
        : activeOnEffect && !dialog.contains(activeOnEffect)
          ? activeOnEffect
          : null;

    if (openDialogStack.length === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDialogStack.push(dialog);

    if (!dialog.contains(document.activeElement)) {
      const focusable = getFocusableElements(dialog);
      const firstFocusable = focusable[0];
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        dialog.focus();
      }
    }

    function isTopmostDialog(): boolean {
      return openDialogStack[openDialogStack.length - 1] === dialog;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (!isTopmostDialog()) return;

      if (event.key === 'Escape') {
        if (event.defaultPrevented || busyRef.current) return;
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;

      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // Allow nested non-modal portaled popovers (e.g. DatePickerInput) to handle their own focus
      if (
        activeEl &&
        !dialog.contains(activeEl) &&
        activeEl.closest('[role="dialog"][aria-modal="false"]')
      ) {
        return;
      }

      const focusable = getFocusableElements(dialog);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      if (event.shiftKey) {
        if (!activeEl || activeEl === first || activeEl === dialog || !dialog.contains(activeEl)) {
          event.preventDefault();
          last.focus();
        }
      } else {
        if (!activeEl || activeEl === last || !dialog.contains(activeEl)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);

      const idx = openDialogStack.lastIndexOf(dialog);
      if (idx !== -1) {
        openDialogStack.splice(idx, 1);
      }
      if (openDialogStack.length === 0 && previousBodyOverflow !== null) {
        document.body.style.overflow = previousBodyOverflow;
        previousBodyOverflow = null;
      }

      if (previousActiveElement && previousActiveElement.isConnected) {
        previousActiveElement.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className={[
        'fixed inset-0 z-[60] flex justify-center bg-[var(--scrim)] backdrop-blur-[2px]',
        bottomSheet
          ? 'items-end p-0'
          : sheetOnMobile
            ? 'items-end sm:items-center p-0 sm:p-4'
            : 'items-center p-4',
        backdropClassName ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busyRef.current) {
          onCloseRef.current();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-label={ariaLabel}
        tabIndex={-1}
        className={`focus:outline-none ${dialogClassName}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
