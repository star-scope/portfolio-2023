import React, { useState } from 'react';
import styles from './library.module.css';
import GameSearch, { type PickedGame } from './gameSearch';
import {
  GOTY_SLOTS,
  RANK_STYLES,
  gotyYears,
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

const RANKS = Array.from({ length: GOTY_SLOTS }, (_, i) => i + 1);

const GotyTab: React.FC<GotyTabProps> = ({ goty, games, onChange }) => {
  const [target, setTarget] = useState<SlotTarget | null>(null);
  const years = gotyYears();

  const picksFor = (year: number): GotyPick[] => goty[String(year)] || [];

  const pickAt = (year: number, rank: number): GotyPick | undefined =>
    picksFor(year).find((p) => p.rank === rank);

  const setSlot = (year: number, rank: number, game: PickedGame) => {
    const key = String(year);
    // A game can only hold one rank per year, so taking a new slot releases the
    // one it previously held rather than appearing twice in the same list.
    const rest = picksFor(year).filter((p) => p.rank !== rank && p.gameId !== game.id);
    const next: GotyPick[] = [
      ...rest,
      { rank, gameId: game.id, name: game.name, cover: game.cover },
    ].sort((a, b) => a.rank - b.rank);

    onChange({ ...goty, [key]: next });
    setTarget(null);
  };

  const clearSlot = (year: number, rank: number) => {
    const key = String(year);
    const next = picksFor(year).filter((p) => p.rank !== rank);
    const updated = { ...goty };
    if (next.length > 0) {
      updated[key] = next;
    } else {
      // Drop empty years entirely so the stored object does not fill up with
      // keys that hold nothing.
      delete updated[key];
    }
    onChange(updated);
    setTarget(null);
  };

  const existing = target ? pickAt(target.year, target.rank) : undefined;

  return (
    <>
      <p className={styles.gotyIntro}>
        Five slots a year, back to 2000. Pick from your library or search anything that exists — a game
        does not have to be in your library to win a year.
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
                      onClick={() => setTarget({ year, rank })}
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
                    onClick={() => setTarget({ year, rank })}
                  >
                    <span className={styles.rankBadge} style={{ backgroundColor: rankStyle.color }}>
                      {rankStyle.label}
                    </span>
                    {pick.cover ? (
                      <img className={styles.slotCover} src={pick.cover} alt={pick.name} loading="lazy" />
                    ) : (
                      <span className={styles.cardCoverEmpty}>NO ART</span>
                    )}
                    <span className={styles.slotName}>{pick.name}</span>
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
            if (e.target === e.currentTarget) setTarget(null);
          }}
        >
          <div className={styles.modal}>
            <h2 className={styles.modalTitle}>
              {RANK_STYLES[target.rank].label} OF {target.year}
            </h2>
            <p className={styles.modalSub}>
              {existing ? `CURRENTLY ${existing.name.toUpperCase()}` : 'EMPTY SLOT'}
            </p>

            <GameSearch
              placeholder="SEARCH FOR A GAME"
              autoFocus
              libraryGames={games}
              usedIds={picksFor(target.year)
                .filter((p) => p.rank !== target.rank)
                .map((p) => p.gameId)}
              usedLabel="ALREADY RANKED"
              onPick={(game) => setSlot(target.year, target.rank, game)}
            />

            <div className={styles.modalActions}>
              <button type="button" className={styles.button} onClick={() => setTarget(null)}>
                CANCEL
              </button>
              {existing && (
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonDanger}`}
                  onClick={() => clearSlot(target.year, target.rank)}
                >
                  CLEAR SLOT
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
