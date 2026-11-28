import React, { useEffect, useRef, useState } from 'react';
import styles from './library.module.css';
import {
  BOOK_COVER_DEPTH,
  BOOK_STATUS_BY_ID,
  authorLine,
  bindingFor,
  bookCoverUrl,
  bookHeightFor,
  spineWidthFor,
  type LibraryBook,
} from '../../lib/bookTypes';

// One book standing on the shelf, spine out.
//
// A real box rather than a picture of one: the spine faces the room and the
// front cover is hinged to its right edge and folded back into the screen, so
// turning the whole thing shows a cover that was always there rather than
// swapping one image for another.
//
// Only two of the six faces are built. Nothing ever rotates far enough to
// show the back cover, the foot or the fore-edge, and the page block that
// would be visible is faked with a strip on the cover itself.

interface ShelfBookProps {
  book: LibraryBook;
  // Called once the book has finished coming off the shelf.
  onOpen: (id: string) => void;
  // Called when the pointer arrives, so the page it is about to open can be
  // fetched while the hand is still moving.
  onWarm?: (id: string) => void;
}

// Long enough to read as a movement rather than a jump, short enough that
// nothing is waiting on it. It used to be 460ms, which on its own was fine,
// but the page it opened fetched its description before rendering, so the
// two waits ran back to back and the whole thing felt stuck. That fetch now
// happens after the page is up, and this came down with it.
const PULL_MS = 300;

const ShelfBook: React.FC<ShelfBookProps> = ({ book, onOpen, onWarm }) => {
  const [pulling, setPulling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const open = () => {
    if (pulling) return;

    // An animation nobody asked to see should not stand between a click and
    // the page it was meant to open.
    const still =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (still) {
      onOpen(book.id);
      return;
    }

    setPulling(true);
    timer.current = setTimeout(() => onOpen(book.id), PULL_MS);
  };

  const binding = bindingFor(book);
  const status = BOOK_STATUS_BY_ID[book.status];
  // An uploaded cover wins over whatever Open Library has on file.
  const cover = book.poster ?? bookCoverUrl(book.coverId, 'M');
  const author = authorLine(book.authors);

  return (
    <div
      className={`${styles.bookSlot} ${pulling ? styles.bookSlotPulling : ''}`}
      style={
        {
          '--spine-w': `${spineWidthFor(book.pages)}px`,
          '--book-h': `${bookHeightFor(book.id)}px`,
          '--cover-d': `${BOOK_COVER_DEPTH}px`,
          '--binding': binding.base,
          '--binding-edge': binding.edge,
          '--binding-ink': binding.ink,
        } as React.CSSProperties
      }
    >
      <button
        type="button"
        className={`${styles.book} ${pulling ? styles.bookPulling : ''}`}
        onClick={open}
        onPointerEnter={() => onWarm?.(book.id)}
        onFocus={() => onWarm?.(book.id)}
        data-tip={`${book.title} — ${author}`}
        aria-label={`Open ${book.title} by ${author}`}
      >
        <span className={styles.bookSpine}>
          {/* The status, read the way a library sticker is: a band of colour
              near the head of the spine, legible from across the shelf. */}
          <span className={styles.bookBand} style={{ backgroundColor: status?.color ?? '#555' }} />
          <span className={styles.bookSpineInk}>
            <span className={styles.bookSpineTitle}>{book.title}</span>
            <span className={styles.bookSpineAuthor}>{author}</span>
          </span>
          <span className={styles.bookFoot} aria-hidden="true" />
        </span>

        <span className={styles.bookFace}>
          {cover ? (
            <img className={styles.bookFaceArt} src={cover} alt="" loading="lazy" draggable={false} />
          ) : (
            <span className={styles.bookFaceBlank}>
              <span className={styles.bookFaceBlankTitle}>{book.title}</span>
              <span className={styles.bookFaceBlankAuthor}>{author}</span>
            </span>
          )}
          {/* The page block. Faking it on the cover costs one element; a real
              face would need the two covers and the fore-edge between them. */}
          <span className={styles.bookFaceEdge} aria-hidden="true" />
        </span>
      </button>
    </div>
  );
};

export default ShelfBook;
