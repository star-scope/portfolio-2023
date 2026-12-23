// Server only. The extra detail a book's own page shows, fetched per request.
//
// Kept out of the stored record on purpose, for the same reason the games do
// it: a description and a reader score are far more than a shelf needs, and
// they are better read fresh than baked into a document that is rewritten on
// every edit.

import { isValidWorkId, workIdFromKey, type BookEdition } from './bookTypes';
import type { BookSeries, SeriesBook } from './bookSeries';

export interface BookDetail {
  description: string | null;
  covers: number[];
  // Open Library's own reader score, rescaled from its five stars to the ten
  // point scale everything else on the page uses.
  readerRating: number | null;
  readerRatingCount: number;
}

const USER_AGENT = 'starscope-library/1.0';
const TIMEOUT_MS = 6000;

async function getJson(url: string): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    // A slow or unreachable Open Library should cost the page its description,
    // not its existence. The caller renders without whatever is missing.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Descriptions carry a mix of Markdown, HTML entities and a sourcing footer
// Open Library's editors append by hand. None of it belongs in a paragraph.
function cleanDescription(raw: unknown): string | null {
  const text =
    typeof raw === 'string'
      ? raw
      : raw && typeof raw === 'object' && typeof (raw as any).value === 'string'
      ? (raw as any).value
      : null;
  if (!text) return null;

  const cleaned = text
    // First, or a divider typed on Windows is not recognised as one.
    .replace(/\r\n/g, '\n')
    // "([source][1])" and "----------" dividers, which is how the footers are
    // written. Everything after the first one is cataloguing, not description.
    .split(/\n-{3,}\n/)[0]
    .replace(/\(\[[^\]]*\]\([^)]*\)\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*source:.*$/gim, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(^|\s)\*(\S[^*]*?)\*/g, '$1$2')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return cleaned.length > 0 ? cleaned : null;
}

// A work whose record was merged into another answers with a redirect record
// rather than an HTTP redirect, so it has to be followed by hand. Bounded,
// because nothing rules out a cycle.
async function resolveWork(id: string, hops = 3): Promise<any | null> {
  let current = id;
  for (let i = 0; i <= hops; i += 1) {
    const data = await getJson(`https://openlibrary.org/works/${current}.json`);
    if (!data) return null;
    if (data?.type?.key !== '/type/redirect') return data;

    const next = typeof data.location === 'string' ? data.location.match(/OL\d+W/)?.[0] : null;
    if (!next || next === current) return null;
    current = next;
  }
  return null;
}

export async function fetchBookDetail(id: string): Promise<BookDetail | null> {
  if (!isValidWorkId(id)) return null;

  const [work, ratings] = await Promise.all([
    resolveWork(id),
    getJson(`https://openlibrary.org/works/${id}/ratings.json`),
  ]);

  if (!work) return null;

  const average = ratings?.summary?.average;
  const count = ratings?.summary?.count;

  return {
    description: cleanDescription(work.description),
    covers: Array.isArray(work.covers)
      ? work.covers.filter((c: unknown): c is number => typeof c === 'number' && c > 0)
      : [],
    // Five stars out of five, shown out of ten so it reads against a personal
    // score without anyone having to convert in their head.
    readerRating:
      typeof average === 'number' && Number.isFinite(average)
        ? Math.round(average * 2 * 10) / 10
        : null,
    readerRatingCount: typeof count === 'number' ? count : 0,
  };
}

const LANGUAGES: Record<string, string> = {
  fre: 'French', fra: 'French', ger: 'German', deu: 'German', spa: 'Spanish', ita: 'Italian',
  por: 'Portuguese', dut: 'Dutch', nld: 'Dutch', swe: 'Swedish', nor: 'Norwegian', dan: 'Danish',
  fin: 'Finnish', pol: 'Polish', rus: 'Russian', jpn: 'Japanese', chi: 'Chinese', zho: 'Chinese',
  kor: 'Korean', tur: 'Turkish', heb: 'Hebrew', ara: 'Arabic', gre: 'Greek', cze: 'Czech',
  hun: 'Hungarian', rum: 'Romanian', ukr: 'Ukrainian', cat: 'Catalan', per: 'Persian',
};

function firstText(value: unknown): string | null {
  const first = Array.isArray(value) ? value.find((v) => typeof v === 'string' && v.trim()) : value;
  return typeof first === 'string' && first.trim() ? first.trim() : null;
}

function toEdition(raw: any): BookEdition | null {
  const id = typeof raw?.key === 'string' ? raw.key.match(/OL\d+M/)?.[0] : null;
  const coverId = Array.isArray(raw?.covers)
    ? raw.covers.find((c: unknown) => typeof c === 'number' && c > 0)
    : null;
  const isbns = [raw?.isbn_13, raw?.isbn_10]
    .flat()
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.replace(/[^0-9Xx]/g, ''));
  // Neither a picture nor a number to find one by.
  if (!id || (!coverId && isbns.length === 0)) return null;

  const code = raw.languages?.[0]?.key?.split('/').pop() ?? null;
  // Dates are typed by hand in every format there is. The year is the part
  // they agree on.
  const year = String(raw.publish_date ?? '').match(/\b(1[5-9]|20)\d{2}\b/)?.[0];
  const format = firstText(raw.physical_format);

  return {
    id,
    title: firstText(raw.title) ?? '',
    coverId: coverId ?? null,
    publisher: firstText(raw.publishers),
    year: year ? Number(year) : null,
    format: format ? format.charAt(0).toUpperCase() + format.slice(1) : null,
    language: !code || code === 'eng' ? null : LANGUAGES[code] ?? code.toUpperCase(),
    pages:
      typeof raw.number_of_pages === 'number' && raw.number_of_pages > 0
        ? raw.number_of_pages
        : null,
    isbns,
  };
}

