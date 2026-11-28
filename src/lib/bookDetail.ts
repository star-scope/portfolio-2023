// Server only. The extra detail a book's own page shows, fetched per request.
//
// Kept out of the stored record on purpose, for the same reason the games do
// it: a description and a reader score are far more than a shelf needs, and
// they are better read fresh than baked into a document that is rewritten on
// every edit.

import { isValidWorkId } from './bookTypes';

export interface BookDetail {
  description: string | null;
  subjects: string[];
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
    // "([source][1])" and "----------" dividers, which is how the footers are
    // written. Everything after the first one is cataloguing, not description.
    .split(/\n-{3,}\n/)[0]
    .replace(/\(\[[^\]]*\]\([^)]*\)\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*source:.*$/gim, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/(^|\s)\*(\S[^*]*?)\*/g, '$1$2')
    .replace(/<[^>]+>/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return cleaned.length > 0 ? cleaned : null;
}

// Subject lists are long and full of cataloguing terms that mean nothing to a
// reader. These are the ones worth none of the space.
const SUBJECT_NOISE = /^(accessible book|protected daisy|in library|overdrive|large type|open library|internet archive|lending library|popular print disabled)/i;

function usefulSubjects(raw: unknown, limit: number): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const value = entry.trim();
    if (!value || value.length > 34 || SUBJECT_NOISE.test(value)) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= limit) break;
  }
  return out;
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
    subjects: usefulSubjects(work.subjects, 10),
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
