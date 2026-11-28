import React, { useMemo, useState } from 'react';
import styles from './library.module.css';
import GameSearch, { type PickedGame } from './gameSearch';
import {
  ALL_PLATFORMS,
  PLATFORM_GROUPS,
  STATUSES,
  STATUS_BY_ID,
  type GameStatus,
  type LibraryGame,
} from '../../lib/libraryTypes';

interface GamesTabProps {
  games: LibraryGame[];
  onChange: (games: LibraryGame[]) => void;
}

type SortKey = 'added' | 'name' | 'year' | 'rating';

const SORTS: { id: SortKey; label: string }[] = [
  { id: 'added', label: 'RECENTLY ADDED' },
  { id: 'name', label: 'NAME A-Z' },
  { id: 'year', label: 'NEWEST RELEASE' },
  { id: 'rating', label: 'MY RATING' },
];

const GamesTab: React.FC<GamesTabProps> = ({ games, onChange }) => {
  const [statusFilter, setStatusFilter] = useState<GameStatus | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [sort, setSort] = useState<SortKey>('added');
  const [editingId, setEditingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: games.length };
    for (const g of games) map[g.status] = (map[g.status] || 0) + 1;
    return map;
  }, [games]);

  // Only offer platforms that something is actually filed under, so the filter
  // does not list two dozen consoles that return nothing.
  const usedPlatforms = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) for (const p of g.platforms) set.add(p);
    return ALL_PLATFORMS.filter((p) => set.has(p));
  }, [games]);

  const visible = useMemo(() => {
    const filtered = games.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (platformFilter !== 'all' && !g.platforms.includes(platformFilter)) return false;
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'year') return (b.released || '').localeCompare(a.released || '');
      if (sort === 'rating') return (b.rating ?? -1) - (a.rating ?? -1);
      return b.addedAt - a.addedAt;
    });
    return sorted;
  }, [games, statusFilter, platformFilter, sort]);

  const addGame = (picked: PickedGame) => {
    if (games.some((g) => g.id === picked.id)) {
      setEditingId(picked.id);
      return;
    }
    const entry: LibraryGame = {
      id: picked.id,
      name: picked.name,
      released: picked.released,
      cover: picked.cover,
      // New entries land in the backlog, which is the common case for something
      // just bought, and the editor opens straight away to change it.
      status: 'backlog',
      platforms: [],
      rating: null,
      notes: '',
      addedAt: Date.now(),
    };
    onChange([entry, ...games]);
    setEditingId(entry.id);
  };

  const updateGame = (id: string, patch: Partial<LibraryGame>) => {
    onChange(games.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  };

  const removeGame = (id: string) => {
    onChange(games.filter((g) => g.id !== id));
    setEditingId(null);
  };

  const editing = games.find((g) => g.id === editingId) || null;

  return (
    <>
      <GameSearch
        placeholder="SEARCH ANY GAME TO ADD IT TO YOUR LIBRARY"
        onPick={addGame}
        libraryGames={games}
        usedIds={games.map((g) => g.id)}
        usedLabel="IN LIBRARY"
      />

      <div className={styles.filters}>
        <button
          type="button"
          className={`${styles.chip} ${statusFilter === 'all' ? styles.chipActive : ''}`}
          style={statusFilter === 'all' ? { backgroundColor: '#cccccc' } : undefined}
          onClick={() => setStatusFilter('all')}
        >
          ALL <span className={styles.chipCount}>{counts.all || 0}</span>
        </button>

        {STATUSES.map((s) => {
          const active = statusFilter === s.id;
          return (
            <button
              key={s.id}
              type="button"
              title={s.hint}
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

        {usedPlatforms.length > 0 && (
          <select
            className={styles.select}
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            aria-label="Filter by platform"
          >
            <option value="all">ALL PLATFORMS</option>
            {usedPlatforms.map((p) => (
              <option key={p} value={p}>
                {p.toUpperCase()}
              </option>
            ))}
          </select>
        )}

        <select
          className={styles.select}
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          aria-label="Sort games"
        >
          {SORTS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {visible.length === 0 ? (
        <p className={styles.empty}>
          {games.length === 0
            ? 'NOTHING HERE YET. SEARCH ABOVE TO ADD YOUR FIRST GAME.'
            : 'NO GAMES MATCH THESE FILTERS.'}
        </p>
      ) : (
        <div className={styles.grid}>
          {visible.map((game) => {
            const status = STATUS_BY_ID[game.status];
            return (
              <button key={game.id} type="button" className={styles.card} onClick={() => setEditingId(game.id)}>
                {game.cover ? (
                  <img className={styles.cardCover} src={game.cover} alt={game.name} loading="lazy" />
                ) : (
                  <span className={styles.cardCoverEmpty}>NO ART</span>
                )}
                <span className={styles.cardBody}>
                  <span className={styles.cardTitle}>{game.name}</span>
                  <span className={styles.cardYear}>
                    {game.released ? game.released.slice(0, 4) : '—'}
                  </span>
                  <span className={styles.cardFooter}>
                    <span className={styles.statusPill} style={{ backgroundColor: status?.color || '#555' }}>
                      {status?.label || game.status}
                    </span>
                    {game.platforms.slice(0, 2).map((p) => (
                      <span key={p} className={styles.platformPill}>
                        {p}
                      </span>
                    ))}
                    {game.platforms.length > 2 && (
                      <span className={styles.platformPill}>+{game.platforms.length - 2}</span>
                    )}
                    {game.rating != null && <span className={styles.cardRating}>{game.rating}/10</span>}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {editing && (
        <div
          className={styles.overlay}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingId(null);
          }}
        >
          <div className={styles.modal}>
            <h2 className={styles.modalTitle}>{editing.name}</h2>
            <p className={styles.modalSub}>
              {editing.released ? editing.released.slice(0, 4) : 'RELEASE YEAR UNKNOWN'}
            </p>

            <span className={styles.fieldLabel}>STATUS</span>
            <div className={styles.optionRow}>
              {STATUSES.map((s) => {
                const active = editing.status === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    title={s.hint}
                    className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                    style={active ? { backgroundColor: s.color } : undefined}
                    onClick={() => updateGame(editing.id, { status: s.id })}
                  >
                    {/* Always rendered: dropping the dot when selected changed
                        the chip's width and shifted every chip after it, which
                        moved the row out from under the pointer mid-click. */}
                    <span
                      className={styles.chipDot}
                      style={{ backgroundColor: active ? 'rgba(17, 17, 17, 0.5)' : s.color }}
                    />
                    {s.label}
                  </button>
                );
              })}
            </div>

            <span className={styles.fieldLabel}>OWNED ON</span>
            {PLATFORM_GROUPS.map((group) => (
              <div key={group.group} className={styles.platformGroup}>
                <div className={styles.platformGroupName}>{group.group.toUpperCase()}</div>
                <div className={styles.optionRow}>
                  {group.platforms.map((p) => {
                    const active = editing.platforms.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                        style={active ? { backgroundColor: '#00a9fb' } : undefined}
                        onClick={() =>
                          updateGame(editing.id, {
                            platforms: active
                              ? editing.platforms.filter((x) => x !== p)
                              : [...editing.platforms, p],
                          })
                        }
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <span className={styles.fieldLabel}>MY RATING</span>
            <select
              className={styles.select}
              value={editing.rating ?? ''}
              onChange={(e) =>
                updateGame(editing.id, { rating: e.target.value === '' ? null : Number(e.target.value) })
              }
              aria-label="My rating"
            >
              <option value="">NOT RATED</option>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n} / 10
                </option>
              ))}
            </select>

            <span className={styles.fieldLabel}>NOTES</span>
            <textarea
              className={styles.notes}
              value={editing.notes}
              placeholder="Anything worth remembering about this one"
              onChange={(e) => updateGame(editing.id, { notes: e.target.value })}
            />

            <div className={styles.modalActions}>
              <button type="button" className={styles.button} onClick={() => setEditingId(null)}>
                DONE
              </button>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonDanger}`}
                onClick={() => removeGame(editing.id)}
              >
                REMOVE
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default GamesTab;
