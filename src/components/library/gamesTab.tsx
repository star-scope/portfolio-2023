import React, { useEffect, useMemo, useRef, useState } from 'react';
import styles from './library.module.css';
import GameSearch, { type PickedGame } from './gameSearch';
import Dropdown from './dropdown';
import GameCard from './gameCard';
import PlatformPicker from './platformPicker';
import {
  ALL_PLATFORMS,
  PLATFORM_GROUPS,
  STATUSES,
  STATUS_BY_ID,
  defaultPlatformsFor,
  ownablePlatformsFor,
  ratingColor,
  ratingLabel,
  type GameStatus,
  type LibraryGame,
} from '../../lib/libraryTypes';

interface GamesTabProps {
  games: LibraryGame[];
  onChange: (games: LibraryGame[]) => void;
  // Lets the page keep GOTY picks pointing at the right game when an entry's
  // underlying database record is swapped for a different one.
  onGameReplaced?: (oldId: string, next: { id: string; name: string; cover: string | null }) => void;
}

type SortKey = 'added' | 'name' | 'year' | 'oldest' | 'rating';

const SORTS: { id: SortKey; label: string }[] = [
  { id: 'year', label: 'NEWEST RELEASE' },
  { id: 'oldest', label: 'OLDEST RELEASE' },
  { id: 'name', label: 'NAME A-Z' },
  { id: 'rating', label: 'MY RATING' },
  { id: 'added', label: 'RECENTLY ADDED' },
];

