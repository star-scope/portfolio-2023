import React, { useRef, useState } from 'react';
import styles from './library.module.css';
import GameSearch, { type PickedGame } from './gameSearch';
import PlatformPicker from './platformPicker';
import {
  GOTY_SLOTS,
  RANK_STYLES,
  STATUSES,
  coverUrl,
  defaultPlatformsFor,
  gotyYears,
  type GameStatus,
  type GotyByYear,
  type GotyPick,
  type LibraryGame,
} from '../../lib/libraryTypes';

interface GotyTabProps {
  goty: GotyByYear;
  games: LibraryGame[];
  onChange: (goty: GotyByYear) => void;
  // Ranking a game also files it in the library, so this tab has to be able to
  // add to it rather than only read from it.
  onGamesChange: (games: LibraryGame[]) => void;
}

interface SlotTarget {
  year: number;
  rank: number;
}

// What the dialog holds before it is committed to a slot and to the library.
interface Draft {
  gameId: string;
  name: string;
  released: string | null;
  cover: string | null;
  availablePlatforms: string[];
  stores: string[];
  status: GameStatus;
  platforms: string[];
  alreadyInLibrary: boolean;
}

const RANKS = Array.from({ length: GOTY_SLOTS }, (_, i) => i + 1);

const GotyTab: React.FC<GotyTabProps> = ({ goty, games, onChange, onGamesChange }) => {
  const [target, setTarget] = useState<SlotTarget | null>(null);
  // Pointer dragging rather than HTML5 drag and drop: the native kind cannot
  // move the element with the cursor or animate the others out of its way.
  interface DragState {
    year: number;
    from: number;
    over: number;
    dx: number;
    dy: number;
  }
  const [drag, setDrag] = useState<DragState | null>(null);
  // Where each slot in the dragged row started, measured once so the shifts
  // can be worked out without re-reading layout on every pointer move.
  const rects = useRef<DOMRect[]>([]);
  const origin = useRef({ x: 0, y: 0 });
  const dragRef = useRef<DragState | null>(null);
  // A drag ends in a click, so the dialog has to be told to stay shut.
  const justDropped = useRef(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const years = gotyYears();

  const picksFor = (year: number): GotyPick[] => goty[String(year)] || [];

  const pickAt = (year: number, rank: number): GotyPick | undefined =>
    picksFor(year).find((p) => p.rank === rank);

  const draftFromLibrary = (entry: LibraryGame): Draft => ({
    gameId: entry.id,
    name: entry.name,
    released: entry.released,
    cover: entry.cover,
    availablePlatforms: entry.availablePlatforms ?? [],
    stores: entry.stores ?? [],
    status: entry.status,
    platforms: entry.platforms,
    alreadyInLibrary: true,
  });

  const openSlot = (year: number, rank: number) => {
    const existing = pickAt(year, rank);
    if (!existing) {
      setDraft(null);
    } else {
      const entry = games.find((g) => g.id === existing.gameId);
      setDraft(
        entry
          ? draftFromLibrary(entry)
          : {
              gameId: existing.gameId,
              name: existing.name,
              released: null,
              cover: existing.cover,
              availablePlatforms: existing.availablePlatforms ?? [],
              stores: [],
              // Picks made before ranking also filed the game default to
              // finished, which is the usual reason something gets ranked.
              status: 'completed',
              platforms: existing.platform ? [existing.platform] : [],
              alreadyInLibrary: false,
            }
      );
    }
    setTarget({ year, rank });
  };

  // Ranks are positions rather than something a game carries, so dropping one
  // on another rank inserts it there and pushes everything between along by
  // one. Swapping the two would leave the rest of the order untouched, which
  // is not what moving a game up a top five means.
  const moveWithinYear = (year: number, fromRank: number, toRank: number) => {
    if (fromRank === toRank) return;
    const ordered = [...picksFor(year)].sort((a, b) => a.rank - b.rank);
    const fromIndex = ordered.findIndex((p) => p.rank === fromRank);
    if (fromIndex === -1) return;

    const [moved] = ordered.splice(fromIndex, 1);
    // Only as far as the end of what is actually filled.
    const toIndex = Math.min(Math.max(toRank - 1, 0), ordered.length);
    ordered.splice(toIndex, 0, moved);

    onChange({
      ...goty,
      [String(year)]: ordered.map((p, i) => ({ ...p, rank: i + 1 })),
    });
  };

  // Where a slot sits while a drag is in progress: the dragged one follows the
  // pointer, and the ones it has passed step into the gap it left.
  const slotOffset = (year: number, rank: number): string | undefined => {
    if (!drag || drag.year !== year) return undefined;
    const i = rank - 1;
    if (i === drag.from - 1) return `translate(${drag.dx}px, ${drag.dy}px)`;

    const from = drag.from - 1;
    const over = drag.over - 1;
    let shiftTo = i;
    if (from < over && i > from && i <= over) shiftTo = i - 1;
    else if (from > over && i >= over && i < from) shiftTo = i + 1;
    if (shiftTo === i) return undefined;

    const a = rects.current[i];
    const b = rects.current[shiftTo];
    if (!a || !b) return undefined;
    return `translate(${b.left - a.left}px, ${b.top - a.top}px)`;
  };

  const closeModal = () => {
    setTarget(null);
    setDraft(null);
  };

  const choose = (game: PickedGame) => {
    const entry = games.find((g) => g.id === game.id);
    if (entry) {
      setDraft(draftFromLibrary(entry));
      return;
    }
    setDraft({
      gameId: game.id,
      name: game.name,
      released: game.released,
      cover: game.cover,
      availablePlatforms: game.platforms,
      stores: game.stores ?? [],
      status: 'completed',
      platforms: defaultPlatformsFor(game.platforms, game.stores),
      alreadyInLibrary: false,
    });
  };

  const togglePlatform = (platform: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      platforms: draft.platforms.includes(platform)
        ? draft.platforms.filter((p) => p !== platform)
        : [...draft.platforms, platform],
    });
  };

  const commit = () => {
    if (!target || !draft) return;

    // File it in the library first: a game good enough to rank is one he has
    // played, so it belongs there whether or not it was ever added by hand.
    const entry = games.find((g) => g.id === draft.gameId);
    if (entry) {
      onGamesChange(
        games.map((g) =>
          g.id === draft.gameId ? { ...g, status: draft.status, platforms: draft.platforms } : g
        )
      );
    } else {
      onGamesChange([
        {
          id: draft.gameId,
          name: draft.name,
          released: draft.released,
          cover: draft.cover,
          status: draft.status,
          platforms: draft.platforms,
          availablePlatforms: draft.availablePlatforms,
          stores: draft.stores,
          rating: null,
          notes: '',
          addedAt: Date.now(),
        },
        ...games,
      ]);
    }

    const key = String(target.year);
    // A game can only hold one rank per year, so taking a new slot releases the
    // one it previously held rather than appearing twice in the same list.
    const rest = picksFor(target.year).filter(
      (p) => p.rank !== target.rank && p.gameId !== draft.gameId
    );
    const next: GotyPick[] = [
      ...rest,
      {
        rank: target.rank,
        gameId: draft.gameId,
        name: draft.name,
        cover: draft.cover,
        platform: draft.platforms[0] ?? null,
        availablePlatforms: draft.availablePlatforms,
      },
    ].sort((a, b) => a.rank - b.rank);

    onChange({ ...goty, [key]: next });
    closeModal();
  };

  // Clearing a slot only unranks the game. Taking it out of the library is a
  // separate decision, made on the games tab.
  const clearSlot = () => {
    if (!target) return;
    const key = String(target.year);
    const next = picksFor(target.year).filter((p) => p.rank !== target.rank);
    const updated = { ...goty };
    if (next.length > 0) {
      updated[key] = next;
    } else {
      delete updated[key];
    }
    onChange(updated);
    closeModal();
  };

  // Which filled slot the pointer is currently over, found by distance to each
  // slot's starting centre rather than by hit testing, since the slots have
  // all been moved out from under the cursor by then.
  const nearestRank = (x: number, y: number, filledCount: number): number => {
    let best = 1;
    let bestDist = Infinity;
    for (let i = 0; i < Math.min(rects.current.length, filledCount); i += 1) {
      const r = rects.current[i];
      if (!r) continue;
      const dx = x - (r.left + r.width / 2);
      const dy = y - (r.top + r.height / 2);
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        best = i + 1;
      }
    }
    return best;
  };

  const startDrag = (e: React.PointerEvent<HTMLButtonElement>, year: number, rank: number) => {
    // Left button only, and never from a keyboard-driven activation.
    if (e.button !== 0) return;
    const row = (e.currentTarget.parentElement as HTMLElement) || null;
    if (!row) return;

    rects.current = Array.from(row.children, (c) => (c as HTMLElement).getBoundingClientRect());
    origin.current = { x: e.clientX, y: e.clientY };
    const state: DragState = { year, from: rank, over: rank, dx: 0, dy: 0 };
    dragRef.current = state;
    setDrag(state);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Capture is an optimisation; the drag still tracks without it.
    }
  };

  const moveDrag = (e: React.PointerEvent<HTMLButtonElement>, filledCount: number) => {
    const current = dragRef.current;
    if (!current) return;
    const dx = e.clientX - origin.current.x;
    const dy = e.clientY - origin.current.y;
    // Ignore the few pixels of travel that come with an ordinary click.
    if (!justDropped.current && Math.abs(dx) + Math.abs(dy) > 4) justDropped.current = true;
    const over = nearestRank(e.clientX, e.clientY, filledCount);
    const next = { ...current, dx, dy, over };
    dragRef.current = next;
    setDrag(next);
  };

  const endDrag = () => {
    const current = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (!current) return;
    if (current.over !== current.from) moveWithinYear(current.year, current.from, current.over);
  };

  const existing = target ? pickAt(target.year, target.rank) : undefined;

  return (
    <>
      <p className={styles.gotyIntro}>
        Five slots a year, back to 2000. Drag a card onto another slot to reorder it. Anything
        ranked here is filed in your library too, so pick from it or search for something new.
      </p>

      {years.map((year) => {
        const picks = picksFor(year);
        return (
          <div key={year} className={styles.yearBlock}>
            <div className={styles.yearHead}>
              <span className={styles.yearLabel}>{year}</span>
              <span className={styles.yearRule} />
              {picks.length > 0 && (
                <span className={styles.yearFilled}>
                  {picks.length}/{GOTY_SLOTS}
                </span>
              )}
            </div>

            <div className={styles.slotRow}>
              {RANKS.map((rank) => {
                const pick = pickAt(year, rank);
                const rankStyle = RANK_STYLES[rank];

                if (!pick) {
                  return (
                    <button
                      key={rank}
                      type="button"
                      className={`${styles.slot} ${styles.slotEmpty}`}
                      onClick={() => openSlot(year, rank)}
                      aria-label={`Add a number ${rank} pick for ${year}`}
                    >
                      <span className={styles.slotEmptyRank}>{rankStyle.label}</span>
                      <span aria-hidden="true">+</span>
                    </button>
                  );
                }

                return (
                  <button
                    key={rank}
                    type="button"
                    className={`${styles.slot} ${
                      drag?.year === year && drag?.from === rank ? styles.slotDragging : ''
                    } ${drag && drag.year === year ? styles.slotShifting : ''}`}
                    style={{
                      boxShadow: `0 0 0 1px ${rankStyle.color}44, 0 8px 24px ${rankStyle.glow}`,
                      transform: slotOffset(year, rank),
                    }}
                    onPointerDown={(e) => startDrag(e, year, rank)}
                    onPointerMove={(e) => moveDrag(e, picks.length)}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    onClick={() => {
                      if (justDropped.current) {
                        justDropped.current = false;
                        return;
                      }
                      openSlot(year, rank);
                    }}
                  >
                    <span className={styles.rankBadge} style={{ backgroundColor: rankStyle.color }}>
                      {rankStyle.label}
                    </span>
                    {pick.cover ? (
                      <img
                        className={styles.slotCover}
                        src={coverUrl(pick.cover, 'hero') ?? undefined}
                        alt={pick.name}
                        loading="lazy"
                      />
                    ) : (
                      <span className={styles.cardCoverEmpty}>NO ART</span>
                    )}
                    <span className={styles.slotText}>
                      <span className={styles.slotName}>{pick.name}</span>
                      {pick.platform && <span className={styles.slotPlatform}>{pick.platform}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      {target && (
        <div
          className={styles.overlay}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div className={styles.modal}>
            <h2 className={styles.modalTitle}>
              {RANK_STYLES[target.rank].label} OF {target.year}
            </h2>
            <p className={styles.modalSub}>
              {existing ? `CURRENTLY ${existing.name.toUpperCase()}` : 'EMPTY SLOT'}
            </p>

            {!draft ? (
              <GameSearch
                placeholder="SEARCH FOR A GAME"
                autoFocus
                inline
                libraryGames={games}
                usedIds={picksFor(target.year)
                  .filter((p) => p.rank !== target.rank)
                  .map((p) => p.gameId)}
                usedLabel="ALREADY RANKED"
                onPick={choose}
              />
            ) : (
              <>
                <div className={styles.draftHead}>
                  {draft.cover ? (
                    <img
                      className={styles.draftCover}
                      src={coverUrl(draft.cover, 'thumb') ?? undefined}
                      alt=""
                    />
                  ) : (
                    <span className={styles.draftCover} />
                  )}
                  <span className={styles.draftName}>
                    {draft.name}
                    <span className={styles.draftNote}>
                      {draft.alreadyInLibrary
                        ? 'ALREADY IN YOUR LIBRARY'
                        : 'WILL BE ADDED TO YOUR LIBRARY'}
                    </span>
                  </span>
                  <button type="button" className={styles.fieldAction} onClick={() => setDraft(null)}>
                    CHANGE
                  </button>
                </div>

                <span className={styles.fieldLabel}>STATUS</span>
                <div className={styles.optionRow}>
                  {STATUSES.map((s) => {
                    const active = draft.status === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        title={s.hint}
                        className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                        style={active ? { backgroundColor: s.color } : undefined}
                        onClick={() => setDraft({ ...draft, status: s.id })}
                      >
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
                  selected={draft.platforms}
                  onToggle={togglePlatform}
                  availablePlatforms={draft.availablePlatforms}
                  stores={draft.stores}
                />
              </>
            )}

            <div className={styles.modalActions}>
              <button
                type="button"
                className={`${styles.button} ${styles.buttonCancel}`}
                onClick={closeModal}
              >
                CANCEL
              </button>
              {existing && (
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonDanger}`}
                  onClick={clearSlot}
                >
                  CLEAR
                </button>
              )}
              {draft && (
                <button type="button" className={styles.button} onClick={commit}>
                  SAVE
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default GotyTab;
