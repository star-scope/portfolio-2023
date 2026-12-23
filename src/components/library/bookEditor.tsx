import React from 'react';
import styles from './library.module.css';
import ArtUpload from './artUpload';
import {
  BINDING_COUNT,
  BOOK_GENRES,
  bindingAt,
  bindingIndexFor,
  bookCoverUrl,
  genreOf,
  type LibraryBook,
} from '../../lib/bookTypes';

interface BookEditorProps {
  book: LibraryBook;
  onPatch: (patch: Partial<LibraryBook>) => void;
  // A change of cover, which takes the spine with it.
  onCover: (patch: Partial<LibraryBook>, url: string | null) => void;
  onRemove: () => void;
  onClose: () => void;
}

const BookEditor: React.FC<BookEditorProps> = ({
  book,
  onPatch,
  onCover,
  onRemove,
  onClose,
}) => {
  const currentBinding = bindingIndexFor(book);
  const currentGenre = genreOf(book);
  const shelfCover = book.poster ?? bookCoverUrl(book.coverId, 'M');

  return (
    <div
      className={styles.overlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.modal}>
        <input
          className={styles.titleInput}
          value={book.title}
          aria-label="Book title"
          onChange={(e) => onPatch({ title: e.target.value })}
        />
        <p className={styles.modalSub}>
          {book.authors.join(', ') || 'AUTHOR UNKNOWN'}
          {book.published ? ` · ${book.published}` : ''}
        </p>

        <span className={styles.fieldLabel}>SHELF</span>
        <div className={styles.optionRow}>
          {BOOK_GENRES.map((genre) => {
            const active = currentGenre === genre;
            return (
              <button
                key={genre}
                type="button"
                className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                style={active ? { backgroundColor: '#00a9fb' } : undefined}
                onClick={() => onPatch({ genre })}
              >
                {genre}
              </button>
            );
          })}
        </div>

        <span className={styles.fieldLabel}>SPINE</span>
        <div className={styles.spineRow}>
          {book.spine && (
            <button
              type="button"
              className={`${styles.spineSwatch} ${
                book.binding == null ? styles.spineSwatchActive : ''
              }`}
              style={{ backgroundColor: book.spine.base, color: book.spine.ink }}
              aria-label="Match the cover"
              aria-pressed={book.binding == null}
              onClick={() => onPatch({ binding: null })}
            >
              <span className={styles.spineSwatchLine} />
            </button>
          )}
          {Array.from({ length: BINDING_COUNT }, (_, i) => {
            const swatch = bindingAt(i);
            const active = currentBinding === i;
            return (
              <button
                key={i}
                type="button"
                className={`${styles.spineSwatch} ${active ? styles.spineSwatchActive : ''}`}
                style={{ background: swatch.base, color: swatch.ink }}
                aria-label={`Binding ${i + 1}`}
                aria-pressed={active}
                onClick={() => onPatch({ binding: i })}
              >
                {/* Same gilt line the real spine carries, so a swatch looks
                    like what it is going to produce. */}
                <span className={styles.spineSwatchLine} />
              </button>
            );
          })}
          {book.binding != null && !book.spine && (
            <button
              type="button"
              className={styles.chip}
              onClick={() => onPatch({ binding: null })}
            >
              AUTO
            </button>
          )}
        </div>

        <ArtUpload
          gameId={book.id}
          keepShape
          currentArt={shelfCover}
          hasCustomArt={Boolean(book.customArt)}
          onUploaded={(url) => onCover({ poster: url, customArt: true }, url)}
          onCleared={() =>
            onCover({ poster: null, customArt: false }, bookCoverUrl(book.coverId, 'M'))
          }
        />

        <div className={styles.modalActions}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonDanger}`}
            onClick={onRemove}
          >
            REMOVE
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonConfirm}`}
            onClick={onClose}
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
};

export default BookEditor;
