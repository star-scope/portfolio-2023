import React, { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import styles from './library.module.css';
import BookSearch, { type PickedBook } from './bookSearch';
import Dropdown from './dropdown';
import ShelfBook from './shelfBook';
import {
  BOOK_GENRES,
  BOOK_STATUSES,
  bookMatches,
  genreOf,
  inferGenre,
  type BookGenre,
  type BookStatus,
  type LibraryBook,
} from '../../lib/bookTypes';

interface BooksTabProps {
  books: LibraryBook[];
  onChange: (books: LibraryBook[]) => void;
}

type SortKey = 'released' | 'author' | 'title' | 'added' | 'rating';

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'released', label: 'BY RELEASE' },
  { value: 'author', label: 'BY AUTHOR' },
  { value: 'title', label: 'BY TITLE' },
  { value: 'added', label: 'RECENTLY ADDED' },
  { value: 'rating', label: 'BEST RATED' },
];

// Surnames, as a shelf is actually ordered. "Frank Herbert" files under H.
function surname(authors: string[] | undefined): string {
  const first = authors?.[0];
  if (!first) return 'zzz';
  const parts = first.trim().split(/\s+/);
  return (parts[parts.length - 1] ?? first).toLowerCase();
}

// Leading articles are not part of how a title sorts, in a library or
// anywhere else: The Hobbit belongs under H.
function sortableTitle(title: string): string {
  return title.replace(/^(the|a|an)\s+/i, '').toLowerCase();
}

