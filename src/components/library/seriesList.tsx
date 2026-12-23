import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import styles from './library.module.css';
import {
  BOOK_STATUS_BY_ID,
  bookCoverUrl,
  coverAt,
  editionLabel,
  genreOf,
  inferGenre,
  isRetailCover,
  retailCoverUrl,
  type BookEdition,
  type BookStatus,
  type LibraryBook,
} from '../../lib/bookTypes';
import {
  amazonUrl,
  matchEdition,
  type BookSeries,
  type SeriesBook,
} from '../../lib/bookSeries';
import { spineFromCover } from '../../lib/coverColor';

interface SeriesListProps {
  book: LibraryBook;
}

const LOOKUPS_AT_ONCE = 3;

const SETTLE_MS = 420;
const SETTLE_EASE = 'cubic-bezier(0.2, 0, 0, 1)';

// useLayoutEffect has nothing to do on the server and warns about it there.
const useMeasureEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Where everything in a row stood when one of its buttons was pressed.
interface Departure {
  id: string;
  pressed: DOMRect;
  boxes: Map<string, DOMRect>;
  leaving: { box: DOMRect; copy: HTMLElement }[];
}

async function fetchEditions(id: string, retries = 1): Promise<BookEdition[] | null> {
  try {
    const r = await fetch(`/api/library/books/editions?id=${encodeURIComponent(id)}`);
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()).editions ?? [];
  } catch {
    return retries > 0 ? fetchEditions(id, retries - 1) : null;
  }
}

