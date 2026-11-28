import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../src/lib/libraryAuth';
import { readLibrary, writeLibrary } from '../../../src/lib/libraryStore';
import type { LibraryData } from '../../../src/lib/libraryTypes';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // The password gate is only real if the data endpoints enforce it too.
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    if (req.method === 'GET') {
      return res.status(200).json(await readLibrary());
    }

    if (req.method === 'PUT') {
      const body = req.body as Partial<LibraryData> | undefined;
      if (!body || !Array.isArray(body.games) || typeof body.goty !== 'object' || body.goty === null) {
        return res.status(400).json({ error: 'Expected a body with games[] and goty{}' });
      }
      // A page loaded before the books section existed posts no books field.
      // Writing that straight through would erase the shelf, so what is
      // already stored stands in rather than an empty list.
      const books = Array.isArray(body.books) ? body.books : (await readLibrary()).books;
      await writeLibrary({ games: body.games, goty: body.goty, books });
      return res.status(200).json({ success: true });
    }

    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Library data error:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return res.status(500).json({ error: message });
  }
}
