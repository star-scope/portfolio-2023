import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../../src/lib/libraryAuth';
import { fetchBookDetail } from '../../../../src/lib/bookDetail';

// The description, the reader score and the other covers on file.
//
// Fetched from the browser after the page is already on screen, not inside
// getServerSideProps. Open Library answers in anything from 300ms to several
// seconds, and doing it server side meant the click on a book paid for that
// wait before anything was drawn at all: the shelf just sat there. Everything
// the page needs to render is already in the library record, so this fills in
// behind it.

const memo = new Map<string, { at: number; detail: unknown }>();
const MEMO_TTL_MS = 60 * 60 * 1000;
const MEMO_LIMIT = 200;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const id = typeof req.query.id === 'string' ? req.query.id : '';
  if (!id) return res.status(400).json({ error: 'Expected an id' });

  const hit = memo.get(id);
  if (hit && Date.now() - hit.at < MEMO_TTL_MS) {
    return res.status(200).json({ detail: hit.detail });
  }

  const detail = await fetchBookDetail(id);
  if (!detail) return res.status(200).json({ detail: null });

  if (memo.size >= MEMO_LIMIT) {
    const oldest = memo.keys().next().value;
    if (oldest !== undefined) memo.delete(oldest);
  }
  memo.set(id, { at: Date.now(), detail });

  return res.status(200).json({ detail });
}
