import { useCallback, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  clearReturnContext,
  peekReturnContext,
  saveReturnContext,
} from '../lib/library-context';

export function useReturnScrollRestoration(loading: boolean) {
  const location = useLocation();
  const restoredScrollRef = useRef(false);

  useEffect(() => {
    if (loading || restoredScrollRef.current) return;
    const saved = peekReturnContext(location.pathname);
    if (!saved) return;

    const targetY = saved.scrollY;
    const frameId = window.requestAnimationFrame(() => {
      restoredScrollRef.current = true;
      window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
      clearReturnContext();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [loading, location.pathname]);

  const onBookOpen = useCallback(() => {
    saveReturnContext(location.pathname, location.search, window.scrollY);
  }, [location.pathname, location.search]);

  return {
    returnTo: `${location.pathname}${location.search}`,
    onBookOpen,
  };
}