// Null when Open Library could not be reached, which is not the same as a book
// with no editions on file.
export async function fetchBookEditions(id: string): Promise<BookEdition[] | null> {
  if (!isValidWorkId(id)) return null;

  const data = await getJson(`https://openlibrary.org/works/${id}/editions.json?limit=1000`);
  if (!data || !Array.isArray(data.entries)) return null;

  const seen = new Set<string>();
  const editions: BookEdition[] = [];
  for (const raw of data.entries) {
    const edition = toEdition(raw);
    if (!edition) continue;
    const key = edition.coverId ? String(edition.coverId) : edition.isbns.join();
    if (seen.has(key)) continue;
    seen.add(key);
    editions.push(edition);
  }

  // English first, then newest, which is likeliest to be the copy in hand.
  return editions.sort(
    (a, b) =>
      Number(a.language !== null) - Number(b.language !== null) || (b.year ?? 0) - (a.year ?? 0)
  );
}

const SERIES_FIELDS = [
  'key',
  'title',
  'author_name',
  'author_key',
  'first_publish_year',
  'cover_i',
  'number_of_pages_median',
  'subject',
  'series_key',
  'series_name',
  'series_position',
].join(',');
const AUTHOR_LIMIT = 12;

function searchBooks(query: string, extra: string): Promise<any | null> {
  return getJson(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&fields=${SERIES_FIELDS}${extra}`
  );
}

function toSeriesBook(doc: any, seriesKey: string | null): SeriesBook | null {
  const id = workIdFromKey(doc?.key);
  const title = firstText(doc?.title);
  if (!id || !title) return null;
  const at = seriesKey ? (doc.series_key ?? []).indexOf(seriesKey) : -1;
  return {
    id,
    title,
    authors: Array.isArray(doc.author_name) ? doc.author_name.slice(0, 4) : [],
    published: typeof doc.first_publish_year === 'number' ? doc.first_publish_year : null,
    coverId: typeof doc.cover_i === 'number' && doc.cover_i > 0 ? doc.cover_i : null,
    pages: typeof doc.number_of_pages_median === 'number' ? doc.number_of_pages_median : null,
    subjects: Array.isArray(doc.subject) ? doc.subject.slice(0, 8) : [],
    position: at >= 0 ? doc.series_position?.[at] || null : null,
    status: null,
  };
}

// Null when there is nothing else to list, undefined when Open Library could
// not be reached.
export async function fetchBookSeries(id: string): Promise<BookSeries | null | undefined> {
  if (!isValidWorkId(id)) return null;

  const own = await searchBooks(`key:/works/${id}`, '&limit=1');
  if (!own) return undefined;
  const doc = own.docs?.[0];
  if (!doc) return null;

  const gather = (found: any, seriesKey: string | null): SeriesBook[] =>
    (Array.isArray(found?.docs) ? found.docs : [])
      .map((d: any) => toSeriesBook(d, seriesKey))
      .filter((b: SeriesBook | null): b is SeriesBook => b !== null && b.id !== id);

  const seriesKey = firstText(doc.series_key);
  if (seriesKey && /^OL\d+L$/.test(seriesKey)) {
    const found = await searchBooks(`series_key:${seriesKey}`, '&limit=60');
    if (!found) return undefined;
    const books = gather(found, seriesKey).sort((a, b) => {
      const order =
        (parseFloat(a.position ?? '') || Infinity) - (parseFloat(b.position ?? '') || Infinity);
      // Two unnumbered books subtract to NaN.
      return order || (a.published ?? 9999) - (b.published ?? 9999);
    });
    if (books.length > 0) {
      return { kind: 'series', name: firstText(doc.series_name) ?? 'Series', books };
    }
  }

  // Plenty of books that belong together were never filed as a series, The
  // Hobbit among them.
  const authorKey = firstText(doc.author_key);
  if (!authorKey || !/^OL\d+A$/.test(authorKey)) return null;
  const found = await searchBooks(
    `author_key:${authorKey} language:eng`,
    `&sort=editions&limit=${AUTHOR_LIMIT + 8}`
  );
  if (!found) return undefined;
  const books = gather(
    // Only what they wrote themselves, not what they are credited on.
    { docs: (found.docs ?? []).filter((d: any) => d.author_key?.[0] === authorKey) },
    null
  ).slice(0, AUTHOR_LIMIT);
  if (books.length === 0) return null;
  return { kind: 'author', name: firstText(doc.author_name) ?? 'this author', books };
}
