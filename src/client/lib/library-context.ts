const RETURN_CONTEXT_KEY = 'my-library:return-context';

export interface SavedReturnContext {
  pathname: string;
  search: string;
  scrollY: number;
}

export function saveReturnContext(pathname: string, search: string, scrollY: number): void {
  try {
    const payload: SavedReturnContext = {
      pathname,
      search,
      scrollY: Math.max(0, Math.round(scrollY)),
    };
    window.sessionStorage.setItem(RETURN_CONTEXT_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage unavailability (private mode / quota).
  }
}

export function peekReturnContext(pathname: string): SavedReturnContext | null {
  try {
    const raw = window.sessionStorage.getItem(RETURN_CONTEXT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedReturnContext>;
    if (
      parsed.pathname !== pathname ||
      typeof parsed.search !== 'string' ||
      typeof parsed.scrollY !== 'number'
    ) {
      return null;
    }
    return {
      pathname: parsed.pathname,
      search: parsed.search,
      scrollY: parsed.scrollY,
    };
  } catch {
    return null;
  }
}

export function clearReturnContext(): void {
  try {
    window.sessionStorage.removeItem(RETURN_CONTEXT_KEY);
  } catch {
    // Ignore storage unavailability.
  }
}

export function isLibraryReturnPath(path: string | undefined): path is string {
  return typeof path === 'string' && (path === '/' || path.startsWith('/biblioteca'));
}
