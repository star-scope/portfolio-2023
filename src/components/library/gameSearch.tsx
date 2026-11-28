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

// RAWG answers in anywhere from half a second to over one, and that is the
// whole of the wait: the proxy around it costs almost nothing. So the typing
// experience is bought back on this side instead.
const DEBOUNCE_MS = 180;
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
  // Guards against a slow earlier request overwriting a newer one.
  const requestId = useRef(0);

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

    setLoading(true);
    const id = requestId.current + 1;
    requestId.current = id;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/library/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        const body = await response.json().catch(() => ({}));
        if (requestId.current !== id) return;

        if (!response.ok) {
          setResults([]);
          setNotice(body?.error || 'Search is unavailable right now.');
        } else {
          const list: PickedGame[] = Array.isArray(body.results) ? body.results : [];
          cacheResults(key, list);
          setResults(list);
          setNotice(null);
        }
      } catch (err) {
        // An aborted request was replaced by a newer one, not a failure.
        if ((err as Error)?.name === 'AbortError' || requestId.current !== id) return;
        setResults([]);
        setNotice('Could not reach the search service.');
      } finally {
        if (requestId.current === id) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      // Stops a superseded keystroke's request from occupying the connection
      // the current one needs.
      controller.abort();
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
      {loading && <span className={styles.searchStatus}>SEARCHING</span>}

      {showPanel && (
        <div className={`${styles.results} ${inline ? styles.resultsInline : ''}`}>
          {localMatches.map((g) =>
            renderRow(
              { id: g.id, name: g.name, released: g.released, cover: g.cover, platforms: g.availablePlatforms ?? [], stores: g.stores },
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