const BooksTab: React.FC<BooksTabProps> = ({ books, onChange }) => {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<BookStatus | 'all'>('all');
  // Oldest on the left, which is the order a series was written in and the
  // order anyone shelves one.
  const [sort, setSort] = useState<SortKey>('released');
  const [nameFilter, setNameFilter] = useState('');

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: books.length };
    for (const b of books) map[b.status] = (map[b.status] || 0) + 1;
    return map;
  }, [books]);

  // One shelf per genre, in the order the genres are listed, and only for
  // the genres that actually have something standing on them.
  const shelves = useMemo(() => {
    const matching = books.filter(
      (b) => (statusFilter === 'all' || b.status === statusFilter) && bookMatches(b, nameFilter)
    );

    const byGenre = new Map<BookGenre, LibraryBook[]>();
    for (const book of matching) {
      const genre = genreOf(book);
      const shelf = byGenre.get(genre);
      if (shelf) shelf.push(book);
      else byGenre.set(genre, [book]);
    }

    const compare = (a: LibraryBook, b: LibraryBook): number => {
      switch (sort) {
        case 'added':
          return (b.addedAt ?? 0) - (a.addedAt ?? 0);
        case 'title':
          return sortableTitle(a.title).localeCompare(sortableTitle(b.title));
        case 'rating': {
          // Unrated books are not bad books, so they gather at the end
          // rather than being read as zeroes.
          if (a.rating == null && b.rating == null) return a.title.localeCompare(b.title);
          if (a.rating == null) return 1;
          if (b.rating == null) return -1;
          return b.rating - a.rating;
        }
        case 'author': {
          const byAuthor = surname(a.authors).localeCompare(surname(b.authors));
          return byAuthor !== 0 ? byAuthor : (a.published ?? 0) - (b.published ?? 0);
        }
        case 'released':
        default: {
          // Oldest first, left to right. A book with no year on file goes to
          // the end rather than to 1 AD.
          const left = a.published ?? Number.POSITIVE_INFINITY;
          const right = b.published ?? Number.POSITIVE_INFINITY;
          if (left !== right) return left - right;
          return sortableTitle(a.title).localeCompare(sortableTitle(b.title));
        }
      }
    };

    return BOOK_GENRES.filter((genre) => byGenre.has(genre)).map((genre) => ({
      genre,
      books: [...(byGenre.get(genre) as LibraryBook[])].sort(compare),
    }));
  }, [books, statusFilter, nameFilter, sort]);

  const addBook = (picked: PickedBook) => {
    if (books.some((b) => b.id === picked.id)) return;
    const subjects = picked.subjects ?? [];
    onChange([
      {
        id: picked.id,
        title: picked.title,
        authors: picked.authors ?? [],
        published: picked.published ?? null,
        coverId: picked.coverId ?? null,
        pages: picked.pages ?? null,
        subjects,
        // Settled once, here, rather than being worked out on every render.
        // It is a starting point, not a verdict: the editor can move it.
        genre: inferGenre(subjects),
        // Added from a search is nearly always something just acquired or
        // just started, and shelved is the honest default of the two.
        status: 'shelved',
        rating: null,
        addedAt: Date.now(),
      },
      ...books,
    ]);
  };

  const open = useCallback(
    (id: string) => router.push(`/library/books/${encodeURIComponent(id)}`),
    [router]
  );

  // Pulled in while the pointer is still travelling, so the page's own code
  // is already here by the time the book finishes coming off the shelf.
  const warm = useCallback(
    (id: string) => router.prefetch(`/library/books/${encodeURIComponent(id)}`).catch(() => {}),
    [router]
  );

  return (
    <>
      <BookSearch
        placeholder="Search any book to add it to your shelves"
        onPick={addBook}
        usedIds={books.map((b) => b.id)}
      />

      <div className={styles.filters}>
        <div className={styles.listSearch}>
          <svg
            className={styles.listSearchIcon}
            viewBox="0 0 16 16"
            aria-hidden="true"
            focusable="false"
          >
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <line
              x1="10.4"
              y1="10.4"
              x2="14"
              y2="14"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
          <input
            className={styles.listSearchInput}
            type="text"
            value={nameFilter}
            placeholder="FIND"
            aria-label="Find a book already on your shelves"
            onChange={(e) => setNameFilter(e.target.value)}
          />
          {nameFilter && (
            <button
              type="button"
              className={styles.listSearchClear}
              aria-label="Clear the shelf filter"
              onClick={() => setNameFilter('')}
            >
              CLEAR
            </button>
          )}
        </div>

        <button
          type="button"
          className={`${styles.chip} ${statusFilter === 'all' ? styles.chipActive : ''}`}
          style={statusFilter === 'all' ? { backgroundColor: '#cccccc' } : undefined}
          onClick={() => setStatusFilter('all')}
        >
          ALL <span className={styles.chipCount}>{counts.all || 0}</span>
        </button>

        {BOOK_STATUSES.map((s) => {
          const active = statusFilter === s.id;
          return (
            <button
              key={s.id}
              type="button"
              data-tip={s.hint}
              className={`${styles.chip} ${active ? styles.chipActive : ''}`}
              style={active ? { backgroundColor: s.color } : undefined}
              onClick={() => setStatusFilter(active ? 'all' : s.id)}
            >
              <span
                className={styles.chipDot}
                style={{ backgroundColor: active ? 'rgba(17, 17, 17, 0.5)' : s.color }}
              />
              {s.label} <span className={styles.chipCount}>{counts[s.id] || 0}</span>
            </button>
          );
        })}

        <Dropdown
          ariaLabel="Order each shelf"
          value={sort}
          onChange={(value) => setSort(value as SortKey)}
          options={SORTS}
        />
      </div>

      {books.length === 0 ? (
        <p className={styles.shelfEmpty}>
          Nothing shelved yet. Search above and the first book goes up.
        </p>
      ) : shelves.length === 0 ? (
        <p className={styles.shelfEmpty}>No book on the shelves matches that.</p>
      ) : (
        shelves.map(({ genre, books: shelf }) => (
          <div key={genre} className={styles.shelfBlock}>
            <div className={styles.shelfHead}>
              <span className={styles.shelfLabel}>{genre.toUpperCase()}</span>
              <span className={styles.shelfRule} />
              <span className={styles.shelfCount}>{shelf.length}</span>
            </div>

            <div className={styles.shelfWall}>
              {shelf.map((book) => (
                <ShelfBook key={book.id} book={book} onOpen={open} onWarm={warm} />
              ))}
            </div>
          </div>
        ))
      )}
    </>
  );
};

export default BooksTab;
