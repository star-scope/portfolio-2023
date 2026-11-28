import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import styles from './library.module.css';
import BookSearch, { type PickedBook } from './bookSearch';
import Dropdown from './dropdown';
import ShelfBook from './shelfBook';
import {
  BOOK_STATUSES,
  bookMatches,
  type BookStatus,
  type LibraryBook,
} from '../../lib/bookTypes';

interface BooksTabProps {
  books: LibraryBook[];
  onChange: (books: LibraryBook[]) => void;
}

type SortKey = 'added' | 'author' | 'title' | 'year' | 'rating';

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'added', label: 'RECENTLY ADDED' },
  { value: 'author', label: 'BY AUTHOR' },
  { value: 'title', label: 'BY TITLE' },
  { value: 'year', label: 'NEWEST FIRST' },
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
  const [sort, setSort] = useState<SortKey>('author');
  const [nameFilter, setNameFilter] = useState('');

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: books.length };
    for (const b of books) map[b.status] = (map[b.status] || 0) + 1;
    return map;
  }, [books]);

  const shown = useMemo(() => {
    const filtered = books.filter(
      (b) => (statusFilter === 'all' || b.status === statusFilter) && bookMatches(b, nameFilter)
    );

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      switch (sort) {
        case 'added':
          return (b.addedAt ?? 0) - (a.addedAt ?? 0);
        case 'title':
          return sortableTitle(a.title).localeCompare(sortableTitle(b.title));
        case 'year':
          return (b.published ?? 0) - (a.published ?? 0);
        case 'rating': {
          // Unrated books are not bad books, so they gather at the end rather
          // than being read as zeroes.
          if (a.rating == null && b.rating == null) return a.title.localeCompare(b.title);
          if (a.rating == null) return 1;
          if (b.rating == null) return -1;
          return b.rating - a.rating;
        }
        case 'author':
        default: {
          const byAuthor = surname(a.authors).localeCompare(surname(b.authors));
          // An author's own books sit together in the order they were written,
          // which is how anyone would shelve them.
          return byAuthor !== 0 ? byAuthor : (a.published ?? 0) - (b.published ?? 0);
        }
      }
    });
    return sorted;
  }, [books, statusFilter, nameFilter, sort]);

  const addBook = (picked: PickedBook) => {
    if (books.some((b) => b.id === picked.id)) return;
    onChange([
      {
        id: picked.id,
        title: picked.title,
        authors: picked.authors ?? [],
        published: picked.published ?? null,
        coverId: picked.coverId ?? null,
        pages: picked.pages ?? null,
        subjects: picked.subjects ?? [],
        // Added from a search is nearly always something just acquired or
        // just started, and shelved is the honest default of the two.
        status: 'shelved',
        rating: null,
        addedAt: Date.now(),
      },
      ...books,
    ]);
  };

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
          ariaLabel="Order the shelves"
          value={sort}
          onChange={(value) => setSort(value as SortKey)}
          options={SORTS}
        />
      </div>

      {books.length === 0 ? (
        <p className={styles.shelfEmpty}>
          Nothing shelved yet. Search above and the first book goes up.
        </p>
      ) : shown.length === 0 ? (
        <p className={styles.shelfEmpty}>No book on the shelves matches that.</p>
      ) : (
        <div className={styles.shelfWall}>
          {shown.map((book) => (
            <ShelfBook
              key={book.id}
              book={book}
              onOpen={(id) => router.push(`/library/books/${encodeURIComponent(id)}`)}
            />
          ))}
        </div>
      )}
    </>
  );
};

export default BooksTab;
