import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import Head from 'next/head';
import { Toaster, toast } from 'sonner';
import type { GetServerSideProps } from 'next';

// The lock screen is the same one the work page uses; sharing the stylesheet
// keeps the two gates visually identical instead of drifting apart.
import lockStyles from './work.module.css';
import styles from '../src/components/library/library.module.css';

import GamesTab from '../src/components/library/gamesTab';
import GotyTab from '../src/components/library/gotyTab';
import BooksTab from '../src/components/library/booksTab';
import TooltipLayer from '../src/components/library/tooltipLayer';
import { usePersistedView, type TabId } from '../src/components/library/usePersistedView';
import { LIBRARY_COOKIE_NAME, isValidLibraryAccessToken } from '../src/lib/libraryAuth';
import { readLibrary } from '../src/lib/libraryStore';
import { EMPTY_LIBRARY, type GotyByYear, type LibraryData, type LibraryGame } from '../src/lib/libraryTypes';
import type { LibraryBook } from '../src/lib/bookTypes';

interface LibraryPageProps {
  initialHasAccess: boolean;
  initialData: LibraryData | null;
}

export const getServerSideProps: GetServerSideProps<LibraryPageProps> = async (context) => {
  const hasAccess = isValidLibraryAccessToken(context.req.cookies[LIBRARY_COOKIE_NAME]);

  // Nothing about the collection reaches the browser without a valid cookie,
  // so the password is doing real work rather than hiding rendered markup.
  let initialData: LibraryData | null = null;
  if (hasAccess) {
    try {
      initialData = await readLibrary();
    } catch {
      initialData = { ...EMPTY_LIBRARY };
    }
  }

  return { props: { initialHasAccess: hasAccess, initialData } };
};

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const SAVE_DEBOUNCE_MS = 800;

