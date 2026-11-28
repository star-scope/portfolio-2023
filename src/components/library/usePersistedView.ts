import { useCallback, useEffect, useRef, useState } from 'react';

// Remembers which tab was open and how far down each one was scrolled.
//
// This lives in localStorage rather than with the library itself: it is a
// per-browser convenience, not data worth syncing between devices, and writing
// a scroll offset to Redis on every wheel tick would be absurd. Every access is
// wrapped, because storage throws rather than returning null in a private
// window or with site data blocked.

export type TabId = 'games' | 'goty' | 'books';

const STORAGE_KEY = 'library:view';
const SCROLL_SAVE_MS = 250;
// How long to keep waiting for the page to grow tall enough to hold the
// remembered offset. Cover art loads after the markup, so the document is
// usually short for a few frames after a reload.
const RESTORE_TIMEOUT_MS = 1500;

interface ViewState {
  tab: TabId;
  scroll: Partial<Record<TabId, number>>;
}

function readState(): ViewState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const tab: TabId =
      parsed?.tab === 'goty' || parsed?.tab === 'books' ? parsed.tab : 'games';
    const scroll = parsed?.scroll && typeof parsed.scroll === 'object' ? parsed.scroll : {};
    return { tab, scroll };
  } catch {
    return null;
  }
}

function writeState(state: ViewState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Not being able to remember the view is not worth surfacing.
  }
}

export function usePersistedView(hasAccess: boolean) {
  // Always starts on the default so the server and the first client render
  // agree; the stored tab is applied immediately afterwards, in an effect.
  const [tab, setTab] = useState<TabId>('games');
  const stateRef = useRef<ViewState>({ tab: 'games', scroll: {} });
  // Carries the tab the offset belongs to, not just the number. Restoring the
  // stored tab takes a render, and without this the restore ran against
  // whatever was still on screen, measured that shorter page, and gave up at
  // its bottom before the real content arrived.
  const pendingScroll = useRef<{ tab: TabId; y: number } | null>(null);
  const restored = useRef(false);

  const persist = useCallback(() => writeState(stateRef.current), []);

  // Pull the remembered view in once, after mount.
  useEffect(() => {
    if (!hasAccess || restored.current) return;
    restored.current = true;

    // Taking manual control stops the browser restoring a scroll offset that
    // belonged to a different tab's content.
    try {
      if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    } catch {
      // Leaving it on automatic is survivable.
    }

    const saved = readState();
    if (!saved) return;

    stateRef.current = saved;
    pendingScroll.current = { tab: saved.tab, y: saved.scroll[saved.tab] ?? 0 };
    if (saved.tab !== 'games') setTab(saved.tab);
  }, [hasAccess]);

  // Put the page back where it was, once it is tall enough to go there.
  useEffect(() => {
    if (!hasAccess) return;
    const pending = pendingScroll.current;
    // Wait for the tab this offset was taken on to be the one on screen.
    if (!pending || pending.tab !== tab) return;
    if (pending.y <= 0) {
      pendingScroll.current = null;
      return;
    }

    const target = pending.y;
    const deadline = Date.now() + RESTORE_TIMEOUT_MS;
    let frame = 0;

    const attempt = () => {
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      if (maxY >= target || Date.now() > deadline) {
        window.scrollTo(0, Math.max(0, Math.min(target, maxY)));
        pendingScroll.current = null;
        return;
      }
      frame = requestAnimationFrame(attempt);
    };

    frame = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(frame);
  }, [hasAccess, tab]);

  // Keep the current tab's offset up to date while scrolling.
  useEffect(() => {
    if (!hasAccess) return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    const onScroll = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        // A restore in flight would otherwise be overwritten by the position
        // the page happens to be at while it is still growing.
        if (pendingScroll.current != null) return;
        stateRef.current = {
          ...stateRef.current,
          scroll: { ...stateRef.current.scroll, [stateRef.current.tab]: window.scrollY },
        };
        persist();
      }, SCROLL_SAVE_MS);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (timer) clearTimeout(timer);
    };
  }, [hasAccess, persist]);

  const changeTab = useCallback(
    (next: TabId) => {
      // Bank where the outgoing tab was before its content disappears, then
      // queue the incoming tab's own position.
      stateRef.current = {
        tab: next,
        scroll: { ...stateRef.current.scroll, [stateRef.current.tab]: window.scrollY },
      };
      persist();
      const y = stateRef.current.scroll[next] ?? 0;
      if (y <= 0) {
        pendingScroll.current = null;
        window.scrollTo(0, 0);
      } else {
        pendingScroll.current = { tab: next, y };
      }
      setTab(next);
    },
    [persist]
  );

  return { tab, changeTab };
}
