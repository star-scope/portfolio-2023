import React, { useCallback, useRef } from 'react';
import styles from './library.module.css';
import { STATUS_BY_ID, coverUrl, ratingColor, type LibraryGame } from '../../lib/libraryTypes';

interface GameCardProps {
  game: LibraryGame;
  onOpen: (id: string) => void;
}

// How far the card leans at the very corner. Small on purpose: the tilt should
// register as the card reacting, not as it swinging about.
const MAX_TILT_DEG = 7;

function formatReleaseDate(released: string | null): string {
  if (!released) return 'RELEASE DATE UNKNOWN';
  // RAWG hands back YYYY-MM-DD. Parsing it as a Date would read it as UTC and
  // show the previous day for anyone west of Greenwich, so it is split by hand.
  const [y, m, d] = released.split('-');
  const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  const month = months[Number(m) - 1];
  if (!month || !d) return y ?? 'RELEASE DATE UNKNOWN';
  return `${Number(d)} ${month} ${y}`;
}

const GameCard: React.FC<GameCardProps> = ({ game, onOpen }) => {
  const ref = useRef<HTMLButtonElement>(null);
  const frame = useRef<number | null>(null);

  const handleMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const el = ref.current;
    if (!el) return;
    const { clientX, clientY } = e;

    // Pointer moves fire far faster than the screen refreshes, so the work is
    // folded into the next frame and written straight to the element: putting
    // this through React state would re-render the whole grid per pixel.
    if (frame.current != null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const rect = el.getBoundingClientRect();
      const x = (clientX - rect.left) / rect.width - 0.5;
      const y = (clientY - rect.top) / rect.height - 0.5;
      el.style.setProperty('--tilt-x', `${(-y * MAX_TILT_DEG).toFixed(2)}deg`);
      el.style.setProperty('--tilt-y', `${(x * MAX_TILT_DEG).toFixed(2)}deg`);
      // Drives the sheen, so the highlight follows the pointer.
      el.style.setProperty('--pointer-x', `${((x + 0.5) * 100).toFixed(1)}%`);
      el.style.setProperty('--pointer-y', `${((y + 0.5) * 100).toFixed(1)}%`);
    });
  }, []);

  const handleLeave = useCallback(() => {
    const el = ref.current;
    if (frame.current != null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    if (!el) return;
    el.style.setProperty('--tilt-x', '0deg');
    el.style.setProperty('--tilt-y', '0deg');
    el.style.setProperty('--pointer-x', '50%');
    el.style.setProperty('--pointer-y', '50%');
  }, []);

  const status = STATUS_BY_ID[game.status];

  return (
    <button
      ref={ref}
      type="button"
      className={styles.gameCard}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onBlur={handleLeave}
      onClick={() => onOpen(game.id)}
    >
      <span className={styles.gameCardInner}>
        {game.cover ? (
          <img
            className={styles.gameCardArt}
            src={coverUrl(game.cover, 'hero') ?? undefined}
            alt={game.name}
            loading="lazy"
          />
        ) : (
          <span className={styles.gameCardNoArt}>NO ART</span>
        )}

        {/* Each layer blurs harder than the one before and is masked to a band
            slightly higher up, so the blur ramps in gradually instead of
            starting at a visible seam. */}
        <span className={styles.blurStack} aria-hidden="true">
          <span className={styles.blurLayer1} />
          <span className={styles.blurLayer2} />
          <span className={styles.blurLayer3} />
          <span className={styles.blurLayer4} />
          <span className={styles.blurLayer5} />
          <span className={styles.blurLayer6} />
        </span>
        <span className={styles.gameCardScrim} aria-hidden="true" />
        <span className={styles.gameCardSheen} aria-hidden="true" />

        <span className={styles.gameCardBody}>
          <span className={styles.gameCardTitle}>{game.name}</span>
          <span className={styles.gameCardDate}>{formatReleaseDate(game.released)}</span>

          <span className={styles.gameCardTags}>
            <span className={styles.gameCardStatus} style={{ backgroundColor: status?.color || '#555' }}>
              {status?.label || game.status}
            </span>
            {game.platforms.slice(0, 2).map((p) => (
              <span key={p} className={styles.gameCardTag}>
                {p}
              </span>
            ))}
            {game.platforms.length > 2 && (
              <span className={styles.gameCardTag}>+{game.platforms.length - 2}</span>
            )}
          </span>
        </span>

        {game.rating != null && (
          <span className={styles.gameCardScore} style={{ color: ratingColor(game.rating) }}>
            <span className={styles.gameCardScoreNum}>{game.rating}</span>
          </span>
        )}
      </span>
    </button>
  );
};

export default GameCard;
