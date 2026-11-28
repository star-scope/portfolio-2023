import React, { useCallback, useEffect, useRef, useState } from 'react';
import styles from './library.module.css';
import { coverUrl, type LibraryGame } from '../../lib/libraryTypes';

export interface PickedGame {
  id: string;
  name: string;
  released: string | null;
  cover: string | null;
  platforms: string[];
  // Storefronts RAWG says it is sold on. Absent on a pick made from a library
  // entry saved before this was recorded.
  stores?: string[];
  genres?: string[];
}

interface GameSearchProps {
  placeholder: string;
  onPick: (game: PickedGame) => void;
  // Shown above the remote results so something already tracked is one keystroke
  // away instead of needing a round trip.
  libraryGames: LibraryGame[];
  // Ids that are already used in this context, greyed out rather than hidden so
  // it is obvious why a game is not selectable.
  usedIds?: string[];
  usedLabel?: string;
  autoFocus?: boolean;
  // Inside a modal the floating panel is clipped by the modal's own scrolling,
  // which left barely one result visible. Inline mode lets the list sit in the
  // flow and grow the dialog instead.
  inline?: boolean;
}

// Measured against RAWG directly: typically 0.6-0.9s, but anywhere up to six
// seconds for the same endpoint, and that variance is the whole of the wait.
// The proxy around it costs almost nothing, and nothing on this side can make
// their API quicker, so the typing experience is bought back instead: a
// shorter pause before asking, and the previous answer narrowed on the spot
// while the new one is in flight.
const DEBOUNCE_MS = 100;
const MIN_QUERY = 2;

// Module scope on purpose: backtracking over a query, reopening the box, and
// the GOTY picker all hit the same results, and none of them should pay for the
// round trip twice. Entries are small and the page is one person's session.
const resultCache = new Map<string, PickedGame[]>();
const CACHE_LIMIT = 150;

function cacheResults(key: string, results: PickedGame[]): void {
  if (resultCache.size >= CACHE_LIMIT) {
    const oldest = resultCache.keys().next().value;
    if (oldest !== undefined) resultCache.delete(oldest);
  }
  resultCache.set(key, results);
}

// Something to show the instant a key is pressed, rather than an empty box for
// however long RAWG takes.
//
// Typing is nearly always a refinement: by the time "hollow kni" is on screen,
// the answer to "hollow kn" is already in hand and almost certainly contains
// what is being looked for. So the longest prefix already fetched is narrowed
// locally and shown straight away, and the real results replace it when they
// land. It is a guess, which is why it never reaches the cache and never
// outlives the request it is standing in for.
function provisionalFor(query: string): PickedGame[] | null {
  for (let end = query.length - 1; end >= MIN_QUERY; end -= 1) {
    const cached = resultCache.get(query.slice(0, end));
    if (!cached) continue;
    const narrowed = cached.filter((g) => g.name.toLowerCase().includes(query));
    // An empty narrowing is not evidence of no matches, only that this prefix
    // never held them. Showing nothing would read as a definite answer.
    if (narrowed.length > 0) return narrowed;
  }
  return null;
}

