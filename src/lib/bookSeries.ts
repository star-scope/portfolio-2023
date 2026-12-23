// Finding the copy of another book that belongs to the same set. Safe to
// import from client code.

import type { BookEdition, BookStatus } from './bookTypes';

export interface SeriesBook {
  id: string;
  title: string;
  authors: string[];
  published: number | null;
  coverId: number | null;
  pages: number | null;
  subjects: string[];
  position: string | null;
  // Where it is on the shelf already, or null when it is not on it.
  status: BookStatus | null;
  // The copy on the shelf, which may not be the one this set would match.
  own?: { coverId: number | null; poster: string | null; edition: BookEdition | null } | null;
}

export interface BookSeries {
  // A named series, or failing that the author's other books.
  kind: 'series' | 'author';
  name: string;
  books: SeriesBook[];
}

const AUDIO = /audio|cassette|\bcd\b|mp3|playaway/i;
const DIGITAL = /e-?book|electronic|kindle|digital/i;

// The nine digits that identify the book, without the 978 or the check digit.
// 979 numbers are a separate range, so they are left out rather than compared
// as if they were the same one.
function isbnCore(isbn: string): string | null {
  if (/^978\d{10}$/.test(isbn)) return isbn.slice(3, 12);
  if (/^\d{9}[\dXx]$/.test(isbn)) return isbn.slice(0, 9);
  return null;
}

function sharedDigits(a: string[], b: string[]): number {
  let best = 0;
  for (const x of a) {
    const left = isbnCore(x);
    if (!left) continue;
    for (const y of b) {
      const right = isbnCore(y);
      if (!right) continue;
      let n = 0;
      while (n < 9 && left[n] === right[n]) n += 1;
      if (n > best) best = n;
    }
  }
  return best;
}

function samePublisher(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  return plain(a) === plain(b);
}

function medium(format: string | null): 'audio' | 'digital' | 'print' {
  if (format && AUDIO.test(format)) return 'audio';
  if (format && DIGITAL.test(format)) return 'digital';
  return 'print';
}

// A publisher numbers a set in one go, so its books sit within a few digits of
// each other. That is a better sign than the publisher's name, which gets
// written down five ways for the same company. Null when nothing is close
// enough to call it the same set.
export function matchEdition(owned: BookEdition, candidates: BookEdition[]): BookEdition | null {
  let best: BookEdition | null = null;
  let bestScore = 0;

  for (const candidate of candidates) {
    if (candidate.language !== owned.language) continue;
    if (medium(candidate.format) !== medium(owned.format)) continue;

    const digits = sharedDigits(owned.isbns, candidate.isbns);
    const gap =
      owned.year != null && candidate.year != null ? Math.abs(owned.year - candidate.year) : null;
    const publisher = samePublisher(owned.publisher, candidate.publisher);
    if (digits < 6 && !(publisher && gap !== null && gap <= 1)) continue;

    let score = digits * 2;
    if (publisher) score += 2;
    if (gap !== null) score += Math.max(0, 4 - gap);
    if (owned.format && candidate.format) {
      score += owned.format.toLowerCase() === candidate.format.toLowerCase() ? 2 : -1;
    }
    // Some records run several printings together. The plainer one is likelier
    // to be describing the right book.
    score -= candidate.isbns.length * 0.1;
    if (score > bestScore) {
      best = {
        ...candidate,
        // The number that made it a match goes first, since that is the one
        // the cover and the shop link are looked up by.
        isbns: [...candidate.isbns].sort(
          (a, b) => sharedDigits(owned.isbns, [b]) - sharedDigits(owned.isbns, [a])
        ),
      };
      bestScore = score;
    }
  }
  return best;
}

function isbn10(isbns: string[]): string | null {
  for (const isbn of isbns) {
    const core = isbnCore(isbn);
    if (!core) continue;
    let sum = 0;
    for (let i = 0; i < 9; i += 1) sum += Number(core[i]) * (10 - i);
    const check = (11 - (sum % 11)) % 11;
    return core + (check === 10 ? 'X' : String(check));
  }
  return null;
}

// Amazon files printed books under their ten digit ISBN, so a known printing
// can be linked to directly. Anything else becomes a search.
export function amazonUrl(
  book: { title: string; authors: string[] },
  edition: BookEdition | null | undefined
): string {
  const asin = edition && medium(edition.format) === 'print' ? isbn10(edition.isbns) : null;
  if (asin) return `https://www.amazon.com/dp/${asin}`;
  const query = [book.title, book.authors[0], edition?.publisher].filter(Boolean).join(' ');
  return `https://www.amazon.com/s?k=${encodeURIComponent(query)}&i=stripbooks`;
}
