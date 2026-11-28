import React, { useState } from 'react';
import styles from './library.module.css';
import GameSearch, { type PickedGame } from './gameSearch';
import {
  GOTY_SLOTS,
  RANK_STYLES,
  gotyYears,
  coverUrl,
  ownablePlatformsFor,
  type GotyByYear,
  type GotyPick,
  type LibraryGame,
} from '../../lib/libraryTypes';

interface GotyTabProps {
  goty: GotyByYear;
  games: LibraryGame[];
  onChange: (goty: GotyByYear) => void;
}

interface SlotTarget {
  year: number;
  rank: number;
}

// What the modal is holding before it gets committed to a slot.
interface Draft {
  gameId: string;
  name: string;
  cover: string | null;
  availablePlatforms: string[];
  platform: string | null;
}

const RANKS = Array.from({ length: GOTY_SLOTS }, (_, i) => i + 1);

const GotyTab: React.FC<GotyTabProps> = ({ goty, games, onChange }) => {
  const [target, setTarget] = useState<SlotTarget | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showAllPlatforms, setShowAllPlatforms] = useState(false);
  const years = gotyYears();

  const picksFor = (year: number): GotyPick[] => goty[String(year)] || [];

  const pickAt = (year: number, rank: number): GotyPick | undefined =>
    picksFor(year).find((p) => p.rank === rank);

  const openSlot = (year: number, rank: number) => {
    const existing = pickAt(year, rank);
    setDraft(
      existing
        ? {
            gameId: existing.gameId,
            name: existing.name,
            cover: existing.cover,
            availablePlatforms: existing.availablePlatforms ?? [],
            platform: existing.platform ?? null,
          }
        : null
    );
    setShowAllPlatforms(false);
    setTarget({ year, rank });
  };

  const closeModal = () => {
    setTarget(null);
    setDraft(null);
    setShowAllPlatforms(false);
  };

  // Where a game could have been played, narrowed to what it shipped on. If it
  // is already in the library, the platforms it is owned on are a better answer
  // still, since that is where it was actually played.
  const platformOptions = (d: Draft): { options: string[]; fromLibrary: boolean } => {
    const owned = games.find((g) => g.id === d.gameId)?.platforms ?? [];
    if (owned.length > 0 && !showAllPlatforms) return { options: owned, fromLibrary: true };
    return { options: ownablePlatformsFor(d.availablePlatforms), fromLibrary: false };
  };

  const choose = (game: PickedGame) => {
    const owned = games.find((g) => g.id === game.id)?.platforms ?? [];
    const candidates = owned.length > 0 ? owned : ownablePlatformsFor(game.platforms);
    setDraft({
      gameId: game.id,
      name: game.name,
      cover: game.cover,
      availablePlatforms: game.platforms,
      // Nothing worth asking about when there is only one possible answer.
      platform: candidates.length === 1 ? candidates[0] : null,
    });
  };

  const commit = () => {
    if (!target || !draft) return;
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
        platform: draft.platform,
        availablePlatforms: draft.availablePlatforms,
      },
    ].sort((a, b) => a.rank - b.rank);

    onChange({ ...goty, [key]: next });
    closeModal();
  };

  const clearSlot = () => {
    if (!target) return;
    const key = String(target.year);
    const next = picksFor(target.year).filter((p) => p.rank !== target.rank);
    const updated = { ...goty };
    if (next.length > 0) {
      updated[key] = next;
    } else {
      // Drop empty years entirely so the stored object does not fill up with
      // keys that hold nothing.
      delete updated[key];
    }
    onChange(updated);
    closeModal();
  };

  const existing = target ? pickAt(target.year, target.rank) : undefined;
  const draftPlatforms = draft ? platformOptions(draft) : null;
  const mustChoose = Boolean(draftPlatforms && draftPlatforms.options.length > 1 && !draft?.platform);

  return (
    <>
      <p className={styles.gotyIntro}>
        Five slots a year, back to 2000. Pick from your library or search anything that exists, since a
        game does not have to be in your library to win a year.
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
                    className={styles.slot}
                    style={{ boxShadow: `0 0 0 1px ${rankStyle.color}44, 0 8px 24px ${rankStyle.glow}` }}
                    onClick={() => openSlot(year, rank)}
                  >
                    <span className={styles.rankBadge} style={{ backgroundColor: rankStyle.color }}>
                      {rankStyle.label}
                    </span>
                    {pick.cover ? (
                      <img className={styles.slotCover} src={coverUrl(pick.cover, 'card') ?? undefined} alt={pick.name} loading="lazy" />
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
                    <img className={styles.draftCover} src={coverUrl(draft.cover, 'thumb') ?? undefined} alt="" />
                  ) : (
                    <span className={styles.draftCover} />
                  )}
                  <span className={styles.draftName}>{draft.name}</span>
                  <button type="button" className={styles.fieldAction} onClick={() => setDraft(null)}>
                    CHANGE
                  </button>
                </div>

                {draftPlatforms && draftPlatforms.options.length > 1 && (
                  <>
                    <span className={styles.fieldLabel}>
                      {draftPlatforms.fromLibrary ? 'PLAYED IT ON' : 'PLATFORM'}
                      <button
                        type="button"
                        className={styles.fieldAction}
                        onClick={() => setShowAllPlatforms(!showAllPlatforms)}
                      >
                        {showAllPlatforms ? 'SHOW WHAT YOU OWN' : 'SHOW ALL ITS PLATFORMS'}
                      </button>
                    </span>
                    <div className={styles.optionRow}>
                      {draftPlatforms.options.map((p) => {
                        const active = draft.platform === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                            style={active ? { backgroundColor: '#00a9fb' } : undefined}
                            onClick={() => setDraft({ ...draft, platform: active ? null : p })}
                          >
                            {p}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            )}

            <div className={styles.modalActions}>
              <button type="button" className={styles.button} onClick={closeModal}>
                CANCEL
              </button>
              {draft && (
                <button
                  type="button"
                  className={styles.button}
                  disabled={mustChoose}
                  title={mustChoose ? 'Pick which platform it counts for' : undefined}
                  onClick={commit}
                >
                  SAVE
                </button>
              )}
              {existing && (
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonDanger}`}
                  onClick={clearSlot}
                >
                  CLEAR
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
