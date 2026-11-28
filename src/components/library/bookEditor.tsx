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
  // Other covers Open Library holds for this work, which is usually where a
  // better one is. Empty until the detail fetch lands.
  otherCovers: number[];
  onPatch: (patch: Partial<LibraryBook>) => void;
  onRemove: () => void;
  onClose: () => void;
}

const BookEditor: React.FC<BookEditorProps> = ({
  book,
  otherCovers,
  onPatch,
  onRemove,
  onClose,
}) => {
  const currentBinding = bindingIndexFor(book);
  const currentGenre = genreOf(book);
  const shelfCover = book.poster ?? bookCoverUrl(book.coverId, 'M');

  // Whatever Open Library has, with the one in use first and no repeats.
  const covers = Array.from(
    new Set([...(book.coverId != null ? [book.coverId] : []), ...otherCovers])
  );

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
        <p className={styles.artHint}>
          The binding on the shelf. Picked from the title when nothing is chosen.
        </p>
        <div className={styles.spineRow}>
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
          {book.binding != null && (
            <button
              type="button"
              className={styles.chip}
              onClick={() => onPatch({ binding: undefined })}
            >
              AUTO
            </button>
          )}
        </div>

        <span className={styles.fieldLabel}>COVER</span>
        {covers.length > 1 && (
          <>
            <p className={styles.artHint}>
              Open Library holds {covers.length} for this one. Editions differ, so a better
              cover is often just a different printing.
            </p>
            <div className={styles.coverRow}>
              {covers.slice(0, 12).map((coverId) => {
                const active = !book.customArt && book.coverId === coverId;
                return (
                  <button
                    key={coverId}
                    type="button"
                    className={`${styles.coverPick} ${active ? styles.coverPickActive : ''}`}
                    aria-label={`Use cover ${coverId}`}
                    aria-pressed={active}
                    // Choosing one of these means the uploaded image is no
                    // longer what is wanted, so the override is dropped.
                    onClick={() => onPatch({ coverId, poster: undefined, customArt: false })}
                  >
                    <img src={bookCoverUrl(coverId, 'M') ?? undefined} alt="" loading="lazy" />
                  </button>
                );
              })}
            </div>
          </>
        )}

        <ArtUpload
          gameId={book.id}
          currentArt={shelfCover}
          hasCustomArt={Boolean(book.customArt)}
          onUploaded={(url) => onPatch({ poster: url, customArt: true })}
          onCleared={() => onPatch({ poster: undefined, customArt: false })}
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
