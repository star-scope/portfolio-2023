import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../../src/lib/libraryAuth';
import { readLibrary } from '../../../../src/lib/libraryStore';
import { fetchBookSeries } from '../../../../src/lib/bookDetail';
import { isValidWorkId } from '../../../../src/lib/bookTypes';
import type { BookSeries } from '../../../../src/lib/bookSeries';

// The rest of the series a book belongs to, and which of it is already on the
// shelf.

const memo = new Map<string, { at: number; series: BookSeries | null }>();
const MEMO_TTL_MS = 60 * 60 * 1000;
const MEMO_LIMIT = 200;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const id = typeof req.query.id === 'string' ? req.query.id : '';
  if (!isValidWorkId(id)) return res.status(400).json({ error: 'Expected a work id' });

  try {
    let entry = memo.get(id);
    if (!entry || Date.now() - entry.at >= MEMO_TTL_MS) {
      const series = await fetchBookSeries(id);
      if (series === undefined) {
        return res.status(502).json({ error: 'Could not reach Open Library' });
      }
      if (memo.size >= MEMO_LIMIT) {
        const oldest = memo.keys().next().value;
        if (oldest !== undefined) memo.delete(oldest);
      }
      entry = { at: Date.now(), series };
      memo.set(id, entry);
    }
    if (!entry.series) return res.status(200).json({ series: null });

    // Read every time: the series does not change, but the shelf does.
    const { books } = await readLibrary();
    const shelf = new Map(books.map((b) => [b.id, b]));
    return res.status(200).json({
      series: {
        ...entry.series,
        books: entry.series.books.map((b) => {
          const own = shelf.get(b.id);
          return {
            ...b,
            status: own?.status ?? null,
            own: own
              ? {
                  coverId: own.coverId ?? null,
                  poster: own.poster ?? null,
                  edition: own.edition ?? null,
                }
              : null,
          };
        }),
      },
    });
  } catch (error) {
    console.error('Series lookup failed:', error);
    return res.status(500).json({ error: 'Could not look up the series' });
  }
}
