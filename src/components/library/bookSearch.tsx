import React, { useCallback, useEffect, useRef, useState } from 'react';
import styles from './library.module.css';
import { bookCoverUrl } from '../../lib/bookTypes';

export interface PickedBook {
  id: string;
  title: string;
  authors: string[];
  published: number | null;
  coverId: number | null;
  pages: number | null;
  subjects?: string[];
}

interface BookSearchProps {
  placeholder: string;
  onPick: (book: PickedBook) => void;
  // Already on the shelf. Greyed out rather than hidden, so it is obvious why
  // a book cannot be picked.
  usedIds: string[];
  autoFocus?: boolean;
}

const DEBOUNCE_MS = 160;
const MIN_QUERY = 2;

// Module scope: backing up over a query and retyping it should not cost
// another round trip. Entries are small and this is one person's session.
const cache = new Map<string, PickedBook[]>();
const CACHE_LIMIT = 120;

const BookSearch: React.FC<BookSearchProps> = ({
  placeholder,
  onPick,
  usedIds,
  autoFocus = false,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PickedBook[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed.length < MIN_QUERY) {
      setResults([]);
      setNotice(null);
      setLoading(false);
      return;
    }

    const key = trimmed.toLowerCase();
    const cached = cache.get(key);
    if (cached) {
      setResults(cached);
      setNotice(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const timer = setTimeout(() => {
      fetch(`/api/library/books/search?q=${encodeURIComponent(trimmed)}`)
        .then(async (response) => {
          const body = await response.json().catch(() => ({}));
          if (cancelled) return;
          if (!response.ok) {
            setResults([]);
            setNotice(body?.error || 'Book search is unavailable right now.');
            return;
          }
          const list: PickedBook[] = Array.isArray(body.results) ? body.results : [];
          // Never remember an empty answer: one bad moment would otherwise
          // keep returning nothing for that query for the rest of the session.
          if (list.length > 0) {
            if (cache.size >= CACHE_LIMIT) {
              const oldest = cache.keys().next().value;
              if (oldest !== undefined) cache.delete(oldest);
            }
            cache.set(key, list);
          }
          setResults(list);
          setNotice(null);
        })
        .catch(() => {
          if (cancelled) return;
          setResults([]);
          setNotice('Could not reach the book search.');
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
      if (container.current && !container.current.contains(e.target as Node)) setOpen(false);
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
    (book: PickedBook) => {
      onPick(book);
      setQuery('');
      setResults([]);
      setOpen(false);
    },
    [onPick]
  );

  const showPanel = open && trimmed.length >= MIN_QUERY;

  return (
    <div className={styles.search} ref={container}>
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
        <div className={styles.results}>
          {results.map((book) => {
            const used = usedIds.includes(book.id);
            const cover = bookCoverUrl(book.coverId, 'S');
            return (
              <button
                key={book.id}
                type="button"
                className={styles.resultRow}
                disabled={used}
                onClick={() => pick(book)}
              >
                {cover ? (
                  <img className={`${styles.resultThumb} ${styles.wholeCover}`} src={cover} alt="" loading="lazy" />
                ) : (
                  <span className={styles.resultThumb} aria-hidden="true" />
                )}
                <span className={styles.resultText}>
                  <span className={styles.resultName}>{book.title}</span>
                  <span className={styles.resultMeta}>
                    {book.authors.length > 0
                      ? book.authors.slice(0, 2).join(', ')
                      : 'AUTHOR UNKNOWN'}
                    {book.published ? ` · ${book.published}` : ''}
                    {book.pages ? ` · ${book.pages}pp` : ''}
                  </span>
                </span>
                {used && <span className={styles.resultTag}>ON THE SHELF</span>}
              </button>
            );
          })}

          {notice && <p className={styles.searchNotice}>{notice}</p>}
          {!notice && !loading && results.length === 0 && (
            <p className={styles.searchNotice}>No books matched that.</p>
          )}
        </div>
      )}
    </div>
  );
};

export default BookSearch;
