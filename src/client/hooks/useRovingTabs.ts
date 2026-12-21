import { useCallback, useRef, type KeyboardEvent } from 'react';

export interface UseRovingTabsOptions<T extends string> {
  keys: readonly T[];
  activeKey: T;
  onSelect: (key: T) => void;
}

export function useRovingTabs<T extends string>({
  keys,
  activeKey,
  onSelect,
}: UseRovingTabsOptions<T>) {
  const tabRefs = useRef(new Map<T, HTMLButtonElement>());

  const setTabRef = useCallback(
    (key: T) => (node: HTMLButtonElement | null) => {
      if (node) {
        tabRefs.current.set(key, node);
      } else {
        tabRefs.current.delete(key);
      }
    },
    [],
  );

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (keys.length === 0) return;

      const currentIndex = keys.indexOf(activeKey);
      const isRtl = Boolean(event.currentTarget.closest('[dir="rtl"]'));
      let nextIndex: number | null = null;

      switch (event.key) {
        case 'ArrowRight': {
          const step = isRtl ? -1 : 1;
          nextIndex = ((currentIndex === -1 ? 0 : currentIndex) + step + keys.length) % keys.length;
          break;
        }
        case 'ArrowLeft': {
          const step = isRtl ? 1 : -1;
          nextIndex = ((currentIndex === -1 ? 0 : currentIndex) + step + keys.length) % keys.length;
          break;
        }
        case 'Home':
          nextIndex = 0;
          break;
        case 'End':
          nextIndex = keys.length - 1;
          break;
        default:
          return;
      }

      event.preventDefault();
      const nextKey = keys[nextIndex];
      if (nextKey === undefined) return;

      const nextButton = tabRefs.current.get(nextKey);
      if (nextButton) {
        nextButton.focus();
        nextButton.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      }
      if (nextKey !== activeKey) {
        onSelect(nextKey);
      }
    },
    [activeKey, keys, onSelect],
  );

  return { setTabRef, handleKeyDown };
}
