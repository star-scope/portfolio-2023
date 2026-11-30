import React, { useCallback, useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import type { GetServerSideProps } from 'next';
import styles from '../../../src/components/library/library.module.css';
import { LIBRARY_COOKIE_NAME, isValidLibraryAccessToken } from '../../../src/lib/libraryAuth';
import { readLibrary } from '../../../src/lib/libraryStore';
import type { BookDetail } from '../../../src/lib/bookDetail';
import { ratingColor } from '../../../src/lib/libraryTypes';
import {
  BOOK_COVER_DEPTH,
  BOOK_STATUSES,
  BOOK_STATUS_BY_ID,
  authorLine,
  bindingFor,
  bookCoverUrl,
  bookHeightFor,
  type LibraryBook,
} from '../../../src/lib/bookTypes';
import { arriveFlight, flightPendingFor, launchReturn } from '../../../src/lib/bookFlight';
import ShelfBook from '../../../src/components/library/shelfBook';
import TooltipLayer from '../../../src/components/library/tooltipLayer';
import BookEditor from '../../../src/components/library/bookEditor';

interface BookPageProps {
  book: LibraryBook | null;
}

export const getServerSideProps: GetServerSideProps<BookPageProps> = async (context) => {
  // The same gate as the library itself. Without it a known work id would be
  // a way to read the shelves one book at a time, around the password.
  if (!isValidLibraryAccessToken(context.req.cookies[LIBRARY_COOKIE_NAME])) {
    return { redirect: { destination: '/library', permanent: false } };
  }

  const id = String(context.params?.id ?? '');
  let book: LibraryBook | null = null;
  try {
    const data = await readLibrary();
    book = data.books.find((b) => b.id === id) ?? null;
  } catch {
    book = null;
  }

  if (!book) return { notFound: true };

  // Open Library is deliberately not called here. It answers in anything
  // from 300ms to several seconds, and asking it before returning meant a
  // click on the shelf paid for that wait before a single pixel of this
  // page was drawn. Everything it supplies fills in from the browser.
  return { props: { book } };
};

const RATINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const BookPage: React.FC<BookPageProps> = ({ book: initialBook }) => {
  const router = useRouter();
  // Held locally so an edit shows at once, then saved a field at a time
  // against what the server has now rather than posting a stale shelf back.
  const [book, setBook] = useState<LibraryBook | null>(initialBook);
  const [detail, setDetail] = useState<BookDetail | null>(null);
  // Three states, not two. "No description on file" and "still asking" look
  // identical from here, and the page would otherwise claim the first while
  // the second was true.
  const [detailState, setDetailState] = useState<'loading' | 'done' | 'failed'>('loading');
  const [editing, setEditing] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Set on the first render, before anything is painted, because the answer
  // has to be known before the hero's cover is drawn: if a book is on its way
  // here from the shelf, the cover slot stays empty until that book arrives
  // in it. Reading it in an effect instead would show the cover for a frame
  // and then take it away again.
  const [flying, setFlying] = useState(() => flightPendingFor(initialBook?.id ?? ''));
  const [arrived, setArrived] = useState(false);
  const coverRef = useRef<HTMLElement | null>(null);
  const claimed = useRef<string | null>(null);
  const stencilRef = useRef<HTMLDivElement>(null);
  // Set when this page is about to stop existing for a reason that is not
  // "back to the shelf" — the book has been removed — so that nothing is
  // carried back to a slot that will not be there.
  const gone = useRef(false);

  const workId = initialBook?.id;

  useEffect(() => {
    const id = workId ?? '';
    // Claiming the arrival is a one way door, so it is only opened once per
    // book. React runs mount effects twice in development, and the second
    // run would find the flight already claimed by the first, read that as
    // "nothing is coming", and put the cover back while the book was still
    // in the air.
    if (claimed.current === id) return;
    claimed.current = id;

    // Called whether or not anything is on its way here, because a book in
    // the air that is not coming to this page needs to hear that too.
    const landing = flightPendingFor(id);
    setFlying(landing);
    arriveFlight(id, () => coverRef.current, () => {
      setFlying(false);
      // What the book was carrying. It comes up as the book comes to rest,
      // which is the whole idea: the information is what picking it up got
      // you.
      if (landing) setArrived(true);
    });
  }, [workId]);

  useEffect(() => {
    if (!workId) return;
    let cancelled = false;
    setDetailState('loading');

    fetch(`/api/library/books/detail?id=${encodeURIComponent(workId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = await response.json();
        if (cancelled) return;
        setDetail(body.detail ?? null);
        setDetailState('done');
      })
      .catch(() => {
        if (!cancelled) setDetailState('failed');
      });

    return () => {
      cancelled = true;
    };
  }, [workId]);

  const patch = useCallback(
    (fields: Partial<LibraryBook>) => {
      setBook((current) => (current ? { ...current, ...fields } : current));
      setSaveError(null);
      fetch('/api/library/books/entry', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: initialBook?.id, patch: fields }),
      })
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
        })
        .catch(() => setSaveError('That change did not save. Check your connection.'));
    },
    [initialBook?.id]
  );

  // Leaving for the library, by the link at the top or by the back button.
  // Both come through here, which is the point: the book goes back on the
  // shelf either way.
  useEffect(() => {
    const leave = (url: string) => {
      if (gone.current) return;
      if (url.split('?')[0] !== '/library') return;

      const still =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (still) return;

      const stencil = stencilRef.current;
      const cover = coverRef.current;
      const slot = stencil?.querySelector<HTMLElement>('[data-flight="slot"]');
      const shelfBook = stencil?.querySelector<HTMLElement>('[data-flight="book"]');
      if (!slot || !shelfBook || !cover) return;

      launchReturn(shelfBook, slot, cover, workId ?? '');
    };

    router.events.on('routeChangeStart', leave);
    return () => router.events.off('routeChangeStart', leave);
  }, [router.events, workId]);

  const remove = useCallback(() => {
    gone.current = true;
    fetch('/api/library/books/entry', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: initialBook?.id }),
    }).finally(() => router.push('/library'));
  }, [initialBook?.id, router]);

  if (!book) return null;

  const status = BOOK_STATUS_BY_ID[book.status];
  const binding = bindingFor(book);
  // The work record often has better art than the search index did.
  const coverId = book.coverId ?? detail?.covers?.[0] ?? null;
  const cover = bookCoverUrl(coverId, 'L');
  const subjects = detail?.subjects?.length ? detail.subjects : book.subjects ?? [];
  const coverShape = {
    ['--cover-ar' as string]: `${BOOK_COVER_DEPTH} / ${bookHeightFor(book.id)}`,
    visibility: flying ? ('hidden' as const) : undefined,
  };

  return (
    <>
      <Head>
        <title>{book.title}</title>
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
            data-tip="Edit the shelf, spine and cover"
            aria-label="Edit this book"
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

        {/* No key art to run edge to edge the way a game has, so the book's own
            binding colour carries the top of the page instead. */}
        <div
          className={styles.bookHero}
          style={{ ['--binding' as string]: binding.base, ['--binding-edge' as string]: binding.edge }}
        >
          {cover && (
            <img className={styles.bookHeroWash} src={cover} alt="" aria-hidden="true" />
          )}
          <div className={styles.bookHeroFade} aria-hidden="true" />

          <div className={styles.bookHeroBody}>
            {/* Shaped to match the book's own face on the shelf, so the one
                flying over can simply be scaled onto it: a cover cropped one
                way there and another way here would jump at the swap however
                exactly the two boxes lined up. */}
            {cover ? (
              <img
                ref={coverRef as React.Ref<HTMLImageElement>}
                className={styles.bookHeroCover}
                style={coverShape}
                src={cover}
                alt={`${book.title} cover`}
              />
            ) : (
              <span
                ref={coverRef as React.Ref<HTMLSpanElement>}
                className={styles.bookHeroCover}
                style={coverShape}
              />
            )}
            <div
              className={`${styles.gameHeadline} ${flying ? styles.bookWaiting : ''} ${
                arrived ? styles.bookRise : ''
              }`}
            >
              <h1 className={styles.gameTitle}>{book.title}</h1>
              <p className={styles.gameSubtitle}>
                {authorLine(book.authors)}
                {book.published ? <span> · {book.published}</span> : null}
              </p>
              <div className={styles.gameTagRow}>
                <span
                  className={styles.gameCardStatus}
                  style={{ backgroundColor: status?.color || '#555' }}
                >
                  {status?.label || book.status}
                </span>
                {book.pages ? <span className={styles.gameCardTag}>{book.pages} PAGES</span> : null}
              </div>
            </div>
          </div>
        </div>

        {/* Everything the book had to tell you, held back as one while it is
            still on its way here and brought up a beat behind its own title. */}
        <div
          className={`${flying ? styles.bookWaiting : ''} ${arrived ? styles.bookRiseLate : ''}`}
        >
          <div className={styles.gameStats}>
            <div className={styles.gameStat} data-tip="Your own score out of 10">
              <span className={styles.gameStatLabel}>MINE</span>
              <span
                className={styles.gameStatValue}
                style={{ color: book.rating != null ? ratingColor(book.rating) : '#555555' }}
              >
                {book.rating ?? '—'}
              </span>
            </div>

            <div
              className={styles.gameStat}
              data-tip={`Average across ${detail?.readerRatingCount ?? 0} Open Library readers, out of 10`}
            >
              <span className={styles.gameStatLabel}>READERS</span>
              <span className={styles.gameStatValue}>{detail?.readerRating ?? '—'}</span>
            </div>

            <div className={styles.gameStat} data-tip="Median page count across editions">
              <span className={styles.gameStatLabel}>PAGES</span>
              <span className={styles.gameStatValue}>{book.pages ?? '—'}</span>
            </div>

            <div className={styles.gameStat} data-tip="Year the work was first published">
              <span className={styles.gameStatLabel}>FIRST OUT</span>
              <span className={styles.gameStatValue}>{book.published ?? '—'}</span>
            </div>
          </div>

          <div className={styles.gameSection}>
            <h2 className={styles.gameSectionTitle}>WHERE IT IS</h2>
            <div className={styles.optionRow}>
              {BOOK_STATUSES.map((s) => {
                const active = book.status === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    data-tip={s.hint}
                    className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                    style={active ? { backgroundColor: s.color } : undefined}
                    onClick={() => patch({ status: s.id })}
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
          </div>

          <div className={styles.gameSection}>
            <h2 className={styles.gameSectionTitle}>WHAT YOU MADE OF IT</h2>
            <div className={styles.optionRow}>
              {RATINGS.map((n) => {
                const active = book.rating === n;
                return (
                  <button
                    key={n}
                    type="button"
                    className={`${styles.chip} ${active ? styles.chipActive : ''}`}
                    style={active ? { backgroundColor: ratingColor(n) } : undefined}
                    // Clicking the score already set clears it, so a rating
                    // given by accident is not permanent.
                    onClick={() => patch({ rating: active ? null : n })}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>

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
                {detailState === 'loading'
                  ? 'Reading the back cover…'
                  : detailState === 'failed'
                  ? 'Could not reach Open Library for the extra detail.'
                  : 'Open Library has no description for this one.'}
              </p>
            )}
          </div>

          {subjects.length > 0 && (
            <div className={styles.gameSection}>
              <h2 className={styles.gameSectionTitle}>SUBJECTS</h2>
              <div className={styles.optionRow}>
                {subjects.map((s) => (
                  <span key={s} className={styles.chip}>
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className={styles.gameSection}>
            <a
              className={styles.gameLink}
              href={`https://openlibrary.org/works/${book.id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              OPEN LIBRARY RECORD ↗
            </a>
          </div>

          {saveError && <p className={styles.artError}>{saveError}</p>}

          <p className={styles.credit}>
            BOOK DATA AND COVERS FROM{' '}
            <a href="https://openlibrary.org/" target="_blank" rel="noopener noreferrer">
              OPEN LIBRARY
            </a>
          </p>
        </div>

        {/* The book as it stands on the shelf, kept off the side of the page
            where it costs nothing, so that going back has an actual book to
            put back rather than a picture of one. */}
        <div ref={stencilRef} className={styles.bookStencil} aria-hidden="true">
          <ShelfBook book={book} onOpen={() => undefined} />
        </div>

        {editing && (
          <BookEditor
            book={book}
            otherCovers={detail?.covers ?? []}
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

export default BookPage;
