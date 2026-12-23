import React, { useEffect, useMemo, useState } from 'react';
import styles from './library.module.css';
import {
  bookCoverUrl,
  coverAt,
  editionLabel,
  isbn13Of,
  retailCoverUrl,
  type BookEdition,
  type LibraryBook,
} from '../../lib/bookTypes';

interface EditionPickerProps {
  book: LibraryBook;
  // Covers filed against the book itself rather than any one printing.
  otherCovers: number[];
  onPick: (coverId: number | null, edition: BookEdition | null, poster: string | null) => void;
  onClose: () => void;
}

interface Choice {
  key: string;
  coverId: number | null;
  edition: BookEdition | null;
  // Set for the cover it is sold with now, rather than the one on file.
  retail: string | null;
  haystack: string;
}

const EditionPicker: React.FC<EditionPickerProps> = ({ book, otherCovers, onPick, onClose }) => {
  const [editions, setEditions] = useState<BookEdition[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState('');
  // Not every ISBN has a current cover, which is only known once it is asked for.
  const [dead, setDead] = useState<Record<string, true>>({});

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/library/books/editions?id=${encodeURIComponent(book.id)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = await response.json();
        if (!cancelled) setEditions(body.editions ?? []);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [book.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const choices = useMemo<Choice[]>(() => {
    if (!editions && !failed) return [];
    const list: Choice[] = [];
    const seen = new Set<string>();
    for (const edition of editions ?? []) {
      const haystack = [
        edition.title,
        edition.publisher,
        edition.year,
        edition.format,
        edition.language,
        ...edition.isbns,
        // Records often carry only one of the two forms, and a book prints both.
        ...edition.isbns.map(isbn13Of),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      const retail = edition.language === null ? retailCoverUrl(edition) : null;
      if (retail && !seen.has(retail)) {
        seen.add(retail);
        list.push({ key: retail, coverId: edition.coverId, edition, retail, haystack });
      }
      if (edition.coverId) {
        seen.add(String(edition.coverId));
        list.push({ key: edition.id, coverId: edition.coverId, edition, retail: null, haystack });
      }
    }
    for (const coverId of otherCovers) {
      const key = String(coverId);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({ key, coverId, edition: null, retail: null, haystack: '' });
    }
    return list;
  }, [editions, failed, otherCovers]);

  const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // ISBNs are printed with hyphens and stored without them.
  const shown = choices.filter((c) => !dead[c.key]).filter((c) =>
    words.every((w) => c.haystack.includes(w) || c.haystack.includes(w.replace(/-/g, '')))
  );

  return (
    <div
      className={styles.overlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`${styles.modal} ${styles.editionModal}`}
        role="dialog"
        aria-modal="true"
        aria-label={`Editions of ${book.title}`}
      >
        <h2 className={styles.modalTitle}>EDITION</h2>
        <p className={styles.modalSub}>{book.title}</p>

        <input
          className={styles.searchInput}
          value={filter}
          autoFocus
          placeholder="Publisher, year, format or ISBN"
          aria-label="Filter editions"
          onChange={(e) => setFilter(e.target.value)}
        />

        <div className={styles.editionGrid}>
          {shown.map(({ key, coverId, edition, retail }) => {
            const active = retail
              ? book.poster === retail
              : !book.poster && book.coverId === coverId;
            const label = edition ? editionLabel(edition) : 'Edition unknown';
            return (
              <button
                key={key}
                type="button"
                className={styles.editionPick}
                aria-pressed={active}
                aria-label={label}
                onClick={() => onPick(coverId, edition, retail)}
              >
                <img
                  className={`${styles.editionArt} ${active ? styles.editionArtActive : ''}`}
                  src={coverAt(retail, 'small') ?? bookCoverUrl(coverId, 'M') ?? undefined}
                  alt=""
                  loading="lazy"
                  onError={() => {
                    if (retail) setDead((d) => ({ ...d, [key]: true }));
                  }}
                />
                <span className={styles.editionName}>{edition?.publisher ?? 'Unknown'}</span>
                <span className={styles.editionMeta}>
                  {[edition?.year, edition?.format, edition?.language].filter(Boolean).join(' · ')}
                </span>
                {retail && <span className={styles.editionMeta}>Current cover</span>}
              </button>
            );
          })}
        </div>

        {shown.length === 0 && (
          <p className={styles.gameEmpty}>
            {!editions && !failed
              ? 'Loading editions…'
              : failed
              ? 'Could not reach Open Library.'
              : 'No editions match.'}
          </p>
        )}

        <div className={styles.modalActions}>
          <button type="button" className={styles.button} onClick={onClose}>
            CLOSE
          </button>
        </div>
      </div>
    </div>
  );
};

export default EditionPicker;
