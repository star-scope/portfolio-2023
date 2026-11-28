import React from 'react';
import styles from './library.module.css';
import GameSearch, { type PickedGame } from './gameSearch';
import PlatformPicker from './platformPicker';
import ArtUpload from './artUpload';
import {
  GENRE_GROUPS,
  STATUSES,
  coverUrl,
  genreLabel,
  type LibraryGame,
} from '../../lib/libraryTypes';

interface GameEditorProps {
  game: LibraryGame;
  onPatch: (patch: Partial<LibraryGame>) => void;
  onRemove: () => void;
  onClose: () => void;
  // Pointing an entry at a different database record changes its id, which
  // only the page holding the whole collection can do. Left out elsewhere,
  // and the control is hidden rather than offered and then refused.
  replace?: {
    active: boolean;
    onToggle: () => void;
    otherIds: string[];
    onPick: (picked: PickedGame) => void;
  };
}

// The editing dialog, lifted out of the games tab so a game's own page can
// open the same one rather than sending you back to the grid to do it.
const GameEditor: React.FC<GameEditorProps> = ({ game, onPatch, onRemove, onClose, replace }) => (
  <div
    className={styles.overlay}
    onClick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div className={styles.modal}>
      {/* Editable, because a database title is not always the one worth
          keeping, and retyping it should not mean rebuilding the entry. */}
      <input
        className={styles.titleInput}
        value={game.name}
        aria-label="Game title"
        onChange={(e) => onPatch({ name: e.target.value })}
      />
      <p className={styles.modalSub}>
        {game.released ? game.released.slice(0, 4) : 'RELEASE YEAR UNKNOWN'}
        {replace && (
          <button type="button" className={styles.fieldAction} onClick={replace.onToggle}>
            {replace.active ? 'KEEP THIS ONE' : 'WRONG GAME OR ART?'}
          </button>
        )}
      </p>

      {replace?.active && (
        <div className={styles.replacePanel}>
          <p className={styles.replaceHint}>
            Pick the right entry. Your status, platforms, rating and notes stay as they are.
          </p>
          <GameSearch
            placeholder="SEARCH FOR THE CORRECT GAME"
            autoFocus
            inline
            libraryGames={[]}
            usedIds={replace.otherIds}
            usedLabel="ALREADY ADDED"
            onPick={replace.onPick}
          />
        </div>
      )}

      <span className={styles.fieldLabel}>STATUS</span>
      <div className={styles.optionRow}>
        {STATUSES.map((s) => {
          const active = game.status === s.id;
          return (
            <button
              key={s.id}
              type="button"
              data-tip={s.hint}
              className={`${styles.chip} ${active ? styles.chipActive : ''}`}
              style={active ? { backgroundColor: s.color } : undefined}
              onClick={() => onPatch({ status: s.id })}
            >
              {/* Always rendered: dropping the dot when selected changed the
                  chip's width and shifted every chip after it, which moved
                  the row out from under the pointer mid-click. */}
              <span
                className={styles.chipDot}
                style={{ backgroundColor: active ? 'rgba(17, 17, 17, 0.5)' : s.color }}
              />
              {s.label}
            </button>
          );
        })}
      </div>

      <PlatformPicker
        selected={game.platforms}
        onToggle={(p) =>
          onPatch({
            platforms: game.platforms.includes(p)
              ? game.platforms.filter((x) => x !== p)
              : [...game.platforms, p],
          })
        }
        availablePlatforms={game.availablePlatforms}
        stores={game.stores}
      />

      <ArtUpload
        gameId={game.id}
        currentArt={game.poster ?? coverUrl(game.cover, 'card')}
        hasCustomArt={Boolean(game.customArt)}
        onUploaded={(url) => onPatch({ poster: url, customArt: true })}
        onCleared={() =>
          // Back to undefined rather than null: null is the recorded answer
          // "there is no Steam capsule for this", which would stop the
          // backfill ever looking again.
          onPatch({ poster: undefined, customArt: false })
        }
      />

      <span className={styles.fieldLabel}>GENRES</span>
      {GENRE_GROUPS.map((group) => (
        <div key={group.group} className={styles.platformGroup}>
          <div className={styles.platformGroupName}>{group.group.toUpperCase()}</div>
          <div className={styles.optionRow}>
            {group.genres.map((genre) => {
              const own = game.genres ?? [];
              const active = own.includes(genre);
              return (
                <button
                  key={genre}
                  type="button"
                  className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                  style={active ? { backgroundColor: '#00a9fb' } : undefined}
                  onClick={() =>
                    onPatch({
                      genres: active ? own.filter((x) => x !== genre) : [...own, genre],
                    })
                  }
                >
                  {genreLabel(genre)}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className={styles.modalActions}>
        <button type="button" className={`${styles.button} ${styles.buttonDanger}`} onClick={onRemove}>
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

export default GameEditor;
