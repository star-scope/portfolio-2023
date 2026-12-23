import React, { useEffect, useRef, useState } from 'react';
import styles from './library.module.css';
import useCoverRatio from './useCoverRatio';
import { arriveShelf, launchFlight, returnPendingFor } from '../../lib/bookFlight';
import {
  BOOK_STATUS_BY_ID,
  authorLine,
  bindingFor,
  bookCoverUrl,
  coverAt,
  bookHeightFor,
  pagesOf,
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
// show the back cover, the foot or the fore-edge.
//
// Taking one off the shelf is handled by src/lib/bookFlight.ts, because the
// movement has to outlive this component: it carries on through the route
// change and finishes on the book's own page.

interface ShelfBookProps {
  book: LibraryBook;
  // Called at once, while the book is still rising, so the page it is going
  // to is being fetched during the movement rather than after it.
  onOpen: (id: string) => void;
  // Called when the pointer arrives, so the page it is about to open can be
  // fetched while the hand is still moving.
  onWarm?: (id: string) => void;
}

const ShelfBook: React.FC<ShelfBookProps> = ({ book, onOpen, onWarm }) => {
  const slotRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Decided on the first render, before anything is painted: if this is the
  // book that is on its way back from its own page, the shelf keeps its place
  // empty until the one in the air has been stood in it.
  const [tucked, setTucked] = useState(() => returnPendingFor(book.id));
  const claimed = useRef(false);

  useEffect(() => {
    if (!tucked || claimed.current) return;
    // Claiming an arrival is a one way door, and React runs mount effects
    // twice in development.
    claimed.current = true;
    arriveShelf(
      book.id,
      () => buttonRef.current,
      () => slotRef.current,
      () => setTucked(false)
    );
  }, [book.id, tucked]);

  const open = () => {
    // An animation nobody asked to see should not stand between a click and
    // the page it was meant to open.
    const still =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const slot = slotRef.current;
    const button = buttonRef.current;

    // The book does not come off the shelf and then open its page: it comes
    // off the shelf and keeps going, across the route change, onto the page.
    // Handing it to the flight first and routing immediately afterwards is
    // what makes those one movement — the page is being fetched underneath
    // while the book is still rising.
    if (!still && slot && button) launchFlight(button, slot, book.id);
    onOpen(book.id);
  };

  const binding = bindingFor(book);
  const status = BOOK_STATUS_BY_ID[book.status];
  // An uploaded cover wins over whatever Open Library has on file.
  const cover = coverAt(book.poster ?? bookCoverUrl(book.coverId), 'small');
  const { ratio } = useCoverRatio(cover, book.coverRatio);
  const author = authorLine(book.authors);

  return (
    <div
      ref={slotRef}
      data-flight="slot"
      className={styles.bookSlot}
      style={
        {
          '--spine-w': `${spineWidthFor(pagesOf(book))}px`,
          '--book-h': `${bookHeightFor(book.id)}px`,
          '--cover-d': `${bookHeightFor(book.id) * ratio}px`,
          '--binding': binding.base,
          '--binding-edge': binding.edge,
          '--binding-ink': binding.ink,
        } as React.CSSProperties
      }
    >
      <button
        ref={buttonRef}
        type="button"
        data-flight="book"
        className={styles.book}
        style={tucked ? { visibility: 'hidden' } : undefined}
        onClick={open}
        onPointerEnter={() => onWarm?.(book.id)}
        onFocus={() => onWarm?.(book.id)}
        data-tip={`${book.title} — ${author}`}
        aria-label={`Open ${book.title} by ${author}`}
      >
        <span className={styles.bookSpine} data-flight="spine">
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
          {/* data-flight marks the parts the flight to the next page has to
              find on its copy of this book: the cover, which is the thing
              being moved, and the spine, which the page it lands on does
              not have. */}
          {cover ? (
            <img
              className={styles.bookFaceArt}
              data-flight="art"
              src={cover}
              alt=""
              loading="lazy"
              draggable={false}
            />
          ) : (
            <span className={styles.bookFaceBlank} data-flight="art">
              <span className={styles.bookFaceBlankTitle}>{book.title}</span>
              <span className={styles.bookFaceBlankAuthor}>{author}</span>
            </span>
          )}
        </span>
      </button>
    </div>
  );
};

export default ShelfBook;
