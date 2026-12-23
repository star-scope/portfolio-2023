import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../../src/lib/libraryAuth';
import { workIdFromKey } from '../../../../src/lib/bookTypes';

// Proxies book search to Open Library.
//
// Open Library rather than Google Books: it needs no API key, which means
// nothing to add in Vercel and nothing to leak, and its per-IP limits are
// generous enough for one person's shelf. The trade is thinner metadata,
// which the detail endpoint fills in when a book's own page is opened.
//
// Searched through the server rather than from the browser so the page keeps
// one origin, the access cookie still gates it, and repeated queries can be
// answered from memory.

export interface BookSearchResult {
  id: string;
  title: string;
  authors: string[];
  published: number | null;
  coverId: number | null;
  pages: number | null;
  subjects: string[];
}

// Open Library hands back every field it has unless asked otherwise, which for
// a popular title runs to hundreds of kilobytes of edition ids. Naming them
// cuts a search from megabytes to a few KB.
const FIELDS = [
  'key',
  'title',
  'author_name',
  'first_publish_year',
  'cover_i',
  'number_of_pages_median',
  'subject',
  'edition_count',
  'ratings_count',
].join(',');

// Open Library asks automated clients to identify themselves. A generic name
// for the software, with nothing in it about whose library this is.
const USER_AGENT = 'starscope-library/1.0';

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asStrings(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string' && v.length > 0).slice(0, limit);
}

function normalizeTitle(value: string): string {
  return value.toLowerCase().replace(/[‘’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

// Same problem the game search had: Open Library's default ordering puts study
// guides, abridgements and foreign printings above the book itself, because
// they all mention the title. How closely the title matches what was typed
// decides first, and how many editions exist breaks the ties -- a book with
// 155 printings is the one being looked for, not the one with two.
function titleScore(title: string, query: string): number {
  const t = normalizeTitle(title);
  const q = normalizeTitle(query);
  if (t === q) return 5;
  if (t.startsWith(`${q} `)) return 4;
  if (t.startsWith(q)) return 3;
  if (t.includes(q)) return 2;
  const words = q.split(' ').filter(Boolean);
  if (words.length > 1 && words.every((w) => t.includes(w))) return 1;
  return 0;
}

function popularityOf(raw: any): number {
  return asNumber(raw?.edition_count) ?? asNumber(raw?.ratings_count) ?? 0;
}

interface Ranked extends BookSearchResult {
  _rank: number;
}

function normalize(raw: any, query: string): Ranked | null {
  const id = workIdFromKey(raw?.key);
  const title = typeof raw?.title === 'string' ? raw.title.trim() : '';
  if (!id || !title) return null;

  return {
    id,
    title,
    authors: asStrings(raw?.author_name, 4),
    published: asNumber(raw?.first_publish_year),
    coverId: asNumber(raw?.cover_i),
    pages: asNumber(raw?.number_of_pages_median),
    // Open Library's subject lists run to hundreds of entries, most of them
    // cataloguing artefacts ("Accessible book", "Protected DAISY").
    subjects: asStrings(raw?.subject, 8),
    _rank: titleScore(title, query) + Math.log10(1 + Math.max(0, popularityOf(raw))),
  };
}

const memo = new Map<string, { at: number; results: BookSearchResult[] }>();
const MEMO_TTL_MS = 30 * 60 * 1000;
const MEMO_LIMIT = 200;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 2) return res.status(200).json({ results: [] });

  const key = q.toLowerCase();
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < MEMO_TTL_MS) {
    return res.status(200).json({ results: hit.results });
  }

  try {
    const params = new URLSearchParams({ q, fields: FIELDS, limit: '30' });
    const response = await fetch(`https://openlibrary.org/search.json?${params}`, {
      headers: { 'User-Agent': USER_AGENT },
    });

    if (!response.ok) {
      return res
        .status(502)
        .json({ error: `Book search failed (${response.status})`, results: [] });
    }

    const data = await response.json();
    const docs = Array.isArray(data?.docs) ? data.docs : [];
    const ranked = (docs.map((raw: any) => normalize(raw, q)).filter(Boolean) as Ranked[]).sort(
      (a, b) => b._rank - a._rank
    );

    const results: BookSearchResult[] = ranked.slice(0, 20).map(({ _rank, ...book }) => book);

    if (memo.size >= MEMO_LIMIT) {
      const oldest = memo.keys().next().value;
      if (oldest !== undefined) memo.delete(oldest);
    }
    memo.set(key, { at: Date.now(), results });

    return res.status(200).json({ results });
  } catch (error) {
    console.error('Book search error:', error);
    return res.status(500).json({ error: 'Book search failed', results: [] });
  }
}
