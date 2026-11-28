import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../src/lib/libraryAuth';

// Proxies game search to RAWG. The key stays on the server: putting it in client
// code would expose it to anyone who opened devtools, and the free tier is
// capped per month.
//
// RAWG's docs render client side and would not load for inspection, so the
// field names below are read defensively. Anything missing degrades to null
// rather than throwing, and extra fields are ignored.

export interface SearchResult {
  id: string;
  name: string;
  released: string | null;
  cover: string | null;
  // Platforms the game exists on, shown as a hint when adding. Distinct from
  // the platforms the game is owned on.
  platforms: string[];
  // Storefronts it is sold on. "PC" alone does not imply Steam.
  stores: string[];
  // RAWG's own genre names, which line up with the list the page offers.
  genres: string[];
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function namesFrom(raw: any, key: string): string[] {
  const list = raw?.[key];
  if (!Array.isArray(list)) return [];
  const names: string[] = [];
  for (const entry of list) {
    const name =
      asString(entry?.platform?.name) ?? asString(entry?.store?.name) ?? asString(entry?.name);
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

function extractPlatforms(raw: any): string[] {
  // platforms holds the specific systems; parent_platforms holds families like
  // "Nintendo". Merging both reads as noise ("Nintendo Switch, Wii U, Nintendo"),
  // so the families are only a fallback when the specific list is missing.
  const specific = namesFrom(raw, 'platforms');
  return specific.length > 0 ? specific : namesFrom(raw, 'parent_platforms');
}

// How many people have this in a collection on RAWG. Used only to break ties
// between titles that match the query equally well.
function popularityOf(raw: any): number {
  const added = raw?.added;
  if (typeof added === 'number') return added;
  const ratings = raw?.ratings_count;
  return typeof ratings === 'number' ? ratings : 0;
}

// Punctuation in game titles is not something anyone types accurately, and
// comparing it literally cost real matches: "counter strike 2" scored barely
// above nothing against "Counter-Strike 2", so Global Offensive's much larger
// following carried it to the top instead. Both sides are flattened before
// being compared.
function normalizeTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[‘’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Same again with the spaces gone, so "spiderman" still finds "Spider-Man".
function collapseTitle(value: string): string {
  return normalizeTitle(value).replace(/\s+/g, '');
}

// Favours how closely the title matches what was typed, so an exact phrase wins
// over a merely popular game that happens to share a word.
function titleScore(name: string, query: string): number {
  const n = normalizeTitle(name);
  const q = normalizeTitle(query);
  if (n === q || collapseTitle(name) === collapseTitle(query)) return 5;
  if (n.startsWith(`${q} `)) return 4;
  if (n.startsWith(q)) return 3;
  if (n.includes(q)) return 2;
  const words = q.split(' ').filter(Boolean);
  if (words.length > 1 && words.every((w) => n.includes(w))) return 1;
  return 0;
}

// Title match alone let shovelware win: a web game named exactly "Zelda" beat
// Breath of the Wild, and an unknown "God Of War" beat the 2018 one. Popularity
// is folded into the score on a log scale so it can pull a strong title match
// down a place or two without ever letting a merely popular game outrank a
// genuine phrase match.
function rankOf(score: number, popularity: number): number {
  return score + Math.log10(1 + Math.max(0, popularity));
}

interface Ranked extends SearchResult {
  _rank: number;
}

function normalize(raw: any, query: string): Ranked | null {
  const id = raw?.id;
  const name = asString(raw?.name);
  if ((typeof id !== 'number' && typeof id !== 'string') || !name) return null;
  return {
    id: String(id),
    name,
    released: asString(raw?.released),
    cover: asString(raw?.background_image) ?? asString(raw?.image) ?? null,
    platforms: extractPlatforms(raw),
    stores: namesFrom(raw, 'stores'),
    genres: namesFrom(raw, 'genres'),
    _rank: rankOf(titleScore(name, query), popularityOf(raw)),
  };
}

// Kept in the running instance. These requests carry a session cookie, so a CDN
// will not cache them however the headers are set, and RAWG is slow enough
// (half a second to over one) to be worth avoiding whenever the same thing is
// asked twice. A cold instance simply starts empty.
const memo = new Map<string, { at: number; results: SearchResult[] }>();
const MEMO_TTL_MS = 30 * 60 * 1000;
const MEMO_LIMIT = 300;

function readMemo(key: string): SearchResult[] | null {
  const hit = memo.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > MEMO_TTL_MS) {
    memo.delete(key);
    return null;
  }
  return hit.results;
}

function writeMemo(key: string, results: SearchResult[]): void {
  if (memo.size >= MEMO_LIMIT) {
    const oldest = memo.keys().next().value;
    if (oldest !== undefined) memo.delete(oldest);
  }
  memo.set(key, { at: Date.now(), results });
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const apiKey = process.env.RAWG_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'Game search is not set up yet. Add RAWG_API_KEY from rawg.io to enable it.',
      results: [],
    });
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 2) {
    return res.status(200).json({ results: [] });
  }

  const memoKey = q.toLowerCase();
  const remembered = readMemo(memoKey);
  if (remembered) {
    return res.status(200).json({ results: remembered });
  }

  try {
    const params = new URLSearchParams({
      key: apiKey,
      search: q,
      // Over-fetch so the re-ranking below has something to work with: RAWG's
      // own order buries well known games, and asking it to order by
      // popularity instead drowns the phrase matches ("mario kart" came back
      // led by The Last of Us). Relevance is sorted out here instead.
      page_size: '40',
    });

    const response = await fetch(`https://api.rawg.io/api/games?${params}`);
    if (!response.ok) {
      // The body can echo the key back on some errors, so it is not forwarded.
      return res.status(502).json({ error: `Game search failed (${response.status})`, results: [] });
    }

    const data = await response.json();
    const list = Array.isArray(data?.results) ? data.results : [];
    const ranked = (list.map((raw: any) => normalize(raw, q)).filter(Boolean) as Ranked[]).sort(
      (a, b) => b._rank - a._rank
    );

    // The ranking field is internal; the client only needs the game itself.
    const results: SearchResult[] = ranked.slice(0, 24).map(({ _rank, ...game }) => game);
    writeMemo(memoKey, results);

    return res.status(200).json({ results });
  } catch (error) {
    console.error('Game search error:', error);
    return res.status(500).json({ error: 'Game search failed', results: [] });
  }
}