const SeriesList: React.FC<SeriesListProps> = ({ book }) => {
  const [series, setSeries] = useState<BookSeries | null>(null);
  // The matching printing of each, by work id. Null where none was found, and
  // absent while it is still being looked for.
  const [matches, setMatches] = useState<Record<string, BookEdition | null | 'failed'>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rows = useRef(new Map<string, HTMLDivElement>());
  const departure = useRef<Departure | null>(null);
  const matchedTo = useRef<BookEdition | null>(null);
  const editionsOf = useRef(new Map<string, BookEdition[]>());

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/library/books/series?id=${encodeURIComponent(book.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!cancelled) setSeries(body?.series ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [book.id]);

  // Which books still need a copy found for them. Kept as a string so that
  // changing one book's status does not start every lookup again.
  const wanted = (series?.books ?? [])
    .filter((b) => b.status === null || b.status === 'wishlist')
    .map((b) => b.id)
    .join(',');
  const owned = book.edition ?? null;

  useEffect(() => {
    // Kept while the edition is the same, so that adding one book does not send
    // the others back to looking.
    if (matchedTo.current !== owned) {
      matchedTo.current = owned;
      setMatches({});
    }
    if (!owned || !wanted) return;
    let cancelled = false;
    const queue = wanted.split(',');

    const work = async () => {
      for (let id = queue.shift(); id && !cancelled; id = queue.shift()) {
        const target = id;
        const editions = editionsOf.current.get(target) ?? (await fetchEditions(target));
        if (editions) editionsOf.current.set(target, editions);
        if (cancelled) return;
        const match = editions ? matchEdition(owned, editions) : 'failed';
        setMatches((current) => ({ ...current, [target]: match }));
      }
    };

    for (let i = 0; i < LOOKUPS_AT_ONCE; i += 1) work();
    return () => {
      cancelled = true;
    };
  }, [owned, wanted]);

  // The button that was pressed becomes the status: it slides to where the
  // status sits, filled with its colour, and the colour drains into the dot.
  // Whatever is left in the row closes up rather than jumping.
  useMeasureEffect(() => {
    const from = departure.current;
    if (!from) return;
    departure.current = null;
    const row = rows.current.get(from.id);
    if (!row) return;

    row.querySelectorAll<HTMLElement>('[data-move]').forEach((el) => {
      const now = el.getBoundingClientRect();
      const name = el.dataset.move ?? '';
      if (name !== 'status') {
        const was = from.boxes.get(name);
        if (!was) return;
        el.animate(
          [
            { transform: `translate(${was.left - now.left}px, ${was.top - now.top}px)` },
            { transform: 'none' },
          ],
          { duration: SETTLE_MS, easing: SETTLE_EASE }
        );
        return;
      }

      const colour = el.dataset.colour ?? '#555555';
      const dx = from.pressed.left + from.pressed.width / 2 - (now.left + now.width / 2);
      const dy = from.pressed.top + from.pressed.height / 2 - (now.top + now.height / 2);
      el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(0.94)`, backgroundColor: colour, color: '#111111' },
          { transform: `translate(${dx * 0.12}px, ${dy * 0.12}px) scale(1.04)`, backgroundColor: colour, color: '#111111', offset: 0.55 },
          { transform: 'none', backgroundColor: 'rgba(0, 0, 0, 0)', color: '#888888' },
        ],
        { duration: SETTLE_MS + 180, easing: SETTLE_EASE }
      );
      el.firstElementChild?.animate(
        [
          { transform: 'scale(0)' },
          { transform: 'scale(0)', offset: 0.5 },
          { transform: 'scale(1.7)', offset: 0.78 },
          { transform: 'scale(1)' },
        ],
        { duration: SETTLE_MS + 180, easing: 'ease-out' }
      );
    });

    // The buttons that are gone, faded from where they stood.
    for (const { box, copy } of from.leaving) {
      const style = copy.style;
      style.boxSizing = 'border-box';
      style.position = 'fixed';
      style.left = `${box.left}px`;
      style.top = `${box.top}px`;
      style.width = `${box.width}px`;
      style.height = `${box.height}px`;
      style.margin = '0';
      style.pointerEvents = 'none';
      copy.setAttribute('aria-hidden', 'true');
      row.appendChild(copy);
      copy
        .animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.94)' }], {
          duration: 160,
          easing: 'ease-out',
          fill: 'forwards',
        })
        .finished.catch(() => {})
        .then(() => copy.remove());
    }
  });

  // A set bought today should be shown as it is sold today.
  const retailFor = (match: BookEdition | null | undefined): string | null =>
    match && (isRetailCover(book.poster) || !match.coverId) ? retailCoverUrl(match) : null;

  if (!series) return null;

  const setStatus = (id: string, status: BookStatus | null) =>
    setSeries((s) =>
      s ? { ...s, books: s.books.map((b) => (b.id === id ? { ...b, status } : b)) } : s
    );

  const depart = (id: string, pressed: HTMLElement, staying: string[]) => {
    const row = rows.current.get(id);
    if (!row || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const boxes = new Map<string, DOMRect>();
    const leaving: Departure['leaving'] = [];
    row.querySelectorAll<HTMLElement>('[data-move]').forEach((el) => {
      const name = el.dataset.move ?? '';
      const box = el.getBoundingClientRect();
      if (staying.includes(name)) boxes.set(name, box);
      else if (el !== pressed) {
        const copy = el.cloneNode(true) as HTMLElement;
        copy.removeAttribute('data-move');
        leaving.push({ box, copy });
      }
    });
    departure.current = { id, pressed: pressed.getBoundingClientRect(), boxes, leaving };
  };

  const save = async (item: SeriesBook, status: BookStatus, pressed: HTMLElement) => {
    setBusy(item.id);
    setError(null);
    // Shown at once and taken back if it turns out not to have saved.
    depart(item.id, pressed, status === 'wishlist' ? ['have', 'amazon'] : []);
    setStatus(item.id, status);
    try {
      const found = matches[item.id];
      const edition = found && found !== 'failed' ? found : null;
      const coverId = edition?.coverId ?? item.coverId;
      // Read before saving: a current cover that will not load is not one to
      // put on the shelf.
      const retail = retailFor(edition);
      const retailSpine = retail ? await spineFromCover(retail) : null;
      const poster = retailSpine ? retail : null;
      const cover = bookCoverUrl(coverId, 'M');
      const spine = retailSpine ?? (edition && cover ? await spineFromCover(cover) : null);
      let response: Response;
      if (item.status) {
        // The copy that turned up is the one the row was pointing at.
        const copy = edition ? { edition, coverId, poster, spine, coverRatio: null } : {};
        response = await fetch('/api/library/books/entry', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, patch: { status, ...copy } }),
        });
      } else {
        const added: LibraryBook = {
          id: item.id,
          title: item.title,
          authors: item.authors,
          published: item.published,
          coverId,
          pages: item.pages,
          subjects: item.subjects,
          // A series stands together. An author's other books may not.
          genre: series.kind === 'series' ? genreOf(book) : inferGenre(item.subjects),
          edition,
          poster,
          spine,
          status,
          rating: null,
          addedAt: Date.now(),
        };
        response = await fetch('/api/library/books/entry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ book: added }),
        });
      }
      if (!response.ok) throw new Error(String(response.status));
      if (edition || !item.status) {
        const own = { coverId, poster, edition };
        setSeries((s) =>
          s ? { ...s, books: s.books.map((b) => (b.id === item.id ? { ...b, own } : b)) } : s
        );
      }
    } catch {
      setStatus(item.id, item.status);
      setError(`${item.title} did not save.`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={styles.gameSection}>
      <h2 className={styles.gameSectionTitle}>
        {(series.kind === 'series' ? series.name : `More by ${series.name}`).toUpperCase()}
      </h2>
      <ul className={styles.seriesList}>
        {series.books.map((item) => {
          const found = matches[item.id];
          const match = found === 'failed' ? null : found;
          const missing = item.status === null || item.status === 'wishlist';
          // Something already owned is shown as the copy that is owned.
          const own = missing ? null : item.own;
          const filed = bookCoverUrl(own?.coverId ?? match?.coverId ?? item.coverId, 'M');
          const retail = own ? own.poster : retailFor(match);
          const cover = coverAt(retail, 'small') ?? filed;
          const edition = own ? own.edition : match;
          const status = item.status ? BOOK_STATUS_BY_ID[item.status] : null;
          const looking = Boolean(owned) && missing && match === undefined;
          return (
            <li key={item.id} className={styles.seriesItem}>
              {cover ? (
                <img
                  key={cover}
                  className={styles.seriesCover}
                  src={cover}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    const img = e.currentTarget;
                    // One more go before settling for the cover on file.
                    if (isRetailCover(cover) && !img.dataset.retried) {
                      img.dataset.retried = '1';
                      img.src = `${cover}&retry=1`;
                    } else if (filed && img.src !== filed) {
                      img.src = filed;
                    }
                  }}
                />
              ) : (
                <span className={styles.seriesCover} />
              )}
              <div className={styles.seriesText}>
                <span className={styles.seriesTitle}>
                  {item.position ? `${item.position}. ` : ''}
                  {item.status ? (
                    <Link href={`/library/books/${item.id}`}>{item.title}</Link>
                  ) : (
                    item.title
                  )}
                </span>
                <span className={styles.seriesMeta}>
                  {edition
                    ? editionLabel(edition)
                    : missing && owned
                    ? looking
                      ? 'Finding the matching edition…'
                      : found === 'failed'
                      ? 'Could not check editions'
                      : 'No matching edition found'
                    : item.published ?? ''}
                </span>
              </div>
              <div
                className={styles.seriesActions}
                ref={(el) => {
                  if (el) rows.current.set(item.id, el);
                  else rows.current.delete(item.id);
                }}
              >
                {status && (
                  <span
                    key={item.status}
                    className={styles.seriesStatus}
                    data-move="status"
                    data-colour={status.color}
                  >
                    <span className={styles.chipDot} style={{ backgroundColor: status.color }} />
                    {status.label}
                  </span>
                )}
                {missing && (
                  <button
                    type="button"
                    className={styles.chip}
                    data-move="have"
                    disabled={busy !== null || looking}
                    onClick={(e) => save(item, 'shelved', e.currentTarget)}
                  >
                    I HAVE IT
                  </button>
                )}
                {item.status === null && (
                  <button
                    type="button"
                    className={styles.chip}
                    data-move="wish"
                    disabled={busy !== null || looking}
                    onClick={(e) => save(item, 'wishlist', e.currentTarget)}
                  >
                    WISHLIST
                  </button>
                )}
                {missing && !looking && (
                  <a
                    className={styles.gameLink}
                    data-move="amazon"
                    href={amazonUrl(item, match)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${item.title} on Amazon`}
                  >
                    AMAZON ↗
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {error && <p className={styles.artError}>{error}</p>}
    </div>
  );
};

export default SeriesList;