const GamesTab: React.FC<GamesTabProps> = ({ games, onChange, onGameReplaced }) => {
  const [statusFilter, setStatusFilter] = useState<GameStatus | 'all'>('all');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [sort, setSort] = useState<SortKey>('year');
  const [editingId, setEditingId] = useState<string | null>(null);
  // Per-open escape hatch from the narrowed platform list, for the cases RAWG
  // gets wrong or does not know about.
  const [showAllPlatforms, setShowAllPlatforms] = useState(false);
  // True while the open entry is being pointed at a different database record.
  const [replacing, setReplacing] = useState(false);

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
      if (sort === 'rating') return (b.rating ?? -1) - (a.rating ?? -1);
      if (sort === 'added') return b.addedAt - a.addedAt;
      // Games with no known release date sort last either way, rather than
      // leading the list because an empty string compares low.
      const aYear = a.released || '';
      const bYear = b.released || '';
      if (!aYear && !bYear) return a.name.localeCompare(b.name);
      if (!aYear) return 1;
      if (!bYear) return -1;
      return sort === 'oldest' ? aYear.localeCompare(bYear) : bYear.localeCompare(aYear);
    });
    return sorted;
  }, [games, statusFilter, platformFilter, sort]);

  const addGame = (picked: PickedGame) => {
    if (games.some((g) => g.id === picked.id)) {
      openEditor(picked.id);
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
      // Most of what gets added is bought on Steam, so default to it whenever
      // the game actually exists there and leave it empty when it does not,
      // rather than filing a Switch release under a storefront it never had.
      platforms: defaultPlatformsFor(picked.platforms, picked.stores),
      // Kept from the search result so the editor can narrow the picker.
      availablePlatforms: picked.platforms,
      stores: picked.stores,
      rating: null,
      notes: '',
      addedAt: Date.now(),
    };
    onChange([entry, ...games]);
    setShowAllPlatforms(false);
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

  // The picker shows only platforms the game actually shipped on. Anything
  // already ticked stays visible regardless, so a choice made before this
  // existed, or one RAWG does not know about, can still be seen and removed.
  const ownable = editing ? ownablePlatformsFor(editing.availablePlatforms, editing.stores) : ALL_PLATFORMS;
  const narrowed = ownable.length < ALL_PLATFORMS.length;
  const allowed = new Set(
    showAllPlatforms ? ALL_PLATFORMS : [...ownable, ...(editing?.platforms ?? [])]
  );
  const visibleGroups = PLATFORM_GROUPS.map((group) => ({
    ...group,
    platforms: group.platforms.filter((p) => allowed.has(p)),
  })).filter((group) => group.platforms.length > 0);

  const openEditor = (id: string) => {
    setShowAllPlatforms(false);
    setReplacing(false);
    setEditingId(id);
  };

  // RAWG carries a lot of fan projects and mislabelled entries, so the wrong
  // record gets picked sometimes ("counter strike", 2021, with a screenshot for
  // a cover). This repoints an entry at the right record while keeping the
  // status, platforms, rating and notes already set against it.
  const replaceGame = (target: LibraryGame, picked: PickedGame) => {
    if (picked.id !== target.id && games.some((g) => g.id === picked.id)) {
      // That record is already its own entry; merging them is not something to
      // decide on the user's behalf.
      setReplacing(false);
      return;
    }

    const updated: LibraryGame = {
      ...target,
      id: picked.id,
      name: picked.name,
      released: picked.released,
      cover: picked.cover,
      availablePlatforms: picked.platforms,
      stores: picked.stores,
    };

    onChange(games.map((g) => (g.id === target.id ? updated : g)));
    if (picked.id !== target.id) {
      onGameReplaced?.(target.id, { id: picked.id, name: picked.name, cover: picked.cover });
    }
    setReplacing(false);
    setEditingId(updated.id);
  };

  // Entries added before platforms were recorded have nothing to narrow by.
  // Look them up once, on open, so they stop being second class. Ids already
  // tried are remembered so a game RAWG knows nothing about is not re-fetched
  // every time its editor opens.
  const backfilled = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!editing) return;
    if (editing.availablePlatforms && editing.availablePlatforms.length > 0) return;
    if (backfilled.current.has(editing.id)) return;

    backfilled.current.add(editing.id);
    const id = editing.id;
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch(`/api/library/game?id=${encodeURIComponent(id)}`);
        if (!response.ok) return;
        const body = await response.json();
        if (cancelled || !Array.isArray(body.platforms) || body.platforms.length === 0) return;
        updateGame(id, {
          availablePlatforms: body.platforms,
          stores: Array.isArray(body.stores) ? body.stores : [],
        });
      } catch {
        // A failed lookup just leaves the full picker in place.
      }
    })();

    return () => {
      cancelled = true;
    };
    // Only the identity of the open game should trigger this, not every edit
    // made to it while the modal is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);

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
          <Dropdown
            ariaLabel="Filter by platform"
            value={platformFilter}
            onChange={setPlatformFilter}
            options={[
              { value: 'all', label: 'ALL PLATFORMS' },
              ...usedPlatforms.map((p) => ({ value: p, label: p.toUpperCase() })),
            ]}
          />
        )}

        <Dropdown
          ariaLabel="Sort games"
          value={sort}
          onChange={(v) => setSort(v as SortKey)}
          options={SORTS.map((s) => ({ value: s.id, label: s.label }))}
        />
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
            return <GameCard key={game.id} game={game} onOpen={openEditor} />;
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
            {/* Editable, because a database title is not always the one worth
                keeping, and retyping it should not mean rebuilding the entry. */}
            <input
              className={styles.titleInput}
              value={editing.name}
              aria-label="Game title"
              onChange={(e) => updateGame(editing.id, { name: e.target.value })}
            />
            <p className={styles.modalSub}>
              {editing.released ? editing.released.slice(0, 4) : 'RELEASE YEAR UNKNOWN'}
              <button
                type="button"
                className={styles.fieldAction}
                onClick={() => setReplacing(!replacing)}
              >
                {replacing ? 'KEEP THIS ONE' : 'WRONG GAME OR ART?'}
              </button>
            </p>

            {replacing && (
              <div className={styles.replacePanel}>
                <p className={styles.replaceHint}>
                  Pick the right entry. Your status, platforms, rating and notes stay as they are.
                </p>
                <GameSearch
                  placeholder="SEARCH FOR THE CORRECT GAME"
                  autoFocus
                  inline
                  libraryGames={[]}
                  usedIds={games.filter((g) => g.id !== editing.id).map((g) => g.id)}
                  usedLabel="ALREADY ADDED"
                  onPick={(picked) => replaceGame(editing, picked)}
                />
              </div>
            )}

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

            <PlatformPicker
              selected={editing.platforms}
              onToggle={(p) =>
                updateGame(editing.id, {
                  platforms: editing.platforms.includes(p)
                    ? editing.platforms.filter((x) => x !== p)
                    : [...editing.platforms, p],
                })
              }
              availablePlatforms={editing.availablePlatforms}
              stores={editing.stores}
            />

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
