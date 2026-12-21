import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';

function normalizeForTypeahead(value: string): string {
  return value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
}

function getEnabledMenuItems(menu: HTMLElement | null): HTMLButtonElement[] {
  if (!menu) return [];
  return Array.from(
    menu.querySelectorAll<HTMLButtonElement>(
      '[role="menuitem"]:not([disabled]):not([aria-disabled="true"])',
    ),
  );
}

export function useMenuButton() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const pendingFocusRef = useRef<'first' | 'last'>('first');

  const focusMenuItem = useCallback((position: 'first' | 'last') => {
    const items = getEnabledMenuItems(menuRef.current);
    const target = position === 'last' ? items[items.length - 1] : items[0];
    if (target) {
      target.focus();
    } else {
      menuRef.current?.focus();
    }
  }, []);

  const closeMenu = useCallback((options?: { restoreFocus?: boolean }) => {
    if (options?.restoreFocus !== false) {
      triggerRef.current?.focus({ preventScroll: true });
    }
    setOpen(false);
  }, []);

  const openMenu = useCallback(
    (initialFocus: 'first' | 'last' = 'first') => {
      pendingFocusRef.current = initialFocus;
      if (open) {
        focusMenuItem(initialFocus);
        return;
      }
      setOpen(true);
    },
    [focusMenuItem, open],
  );

  const toggleMenu = useCallback(() => {
    if (open) {
      closeMenu({ restoreFocus: true });
    } else {
      pendingFocusRef.current = 'first';
      setOpen(true);
    }
  }, [closeMenu, open]);

  useEffect(() => {
    if (!open) return;
    focusMenuItem(pendingFocusRef.current);
  }, [focusMenuItem, open]);

  useEffect(() => {
    if (!open) return;

    function handleOutsidePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        closeMenu({ restoreFocus: false });
      }
    }

    function handleDocumentKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu({ restoreFocus: true });
      }
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
      document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [closeMenu, open]);

  const handleTriggerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        openMenu('first');
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        openMenu('last');
      }
    },
    [openMenu],
  );

  const handleMenuKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu({ restoreFocus: true });
        return;
      }

      if (event.key === 'Tab') {
        // Move focus back to the trigger synchronously without preventing default
        // so native Tab / Shift+Tab advances from the trigger button cleanly.
        triggerRef.current?.focus({ preventScroll: true });
        setOpen(false);
        return;
      }

      const items = getEnabledMenuItems(menuRef.current);
      if (items.length === 0) return;

      const activeIndex = items.indexOf(document.activeElement as HTMLButtonElement);

      switch (event.key) {
        case 'ArrowDown': {
          event.preventDefault();
          const next = items[(activeIndex + 1) % items.length];
          next?.focus();
          return;
        }
        case 'ArrowUp': {
          event.preventDefault();
          const prevIndex = activeIndex <= 0 ? items.length - 1 : activeIndex - 1;
          items[prevIndex]?.focus();
          return;
        }
        case 'Home': {
          event.preventDefault();
          items[0]?.focus();
          return;
        }
        case 'End': {
          event.preventDefault();
          items[items.length - 1]?.focus();
          return;
        }
        default:
          break;
      }

      if (
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.key.length === 1 &&
        event.key.trim() !== ''
      ) {
        const needle = normalizeForTypeahead(event.key);
        const startIndex = activeIndex === -1 ? 0 : (activeIndex + 1) % items.length;
        for (let offset = 0; offset < items.length; offset++) {
          const item = items[(startIndex + offset) % items.length];
          if (!item) continue;
          const label = normalizeForTypeahead(item.textContent ?? '');
          if (label.startsWith(needle)) {
            event.preventDefault();
            item.focus();
            return;
          }
        }
      }
    },
    [closeMenu],
  );

  return {
    open,
    containerRef,
    triggerRef,
    menuRef,
    closeMenu,
    toggleMenu,
    handleTriggerKeyDown,
    handleMenuKeyDown,
  };
}
