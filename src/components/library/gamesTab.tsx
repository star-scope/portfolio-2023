import React, { useEffect, useMemo, useRef, useState } from 'react';
import styles from './library.module.css';
import GameSearch, { type PickedGame } from './gameSearch';
import Dropdown from './dropdown';
import GameCard from './gameCard';
import PlatformPicker from './platformPicker';
import {
  ALL_GENRES,
  ALL_PLATFORMS,
  GENRE_GROUPS,
  genreLabel,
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

// Anything never looked up: undefined poster means it has not been tried.
function needsBackfill(g: LibraryGame): boolean {
  return (
    g.poster === undefined ||
    (g.availablePlatforms?.length ?? 0) === 0 ||
    (g.genres?.length ?? 0) === 0
  );
}

function hasAnythingToBackfill(games: LibraryGame[], done: Set<string>): boolean {
  return games.some((g) => needsBackfill(g) && !done.has(g.id));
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
  // Narrows the list that is already here, as opposed to the search above that
  // reaches out to RAWG to add something new.
  const [nameFilter, setNameFilter] = useState('');
  const [genreFilter, setGenreFilter] = useState<string[]>([]);
  const [genreOpen, setGenreOpen] = useState(false);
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

  // Only offer genres something is actually tagged with, so the menu is not a
  // wall of options that return nothing.
  const usedGenres = useMemo(() => {
    const set = new Set<string>();
    for (const g of games) for (const genre of g.genres ?? []) set.add(genre);
    return ALL_GENRES.filter((g) => set.has(g));
  }, [games]);

  const visible = useMemo(() => {
    const needle = nameFilter.trim().toLowerCase();
    const filtered = games.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (platformFilter !== 'all' && !g.platforms.includes(platformFilter)) return false;
      if (needle && !g.name.toLowerCase().includes(needle)) return false;
      // Every chosen genre has to be present, so picking two narrows rather
      // than widens.
      if (genreFilter.length > 0) {
        const own = g.genres ?? [];
        if (!genreFilter.every((genre) => own.includes(genre))) return false;
      }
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
  }, [games, statusFilter, platformFilter, sort, nameFilter, genreFilter]);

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
      genres: picked.genres ?? [],
      rating: null,
      notes: '',
      addedAt: Date.now(),
    };
    onChange([entry, ...games]);
    setShowAllPlatforms(false);
    setEditingId(entry.id);
  };

  // The sweep above runs over time, so it must not patch a stale copy of the
  // list it captured when it started.
  const gamesRef = useRef(games);
  gamesRef.current = games;

  const updateGameById = (id: string, patch: Partial<LibraryGame>) => {
    onChange(gamesRef.current.map((g) => (g.id === id ? { ...g, ...patch } : g)));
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

  useEffect(() => {
    if (!genreOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement)?.closest?.(`.${styles.genreFilter}`)) setGenreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGenreOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [genreOpen]);

  // Artwork, genres and stores all arrived after the first entries were saved,
  // so most of the library has gaps. Rather than making every one of them wait
  // to be opened, they are filled in on load, a few at a time so the page is
  // not firing twenty requests at once. Each id is attempted once per session,
  // and a game with no Steam art records that fact so it is not asked again.
  useEffect(() => {
    if (!hasAnythingToBackfill(games, backfilled.current)) return;
    let stopped = false;

    (async () => {
      const queue = games
        .filter((g) => needsBackfill(g) && !backfilled.current.has(g.id))
        .map((g) => g.id);

      const worker = async () => {
        while (!stopped) {
          const id = queue.shift();
          if (!id) return;
          backfilled.current.add(id);
          try {
            const response = await fetch(`/api/library/game?id=${encodeURIComponent(id)}`);
            if (!response.ok) continue;
            const body = await response.json();
            if (stopped) return;
            const patch: Partial<LibraryGame> = {};
            if (Array.isArray(body.platforms) && body.platforms.length > 0) {
              patch.availablePlatforms = body.platforms;
              patch.stores = Array.isArray(body.stores) ? body.stores : [];
            }
            if (Array.isArray(body.genres) && body.genres.length > 0) patch.genres = body.genres;
            patch.poster = typeof body.poster === 'string' ? body.poster : null;
            updateGameById(id, patch);
          } catch {
            // A gap left unfilled is not worth interrupting anything for.
          }
        }
      };

      await Promise.all([worker(), worker(), worker()]);
    })();

    return () => {
      stopped = true;
    };
    // Runs off the set of ids rather than the games themselves, so filling one
    // in does not immediately restart the sweep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [games.map((g) => g.id).join(',')]);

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
      genres: picked.genres ?? target.genres ?? [],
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
    // Genres arrived after platforms did, so an entry can have one and not the
    // other. Either gap is worth a lookup.
    const hasPlatforms = (editing.availablePlatforms?.length ?? 0) > 0;
    const hasGenres = (editing.genres?.length ?? 0) > 0;
    // undefined means never looked for; null means looked and there is none.
    const posterResolved = editing.poster !== undefined;
    if (hasPlatforms && hasGenres && posterResolved) return;
    if (backfilled.current.has(editing.id)) return;

    backfilled.current.add(editing.id);
    const id = editing.id;
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch(`/api/library/game?id=${encodeURIComponent(id)}`);
        if (!response.ok) return;
        const body = await response.json();
        if (cancelled) return;
        const patch: Partial<LibraryGame> = {};
        if (Array.isArray(body.platforms) && body.platforms.length > 0) {
          patch.availablePlatforms = body.platforms;
          patch.stores = Array.isArray(body.stores) ? body.stores : [];
        }
        if (Array.isArray(body.genres) && body.genres.length > 0) patch.genres = body.genres;
        // Recorded either way, so a game with no Steam art is not looked up
        // again every time its editor opens.
        patch.poster = typeof body.poster === 'string' ? body.poster : null;
        if (Object.keys(patch).length > 0) updateGame(id, patch);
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
        placeholder="Search any game to add it to your library"
        onPick={addGame}
        libraryGames={games}
        usedIds={games.map((g) => g.id)}
        usedLabel="IN LIBRARY"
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
            aria-label="Find a game already in your library"
            onChange={(e) => setNameFilter(e.target.value)}
          />
          {nameFilter && (
            <button
              type="button"
              className={styles.listSearchClear}
              aria-label="Clear the list filter"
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

        <div className={styles.genreFilter}>
          <button
            type="button"
            className={`${styles.genreButton} ${genreFilter.length > 0 ? styles.genreButtonActive : ''}`}
            aria-label="Filter by genre"
            aria-haspopup="true"
            aria-expanded={genreOpen}
            onClick={() => setGenreOpen(!genreOpen)}
          >
            <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true">
              <path
                d="M1 2.5h12M3.2 7h7.6M5.4 11.5h3.2"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
            {genreFilter.length > 0 && <span className={styles.genreCount}>{genreFilter.length}</span>}
          </button>

          {genreOpen && (
            <div className={styles.genrePanel}>
              <div className={styles.genrePanelHead}>
                <span>FILTER BY GENRE</span>
                {genreFilter.length > 0 && (
                  <button type="button" className={styles.fieldAction} onClick={() => setGenreFilter([])}>
                    CLEAR
                  </button>
                )}
              </div>

              {usedGenres.length === 0 ? (
                <p className={styles.genreEmpty}>
                  Nothing is tagged yet. Open a game to give it genres.
                </p>
              ) : (
                GENRE_GROUPS.map((group) => {
                  const options = group.genres.filter((g) => usedGenres.includes(g));
                  if (options.length === 0) return null;
                  return (
                    <div key={group.group} className={styles.platformGroup}>
                      <div className={styles.platformGroupName}>{group.group.toUpperCase()}</div>
                      <div className={styles.optionRow}>
                        {options.map((genre) => {
                          const active = genreFilter.includes(genre);
                          return (
                            <button
                              key={genre}
                              type="button"
                              className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                              style={active ? { backgroundColor: '#00a9fb' } : undefined}
                              onClick={() =>
                                setGenreFilter(
                                  active
                                    ? genreFilter.filter((x) => x !== genre)
                                    : [...genreFilter, genre]
                                )
                              }
                            >
                              {genreLabel(genre)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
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


            <span className={styles.fieldLabel}>GENRES</span>
            {GENRE_GROUPS.map((group) => (
              <div key={group.group} className={styles.platformGroup}>
                <div className={styles.platformGroupName}>{group.group.toUpperCase()}</div>
                <div className={styles.optionRow}>
                  {group.genres.map((genre) => {
                    const own = editing.genres ?? [];
                    const active = own.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                        style={active ? { backgroundColor: '#00a9fb' } : undefined}
                        onClick={() =>
                          updateGame(editing.id, {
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
              <button
                type="button"
                className={`${styles.button} ${styles.buttonDanger}`}
                onClick={() => removeGame(editing.id)}
              >
                REMOVE
              </button>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonConfirm}`}
                onClick={() => setEditingId(null)}
              >
                DONE
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default GamesTab;