const GameSearch: React.FC<GameSearchProps> = ({
  placeholder,
  onPick,
  libraryGames,
  usedIds = [],
  usedLabel = 'ADDED',
  autoFocus = false,
  inline = false,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PickedGame[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();

  const localMatches = trimmed.length >= MIN_QUERY
    ? libraryGames
        .filter((g) => g.name.toLowerCase().includes(trimmed.toLowerCase()))
        .slice(0, 5)
    : [];

  useEffect(() => {
    if (trimmed.length < MIN_QUERY) {
      setResults([]);
      setNotice(null);
      setLoading(false);
      return;
    }

    const key = trimmed.toLowerCase();

    // Answer from memory before anything else, so retyping or backing up over a
    // query is instant rather than another second of waiting.
    const cached = resultCache.get(key);
    if (cached) {
      setResults(cached);
      setNotice(null);
      setLoading(false);
      return;
    }

    // Stand in with the previous answer narrowed, so the list reacts to the
    // keystroke rather than sitting empty until RAWG replies.
    const provisional = provisionalFor(key);
    if (provisional) {
      setResults(provisional);
      setNotice(null);
    }

    // One flag per run of this effect, rather than a counter shared across all
    // of them. The counter version had paths that returned without clearing
    // the loading state, which left a query looking dead until it was retyped
    // into something different and back again.
    let cancelled = false;
    setLoading(true);

    const timer = setTimeout(() => {
      fetch(`/api/library/search?q=${encodeURIComponent(trimmed)}`)
        .then(async (response) => {
          const body = await response.json().catch(() => ({}));
          if (cancelled) return;
          if (!response.ok) {
            setResults([]);
            setNotice(body?.error || 'Search is unavailable right now.');
            return;
          }
          const list: PickedGame[] = Array.isArray(body.results) ? body.results : [];
          // Never remember an empty answer: one bad moment would otherwise
          // keep returning nothing for that query for the rest of the session.
          if (list.length > 0) cacheResults(key, list);
          setResults(list);
          setNotice(null);
        })
        .catch(() => {
          if (cancelled) return;
          setResults([]);
          setNotice('Could not reach the search service.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const pick = useCallback(
    (game: PickedGame) => {
      onPick(game);
      setQuery('');
      setResults([]);
      setOpen(false);
    },
    [onPick]
  );

  // Remote results that duplicate a local match would read as the same game
  // listed twice, so they are dropped from the lower list.
  const localIds = new Set(localMatches.map((g) => g.id));
  const remoteResults = results.filter((r) => !localIds.has(r.id));

  const showPanel = open && trimmed.length >= MIN_QUERY;

  const renderRow = (game: PickedGame, tag: string | null) => {
    const used = usedIds.includes(game.id);
    return (
      <button
        key={`${tag || 'remote'}-${game.id}`}
        type="button"
        className={styles.resultRow}
        disabled={used}
        onClick={() => pick(game)}
      >
        {game.cover ? (
          <img className={styles.resultThumb} src={coverUrl(game.cover, 'thumb') ?? undefined} alt="" loading="lazy" />
        ) : (
          <span className={styles.resultThumb} aria-hidden="true" />
        )}
        <span className={styles.resultText}>
          <span className={styles.resultName}>{game.name}</span>
          <span className={styles.resultMeta}>
            {game.released ? game.released.slice(0, 4) : 'YEAR UNKNOWN'}
            {game.platforms.length > 0 ? ` · ${game.platforms.slice(0, 3).join(', ')}` : ''}
          </span>
        </span>
        {used ? (
          <span className={styles.resultTag}>{usedLabel}</span>
        ) : tag ? (
          <span className={styles.resultTag}>{tag}</span>
        ) : null}
      </button>
    );
  };

  return (
    <div className={styles.search} ref={containerRef}>
      <div className={styles.searchField}>
        <input
          className={styles.searchInput}
          type="text"
          value={query}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
        {/* A sweep along the bottom edge of the field. RAWG can take over a
            second, and a small word in the corner was easy to miss. */}
        {loading && (
          <span
            className={styles.searchProgress}
            role="progressbar"
            aria-label="Searching"
            aria-busy="true"
          />
        )}
      </div>

      {showPanel && (
        <div className={`${styles.results} ${inline ? styles.resultsInline : ''}`}>
          {localMatches.map((g) =>
            renderRow(
              { id: g.id, name: g.name, released: g.released, cover: g.cover, platforms: g.availablePlatforms ?? [], stores: g.stores, genres: g.genres },
              'IN LIBRARY'
            )
          )}
          {remoteResults.map((r) => renderRow(r, null))}

          {notice && <p className={styles.searchNotice}>{notice}</p>}
          {!notice && !loading && localMatches.length === 0 && remoteResults.length === 0 && (
            <p className={styles.searchNotice}>No games matched that.</p>
          )}
        </div>
      )}
    </div>
  );
};

export default GameSearch;
