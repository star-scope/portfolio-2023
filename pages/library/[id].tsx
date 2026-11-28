import React, { useCallback, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import type { GetServerSideProps } from 'next';
import styles from '../../src/components/library/library.module.css';
import { LIBRARY_COOKIE_NAME, isValidLibraryAccessToken } from '../../src/lib/libraryAuth';
import { readLibrary } from '../../src/lib/libraryStore';
import { fetchGameDetail, type GameDetail } from '../../src/lib/gameDetail';
import {
  STATUS_BY_ID,
  coverUrl,
  genreLabel,
  ratingColor,
  type LibraryGame,
} from '../../src/lib/libraryTypes';
import TooltipLayer from '../../src/components/library/tooltipLayer';
import GameEditor from '../../src/components/library/gameEditor';

interface GamePageProps {
  game: LibraryGame | null;
  detail: GameDetail | null;
}

export const getServerSideProps: GetServerSideProps<GamePageProps> = async (context) => {
  // The same gate as the library itself. Without it a known game id would be
  // a way to read the collection one entry at a time, around the password.
  if (!isValidLibraryAccessToken(context.req.cookies[LIBRARY_COOKIE_NAME])) {
    return { redirect: { destination: '/library', permanent: false } };
  }

  const id = String(context.params?.id ?? '');
  let game: LibraryGame | null = null;
  try {
    const data = await readLibrary();
    game = data.games.find((g) => g.id === id) ?? null;
  } catch {
    game = null;
  }

  if (!game) return { notFound: true };

  // Fetched per request rather than stored: a description and a critic score
  // are far more than the grid needs, and they are better read fresh than
  // kept in a record that is rewritten on every edit.
  const detail = await fetchGameDetail(id);

  return { props: { game, detail } };
};

function formatDate(released: string | null): string {
  if (!released) return 'RELEASE DATE UNKNOWN';
  const [y, m, d] = released.split('-');
  const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  const month = months[Number(m) - 1];
  if (!month || !d) return y ?? 'RELEASE DATE UNKNOWN';
  return `${Number(d)} ${month} ${y}`;
}

// Metacritic's own bands, so the colour means what it means everywhere else.
function criticColor(score: number): string {
  if (score >= 75) return '#6ee7a0';
  if (score >= 50) return '#f5c451';
  return '#e06a6a';
}

const GamePage: React.FC<GamePageProps> = ({ game: initialGame, detail }) => {
  const router = useRouter();
  // Held locally so an edit shows at once. Saved a field at a time against
  // what the server has now, rather than posting a whole stale collection.
  const [game, setGame] = useState<LibraryGame | null>(initialGame);
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const patch = useCallback(
    (fields: Partial<LibraryGame>) => {
      setGame((current) => (current ? { ...current, ...fields } : current));
      setSaveError(null);
      fetch('/api/library/entry', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: initialGame?.id, patch: fields }),
      })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
        })
        .catch(() => setSaveError('That change did not save. Check your connection.'));
    },
    [initialGame?.id]
  );

  const remove = useCallback(() => {
    fetch('/api/library/entry', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: initialGame?.id }),
    }).finally(() => router.push('/library'));
  }, [initialGame?.id, router]);

  if (!game) return null;

  const status = STATUS_BY_ID[game.status];
  const hero = detail?.heroImage ?? coverUrl(game.cover, 'hero') ?? null;
  const poster = game.poster ?? coverUrl(game.cover, 'large') ?? null;
  const studios = game.studios ?? detail?.studios ?? [];
  const genres = game.genres ?? detail?.genres ?? [];

  return (
    <>
      <Head>
        <title>{game.name}</title>
        {/* Unlisted, and it should stay that way. */}
        <meta name="robots" content="noindex, nofollow" />
      </Head>

      <div className={styles.page}>
        <div className={styles.gameTop}>
          <Link href="/library" className={styles.backLink}>
            ← LIBRARY
          </Link>
          <button
            type="button"
            className={styles.editAction}
            data-tip="Edit this game"
            aria-label="Edit this game"
            onClick={() => setEditing(true)}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M11.1 1.9a1.6 1.6 0 0 1 2.3 2.3L5.2 12.4l-3 .7.7-3z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
            EDIT
          </button>
        </div>

        <div className={styles.gameHero}>
          {hero ? (
            <img className={styles.gameHeroArt} src={hero} alt="" aria-hidden="true" />
          ) : (
            <div className={styles.gameHeroArt} />
          )}
          <div className={styles.gameHeroFade} aria-hidden="true" />

          <div className={styles.gameHeroBody}>
            {poster && (
              <img className={styles.gamePoster} src={poster} alt={`${game.name} cover art`} />
            )}
            <div className={styles.gameHeadline}>
              <h1 className={styles.gameTitle}>{game.name}</h1>
              <p className={styles.gameSubtitle}>
                {formatDate(game.released)}
                {studios.length > 0 && <span> · {studios.slice(0, 2).join(', ')}</span>}
              </p>
              <div className={styles.gameTagRow}>
                <span
                  className={styles.gameCardStatus}
                  style={{ backgroundColor: status?.color || '#555' }}
                >
                  {status?.label || game.status}
                </span>
                {game.platforms.map((p) => (
                  <span key={p} className={styles.gameCardTag}>
                    {p}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className={styles.gameStats}>
          <div className={styles.gameStat} data-tip="Metacritic score out of 100">
            <span className={styles.gameStatLabel}>CRITICS</span>
            <span
              className={styles.gameStatValue}
              style={{ color: detail?.metacritic ? criticColor(detail.metacritic) : '#555555' }}
            >
              {detail?.metacritic ?? '—'}
            </span>
          </div>

          <div className={styles.gameStat} data-tip="Your own score out of 10">
            <span className={styles.gameStatLabel}>MINE</span>
            <span
              className={styles.gameStatValue}
              style={{ color: game.rating != null ? ratingColor(game.rating) : '#555555' }}
            >
              {game.rating ?? '—'}
            </span>
          </div>

          <div
            className={styles.gameStat}
            data-tip={`Average across ${detail?.userRatingCount ?? 0} RAWG players`}
          >
            <span className={styles.gameStatLabel}>PLAYERS</span>
            <span className={styles.gameStatValue}>
              {detail?.userRating ? detail.userRating.toFixed(1) : '—'}
            </span>
          </div>

          {/* Where HowLongToBeat's three figures would sit. Their API refuses
              requests without a rotating token, so this is RAWG's single
              average instead, and labelled as what it is. */}
          <div className={styles.gameStat} data-tip="Average time to finish, per RAWG">
            <span className={styles.gameStatLabel}>PLAYTIME</span>
            <span className={styles.gameStatValue}>
              {detail?.playtimeHours ? `${detail.playtimeHours}h` : '—'}
            </span>
          </div>

          {detail?.esrb && (
            <div className={styles.gameStat} data-tip="ESRB age rating">
              <span className={styles.gameStatLabel}>RATED</span>
              <span className={styles.gameStatValueSmall}>{detail.esrb}</span>
            </div>
          )}
        </div>

        {genres.length > 0 && (
          <div className={styles.gameSection}>
            <h2 className={styles.gameSectionTitle}>GENRES</h2>
            <div className={styles.optionRow}>
              {genres.map((g) => (
                <span key={g} className={styles.chip}>
                  {genreLabel(g)}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className={styles.gameSection}>
          <h2 className={styles.gameSectionTitle}>ABOUT</h2>
          {detail?.description ? (
            <div className={styles.gameDescription}>
              {detail.description.split(/\n{2,}/).map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          ) : (
            <p className={styles.gameEmpty}>
              {detail
                ? 'No description for this one.'
                : 'Could not reach the games database for the extra detail.'}
            </p>
          )}
        </div>

        {studios.length > 0 && (
          <div className={styles.gameSection}>
            <h2 className={styles.gameSectionTitle}>MADE BY</h2>
            <p className={styles.gameMeta}>{studios.join(' · ')}</p>
          </div>
        )}

        {detail?.website && (
          <div className={styles.gameSection}>
            <a
              className={styles.gameLink}
              href={detail.website}
              target="_blank"
              rel="noopener noreferrer"
            >
              OFFICIAL SITE ↗
            </a>
          </div>
        )}

        {saveError && <p className={styles.artError}>{saveError}</p>}

        <p className={styles.credit}>
          GAME DATA AND ARTWORK FROM{' '}
          <a href="https://rawg.io/" target="_blank" rel="noopener noreferrer">
            RAWG
          </a>
        </p>

        {editing && (
          <GameEditor
            game={game}
            onPatch={patch}
            onRemove={remove}
            onClose={() => setEditing(false)}
          />
        )}

        <TooltipLayer />
      </div>
    </>
  );
};

export default GamePage;
