import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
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

interface DragState {
  year: number;
  from: number;
  over: number;
}

interface SlotRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

// Picked up a little off the board. Scale rather than a shadow alone, so the
// card that is being carried is obvious even against a crowded row.
const DRAG_SCALE = 1.04;

function measureRow(row: HTMLElement): SlotRect[] {
  return Array.from(row.children, (child) => {
    const r = (child as HTMLElement).getBoundingClientRect();
    return {
      left: r.left + window.scrollX,
      top: r.top + window.scrollY,
      width: r.width,
      height: r.height,
    };
  });
}

const GotyTab: React.FC<GotyTabProps> = ({ goty, games, onChange, onGamesChange }) => {
  const router = useRouter();
  const [target, setTarget] = useState<SlotTarget | null>(null);
  // Pointer dragging rather than HTML5 drag and drop: the native kind cannot
  // move the element with the cursor or animate the others out of its way.
  const [drag, setDrag] = useState<DragState | null>(null);
  // The year whose row has just taken a drop, held for exactly one frame.
  // See .slotInstant: without it the row shuffles a second time after the
  // drop, because clearing the drag transforms is an animatable change.
  const [landed, setLanded] = useState<number | null>(null);

  useEffect(() => {
    if (landed === null) return;
    const id = requestAnimationFrame(() => setLanded(null));
    return () => cancelAnimationFrame(id);
  }, [landed]);
  // Where each slot in the dragged row started. Held in page coordinates, not
  // the viewport's, so scrolling part way through a drag does not throw the
  // arithmetic off and leave the card sitting away from the cursor.
  const rects = useRef<SlotRect[]>([]);
  const origin = useRef({ x: 0, y: 0 });
  const dragRef = useRef<DragState | null>(null);
  const dragEl = useRef<HTMLElement | null>(null);
  // What was last written to the dragged card. A ref rather than state so the
  // pointer can be tracked without a render, and so the value can be read back
  // when a render does happen and React does not undo it.
  const offset = useRef({ dx: 0, dy: 0 });
  const frame = useRef<number | null>(null);
  const pending = useRef({ x: 0, y: 0 });
  // How many slots in the dragged row hold something, so a drop can work out
  // where it landed without waiting on the frame that would have told it.
  const filled = useRef(0);
  // A drag ends in a click, so the dialog has to be told to stay shut.
  const justDropped = useRef(false);

  useEffect(
    () => () => {
      if (frame.current != null) cancelAnimationFrame(frame.current);
    },
    []
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const years = gotyYears();

  // Built once rather than searched per slot: the board holds 135 of them and
  // the library is a few hundred entries.
  const libraryIds = useMemo(() => new Set(games.map((g) => g.id)), [games]);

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
    if (i === drag.from - 1) {
      const { dx, dy } = offset.current;
      return `translate(${dx}px, ${dy}px) scale(${DRAG_SCALE})`;
    }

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

  // Unranking only takes the game out of this year's list. It stays in the
  // library, with its status, platforms, rating and art untouched: being done
  // with a top five is not being done with the game.
  //
  // The ones below close up rather than leaving a hole where the pick was. A
  // top five with a gap at three is not a thing, and the drag arithmetic reads
  // the filled slots as the first n of the row, so a hole would put a card
  // beyond the last position a drop can resolve to.
  const unrankAt = (year: number, rank: number) => {
    const key = String(year);
    const next = picksFor(year)
      .filter((p) => p.rank !== rank)
      .sort((a, b) => a.rank - b.rank)
      .map((p, i) => ({ ...p, rank: i + 1 }));

    const updated = { ...goty };
    if (next.length > 0) {
      updated[key] = next;
    } else {
      delete updated[key];
    }
    onChange(updated);
  };

  const clearSlot = () => {
    if (!target) return;
    unrankAt(target.year, target.rank);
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

  const startDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    year: number,
    rank: number,
    filledCount: number
  ) => {
    // Left button only, and never from a keyboard-driven activation.
    if (e.button !== 0) return;
    if (dragRef.current) return;
    filled.current = filledCount;
    const el = e.currentTarget as HTMLElement;
    const row = (el.parentElement as HTMLElement) || null;
    if (!row) return;

    rects.current = measureRow(row);
    origin.current = { x: e.clientX + window.scrollX, y: e.clientY + window.scrollY };
    offset.current = { dx: 0, dy: 0 };
    dragEl.current = el;
    // Cleared on every press. The guard used to be cleared by the click that
    // follows a drag, but when a drag ended with the pointer off the card that
    // click landed on an ancestor instead, left the guard set, and swallowed
    // the next real click on any slot.
    justDropped.current = false;
    const state: DragState = { year, from: rank, over: rank };
    dragRef.current = state;
    setDrag(state);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Capture is an optimisation; the drag still tracks without it.
    }
  };

  const moveDrag = (e: React.PointerEvent<HTMLButtonElement>, filledCount: number) => {
    const current = dragRef.current;
    if (!current) return;
    pending.current = { x: e.clientX + window.scrollX, y: e.clientY + window.scrollY };

    // Pointer moves outrun the display, so the work is folded into the next
    // frame. The card's own transform is then written straight to the element:
    // the board holds 135 slots, and putting each pixel of travel through React
    // re-rendered every one of them.
    if (frame.current != null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const state = dragRef.current;
      const el = dragEl.current;
      if (!state || !el) return;

      const dx = pending.current.x - origin.current.x;
      const dy = pending.current.y - origin.current.y;
      offset.current = { dx, dy };
      el.style.transform = `translate(${dx}px, ${dy}px) scale(${DRAG_SCALE})`;

      // Ignore the few pixels of travel that come with an ordinary click.
      if (!justDropped.current && Math.abs(dx) + Math.abs(dy) > 4) justDropped.current = true;

      // React is only needed when the card passes a slot, which is the one
      // moment the others have to move.
      const over = nearestRank(pending.current.x, pending.current.y, filledCount);
      if (over !== state.over) {
        const next = { ...state, over };
        dragRef.current = next;
        setDrag(next);
      }
    });
  };

  // A cancelled pointer is not a drop. The browser takes the stream away when
  // it starts a drag of its own, and a touch does when it turns into a scroll;
  // neither is a decision to reorder, so the card just goes back.
  const cancelDrag = () => {
    if (frame.current != null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    dragRef.current = null;
    dragEl.current = null;
    setDrag(null);
  };

  const endDrag = () => {
    let current = dragRef.current;
    if (!current) return;

    // A move still waiting on its frame has not been accounted for yet. Left
    // alone, a flick that ends inside a single frame would read as a drop back
    // where it started and be thrown away, so the last position is settled
    // here rather than in a frame that will now never run.
    if (frame.current != null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
      const over = nearestRank(pending.current.x, pending.current.y, filled.current);
      current = { ...current, over };
      dragRef.current = current;
    }

    dragRef.current = null;
    dragEl.current = null;
    setDrag(null);
    // Batched into the same commit as the reorder below, which is the whole
    // point: the transforms have to vanish in the frame the new order appears,
    // not animate away over the next one.
    setLanded(current.year);

    // Committed on release, with no travel of its own. The others have already
    // opened the gap during the drag, so the new order is what the row is
    // showing by the time the card is let go: it simply stays where it was
    // dropped.
    if (current.over !== current.from) {
      moveWithinYear(current.year, current.from, current.over);
    }
  };

  const existing = target ? pickAt(target.year, target.rank) : undefined;

  return (
    <>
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

                const carried = drag?.year === year && drag?.from === rank;

                return (
                  <button
                    key={rank}
                    type="button"
                    className={`${styles.slot} ${carried ? styles.slotDragging : ''} ${
                      drag && drag.year === year ? styles.slotShifting : ''
                    } ${landed === year ? styles.slotInstant : ''}`}
                    style={{
                      boxShadow: `0 0 0 1px ${rankStyle.color}44, 0 8px 24px ${rankStyle.glow}`,
                      transform: slotOffset(year, rank),
                    }}
                    onPointerDown={(e) => startDrag(e, year, rank, picks.length)}
                    onPointerMove={(e) => moveDrag(e, picks.length)}
                    onPointerUp={endDrag}
                    onPointerCancel={cancelDrag}
                    onClick={() => {
                      if (justDropped.current) {
                        justDropped.current = false;
                        return;
                      }
                      // A pick whose game has since left the library has no
                      // page to open, and routing there used to answer with a
                      // 404. The slot's own dialog is offered instead, which
                      // is where it can be repointed or cleared.
                      if (!libraryIds.has(pick.gameId)) {
                        openSlot(year, rank);
                        return;
                      }
                      // Otherwise the game, the same as a card on the grid.
                      router.push(`/library/${encodeURIComponent(pick.gameId)}`);
                    }}
                  >
                    <span className={styles.rankBadge} style={{ backgroundColor: rankStyle.color }}>
                      {rankStyle.label}
                    </span>
                    {/* Unranking used to live behind a click on the slot, which
                        now opens the game instead, leaving no way to drop a
                        pick short of deleting the game itself. A span rather
                        than a button: the slot is already one, and nesting
                        them makes the browser take the DOM apart. */}
                    <span
                      className={styles.slotUnrank}
                      role="button"
                      tabIndex={0}
                      aria-label={`Unrank ${pick.name} from ${year}`}
                      data-tip="Unrank this. It stays in your library."
                      // Both stopped: without the first the press starts a
                      // drag, and without the second the click reaches the
                      // slot and navigates away from the row just changed.
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        unrankAt(year, rank);
                      }}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        e.stopPropagation();
                        e.preventDefault();
                        unrankAt(year, rank);
                      }}
                    >
                      <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
                        <path
                          d="M1 1l8 8M9 1l-8 8"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                    {pick.cover ? (
                      <img
                        className={styles.slotCover}
                        src={coverUrl(pick.cover, 'hero') ?? undefined}
                        alt={pick.name}
                        loading="lazy"
                        // Without this the browser starts its own image drag,
                        // which cancels the pointer stream the card is riding.
                        draggable={false}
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
                placeholder="Search for a game"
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
                        data-tip={s.hint}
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
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonConfirm}`}
                  onClick={commit}
                >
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