// useLayoutEffect has nothing to do on the server and says so, loudly, every
// time this page is rendered there.
const useMeasureEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const LibraryPage: React.FC<LibraryPageProps> = ({ initialHasAccess, initialData }) => {
  const [hasAccess, setHasAccess] = useState(initialHasAccess);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<LibraryData>(initialData ?? EMPTY_LIBRARY);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  // Which tab is open and where each one was scrolled to, kept across reloads.
  const { tab, changeTab } = usePersistedView(hasAccess);

  // What storage is known to hold. Comparing against this is what decides
  // whether there is anything to save, rather than a "skip the first run" flag:
  // StrictMode double-invokes effects in development, so such a flag let the
  // second run mark a freshly loaded page dirty and write it straight back.
  // Comparing also means an edit that is undone stops being a pending write.
  const lastSaved = useRef<string>(JSON.stringify(initialData ?? EMPTY_LIBRARY));
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---- tab motion ----
  //
  // The underline is one bar that slides to whichever tab is open, and the
  // panel underneath arrives from the side it would have been sitting on.
  // Both need to know which way the move went, so the direction is worked out
  // where the click happens rather than by comparing renders: refs set just
  // before setTab are already correct by the time React renders the new tab,
  // and StrictMode rendering twice cannot make them disagree with each other.
  const tabButtons = useRef<Record<TabId, HTMLButtonElement | null>>({
    games: null,
    goty: null,
    books: null,
  });
  const ink = useRef<HTMLSpanElement | null>(null);
  const inkPlaced = useRef(false);
  // Stays false until a tab is actually clicked, so neither the first paint
  // nor the tab restored from the last visit animates in.
  const switched = useRef(false);

  const goToTab = (next: TabId) => {
    if (next === tab) return;
    switched.current = true;
    changeTab(next);
  };

  useMeasureEffect(() => {
    const bar = ink.current;
    if (!bar) return;

    const place = () => {
      const button = tabButtons.current[tab];
      const row = bar.parentElement;
      if (!bar || !button || !row) return;

      // Under the label, not under the button: the button is 14px of padding
      // wider on each side, and 0.3em of letter-spacing is added after the
      // last letter as well as between them, so a bar drawn to the button's
      // box sits noticeably right of the word it belongs to.
      const range = document.createRange();
      range.selectNodeContents(button);
      const label = range.getBoundingClientRect();
      range.detach();

      const trailing = parseFloat(window.getComputedStyle(button).letterSpacing) || 0;
      const left = label.left - row.getBoundingClientRect().left;
      const width = Math.max(1, label.width - trailing);

      bar.style.width = `${width}px`;
      bar.style.transform = `translateX(${left}px)`;
    };

    place();

    if (!inkPlaced.current) {
      inkPlaced.current = true;
      // One frame later, or the bar would travel out of the left edge on load
      // as though a tab had just been clicked.
      requestAnimationFrame(() => bar.classList.add(styles.tabInkReady));
    }

    // The labels are letter-spaced in the page font; until it loads they are
    // measured in the fallback and the bar lands a few pixels short.
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts?.ready) fonts.ready.then(place).catch(() => undefined);

    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [tab, hasAccess]);

  const handlePasswordSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const entered = (e.target as any).password.value;

    if (entered.trim() === '') {
      toast.dismiss();
      toast.error('Please enter a password');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: entered }),
      });

      if (response.ok) {
        const body = await response.json();
        const unlocked: LibraryData = body.data ?? EMPTY_LIBRARY;
        lastSaved.current = JSON.stringify(unlocked);
        setData(unlocked);
        setHasAccess(true);
        if (body.warning) {
          toast.dismiss();
          toast.error(`Unlocked, but storage is unavailable: ${body.warning}`);
        }
      } else {
        const body = await response.json().catch(() => ({}));
        toast.dismiss();
        toast.error(body?.error === 'Incorrect password' ? 'Password Incorrect' : body?.error || 'Could not unlock');
      }
    } catch {
      toast.dismiss();
      toast.error('Something went wrong, please try again');
    } finally {
      setSubmitting(false);
    }
  };

  const save = useCallback(async (serialized: string) => {
    setSaveState('saving');
    try {
      const response = await fetch('/api/library/data', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: serialized,
      });
      if (response.ok) {
        lastSaved.current = serialized;
        setSaveState('saved');
      } else {
        setSaveState('error');
      }
    } catch {
      setSaveState('error');
    }
  }, []);

  useEffect(() => {
    if (!hasAccess) return;

    const serialized = JSON.stringify(data);
    if (serialized === lastSaved.current) return;

    setSaveState('dirty');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => save(serialized), SAVE_DEBOUNCE_MS);

    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [data, hasAccess, save]);

  // A debounced save can still be pending when the tab closes, and losing an
  // edit silently would be worse than a browser prompt.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (saveState === 'dirty' || saveState === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveState]);

  const setGames = useCallback((games: LibraryGame[]) => setData((d) => ({ ...d, games })), []);
  const setGoty = useCallback((goty: GotyByYear) => setData((d) => ({ ...d, goty })), []);
  const setBooks = useCallback((books: LibraryBook[]) => setData((d) => ({ ...d, books })), []);

  // When an entry is repointed at a different database record its id changes,
  // and any GOTY pick still holding the old id would quietly stop matching the
  // library, losing its platform suggestions and its "in library" marker.
  const handleGameReplaced = useCallback(
    (oldId: string, next: { id: string; name: string; cover: string | null }) => {
      setData((d) => {
        const goty: GotyByYear = {};
        for (const [year, picks] of Object.entries(d.goty)) {
          goty[year] = picks.map((p) =>
            p.gameId === oldId ? { ...p, gameId: next.id, name: next.name, cover: next.cover } : p
          );
        }
        return { ...d, goty };
      });
    },
    []
  );

  // Removing a game has to take its GOTY picks with it. Left behind, the slot
  // still showed the game and clicking it asked for a page that no longer
  // existed, which answered 404. Both halves move in one commit so no render
  // ever sees a pick without its game.
  const handleGameRemoved = useCallback((id: string) => {
    setData((d) => {
      const goty: GotyByYear = {};
      for (const [year, picks] of Object.entries(d.goty)) {
        const kept = picks
          .filter((p) => p.gameId !== id)
          .sort((a, b) => a.rank - b.rank)
          .map((p, i) => ({ ...p, rank: i + 1 }));
        if (kept.length > 0) goty[year] = kept;
      }
      return { ...d, games: d.games.filter((g) => g.id !== id), goty };
    });
  }, []);

  const saveLabel: Record<SaveState, string> = {
    idle: '',
    dirty: 'UNSAVED',
    saving: 'SAVING',
    saved: 'SAVED',
    error: 'SAVE FAILED',
  };

  const head = (
    <Head>
      <title>Library</title>
      {/* Unlisted rather than secret, but there is no reason for it to turn up
          in a search result for his name. */}
      <meta name="robots" content="noindex, nofollow" />
    </Head>
  );

  if (!hasAccess) {
    return (
      <>
        {head}
        <div className={lockStyles.passwordWrapper}>
          <img id="logo" src="/images/Logo.png" alt="Logo" />
          <h1 id="section1">PLEASE ENTER PASSWORD</h1>
          <form className={lockStyles.form} onSubmit={handlePasswordSubmit}>
            <input className={lockStyles.input} id="section2" type="password" name="password" />
            <div className={lockStyles.buttonWrapper} id="section3">
              <button className={lockStyles.button} type="submit" disabled={submitting}>
                SUBMIT
              </button>
            </div>
          </form>
          <Toaster
            toastOptions={{ className: 'toast' }}
            position="top-right"
            richColors
            closeButton
            theme="dark"
          />
        </div>
      </>
    );
  }

  return (
    <>
      {head}
      <div className={styles.page}>
        <div className={styles.topBar}>
          <h1 className={styles.pageTitle}>LIBRARY</h1>
          <span
            className={`${styles.saveState} ${saveState === 'dirty' ? styles.saveStateDirty : ''} ${
              saveState === 'error' ? styles.saveStateError : ''
            }`}
          >
            {saveLabel[saveState]}
          </span>
        </div>

        <div className={styles.tabs}>
          <button
            type="button"
            ref={(el) => {
              tabButtons.current.games = el;
            }}
            className={`${styles.tab} ${tab === 'games' ? styles.tabActive : ''}`}
            onClick={() => goToTab('games')}
          >
            GAMES
          </button>
          <button
            type="button"
            ref={(el) => {
              tabButtons.current.goty = el;
            }}
            className={`${styles.tab} ${tab === 'goty' ? styles.tabActive : ''}`}
            onClick={() => goToTab('goty')}
          >
            GOTY
          </button>
          <button
            type="button"
            ref={(el) => {
              tabButtons.current.books = el;
            }}
            className={`${styles.tab} ${tab === 'books' ? styles.tabActive : ''}`}
            onClick={() => goToTab('books')}
          >
            BOOKS
          </button>
          <span ref={ink} className={styles.tabInk} aria-hidden="true" />
        </div>

        {/* Keyed on the tab so each one is a fresh element: the entrance is a
            keyframe animation, and a kept element would not replay it. */}
        <div
          key={tab}
          className={switched.current ? styles.tabPanel : undefined}
        >
          {tab === 'games' && (
            <GamesTab
              games={data.games}
              onChange={setGames}
              onGameReplaced={handleGameReplaced}
              onGameRemoved={handleGameRemoved}
            />
          )}
          {tab === 'goty' && (
            <GotyTab
              goty={data.goty}
              games={data.games}
              onChange={setGoty}
              onGamesChange={setGames}
            />
          )}
          {tab === 'books' && <BooksTab books={data.books} onChange={setBooks} />}
        </div>

        {/* Mounted once for the page. Anything carrying data-tip gets a
            tooltip, wherever it sits and whatever is clipping it. */}
        <TooltipLayer />

        {/* RAWG's terms require a visible, linked credit on any page using their
            data or images. Open Library asks for the same courtesy. */}
        <p className={styles.credit}>
          {tab === 'books' ? (
            <>
              BOOK DATA AND COVERS FROM{' '}
              <a href="https://openlibrary.org/" target="_blank" rel="noopener noreferrer">
                OPEN LIBRARY
              </a>
            </>
          ) : (
            <>
              GAME DATA AND ARTWORK FROM{' '}
              <a href="https://rawg.io/" target="_blank" rel="noopener noreferrer">
                RAWG
              </a>
            </>
          )}
        </p>

        <Toaster
          toastOptions={{ className: 'toast' }}
          position="top-right"
          richColors
          closeButton
          theme="dark"
        />
      </div>
    </>
  );
};

export default LibraryPage;
