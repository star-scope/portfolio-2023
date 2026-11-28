// Shared shapes for the books section of /library. Safe to import from client
// code: no secrets, no server-only dependencies.
//
// Books are deliberately thinner than games. There is no ranking, no platform
// model and no store detection to worry about, so an entry is close to what
// Open Library already hands back.

export type BookStatus = 'reading' | 'finished' | 'shelved' | 'dnf' | 'wishlist';

export interface BookStatusMeta {
  id: BookStatus;
  label: string;
  hint: string;
  color: string;
}

export const BOOK_STATUSES: BookStatusMeta[] = [
  { id: 'reading', label: 'READING', hint: 'Open on the nightstand', color: '#00a9fb' },
  { id: 'finished', label: 'FINISHED', hint: 'Read it cover to cover', color: '#4ade80' },
  { id: 'shelved', label: 'SHELVED', hint: 'Own it, have not started', color: '#8b98a9' },
  { id: 'dnf', label: 'GAVE UP', hint: 'Started and put it down', color: '#f87171' },
  { id: 'wishlist', label: 'WISHLIST', hint: 'Do not own it yet', color: '#22d3ee' },
];

export const BOOK_STATUS_BY_ID: Record<BookStatus, BookStatusMeta> = BOOK_STATUSES.reduce(
  (acc, s) => ({ ...acc, [s.id]: s }),
  {} as Record<BookStatus, BookStatusMeta>
);

export interface LibraryBook {
  // Open Library work id without the path, e.g. OL893414W. Works rather than
  // editions: an edition is one printing of a book, and tracking "the hardback
  // Penguin 1987 printing" rather than "Dune" would be the wrong unit.
  id: string;
  title: string;
  authors: string[];
  // Year only. Open Library's full dates are inconsistent across editions and
  // nothing here needs the month.
  published: number | null;
  // Open Library cover id, which is what builds a cover URL. Null where the
  // book has no cover on file, which is common for older works.
  coverId: number | null;
  // Median page count across editions. Decides how thick the book looks on the
  // shelf, so it has a visible job beyond being a number on the page.
  pages: number | null;
  subjects?: string[];
  status: BookStatus;
  // Personal score out of 10, sharing the games' scale and colours.
  rating: number | null;
  addedAt: number;
}

export type BookCoverSize = 'S' | 'M' | 'L';

export function bookCoverUrl(
  coverId: number | null | undefined,
  size: BookCoverSize = 'M'
): string | null {
  if (coverId == null) return null;
  return `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg`;
}

// Open Library hands back work keys as paths. Only the id is stored, since it
// is also what goes in a URL.
export function workIdFromKey(key: unknown): string | null {
  if (typeof key !== 'string') return null;
  const match = key.match(/OL\d+W/);
  return match ? match[0] : null;
}

export function isValidWorkId(id: string): boolean {
  return /^OL\d{1,12}W$/.test(id);
}

// Cloth bindings rather than arbitrary hues. A hue wheel gives neon greens and
// baby pinks next to each other, which looks like a colour picker; these are
// the colours books are actually bound in, and any two of them sit together.
const BINDINGS: { base: string; edge: string; ink: string }[] = [
  { base: '#7c2d33', edge: '#4d1b1f', ink: '#f0d8c4' },
  { base: '#1f4d3f', edge: '#123027', ink: '#d9ecd8' },
  { base: '#223a63', edge: '#14233d', ink: '#d6e2f4' },
  { base: '#8a6a1f', edge: '#554112', ink: '#f6ecd0' },
  { base: '#3c4450', edge: '#242a32', ink: '#dfe5ec' },
  { base: '#4a2a58', edge: '#2c1836', ink: '#ead9f1' },
  { base: '#16534f', edge: '#0d3330', ink: '#d4eee9' },
  { base: '#7a3b1c', edge: '#4a2310', ink: '#f6dfcb' },
  { base: '#2b2b2b', edge: '#171717', ink: '#e0e0e0' },
  { base: '#4e5423', edge: '#2f3315', ink: '#edefd3' },
];

// Stable for a given book, so a shelf looks the same every time it is opened
// rather than reshuffling its colours on each render.
function hashOf(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function bindingFor(id: string) {
  return BINDINGS[hashOf(id) % BINDINGS.length];
}

// Page count is the only honest signal of thickness on offer, and it is the
// one thing that makes a shelf look like a shelf rather than a row of tiles.
export function spineWidthFor(pages: number | null | undefined): number {
  const count = typeof pages === 'number' && pages > 0 ? pages : 300;
  return Math.round(Math.min(58, Math.max(21, 18 + count / 14)));
}

// Height has no real signal behind it: a 900 page paperback is not taller than
// a 200 page one. It is varied anyway, deterministically, because a shelf of
// books all exactly level reads as a chart rather than a shelf.
export function bookHeightFor(id: string): number {
  return 184 + (hashOf(`h${id}`) % 5) * 9;
}

// How far back the covers go. Fixed, unlike the other two: real books vary
// here as well, but a ragged front edge on the shelf looks like a mistake.
export const BOOK_COVER_DEPTH = 132;

export function authorLine(authors: string[] | undefined): string {
  if (!authors || authors.length === 0) return 'AUTHOR UNKNOWN';
  if (authors.length <= 2) return authors.join(' & ');
  return `${authors[0]} +${authors.length - 1}`;
}

// Matches a typed query against a book the way the games list does: title
// first, then authors, so "herbert" finds Dune.
export function bookMatches(book: LibraryBook, query: string): boolean {
  const typed = query.trim().toLowerCase();
  if (!typed) return true;
  if (book.title.toLowerCase().includes(typed)) return true;
  return (book.authors ?? []).some((a) => a.toLowerCase().includes(typed));
}
