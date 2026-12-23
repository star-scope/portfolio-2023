import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../../src/lib/libraryAuth';
import { fetchBookEditions } from '../../../../src/lib/bookDetail';
import { isValidWorkId, type BookEdition } from '../../../../src/lib/bookTypes';

// Every printing of a book that has a cover on file, for choosing the one
// actually owned. Only asked for when the picker is opened: a popular book has
// hundreds of them.

const memo = new Map<string, { at: number; editions: BookEdition[] }>();
const MEMO_TTL_MS = 60 * 60 * 1000;
const MEMO_LIMIT = 50;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const id = typeof req.query.id === 'string' ? req.query.id : '';
  if (!isValidWorkId(id)) return res.status(400).json({ error: 'Expected a work id' });

  const hit = memo.get(id);
  if (hit && Date.now() - hit.at < MEMO_TTL_MS) {
    return res.status(200).json({ editions: hit.editions });
  }

  const editions = await fetchBookEditions(id);
  if (!editions) return res.status(502).json({ error: 'Could not reach Open Library' });

  if (memo.size >= MEMO_LIMIT) {
    const oldest = memo.keys().next().value;
    if (oldest !== undefined) memo.delete(oldest);
  }
  memo.set(id, { at: Date.now(), editions });

  return res.status(200).json({ editions });
}
