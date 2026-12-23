import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../../src/lib/libraryAuth';
import { readLibrary, writeLibrary } from '../../../../src/lib/libraryStore';
import {
  BOOK_STATUS_BY_ID,
  isValidWorkId,
  type LibraryBook,
} from '../../../../src/lib/bookTypes';

// One book at a time, for the same reason games have their own version of
// this: a book's page holds that book and nothing else, and posting the whole
// collection back to change a status would let a page that loaded ten minutes
// ago overwrite everything edited since. The merge happens here against what
// is stored now.

const EDITABLE: (keyof LibraryBook)[] = [
  'title',
  'status',
  'rating',
  'coverId',
  'subjects',
  'genre',
  'binding',
  'edition',
  'spine',
  'poster',
  'coverRatio',
  'customArt',
];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (req.method !== 'PATCH' && req.method !== 'DELETE' && req.method !== 'POST') {
    res.setHeader('Allow', 'POST, PATCH, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Adding one from another book's page, which has no shelf to post back.
  if (req.method === 'POST') {
    const book = req.body?.book as LibraryBook | undefined;
    if (
      !book ||
      typeof book.id !== 'string' ||
      !isValidWorkId(book.id) ||
      typeof book.title !== 'string' ||
      !Array.isArray(book.authors) ||
      !(book.status in BOOK_STATUS_BY_ID)
    ) {
      return res.status(400).json({ error: 'Expected a book' });
    }
    try {
      const data = await readLibrary();
      // Already there means it was added from somewhere else since. Keep that
      // one, with whatever has been done to it.
      if (!data.books.some((b) => b.id === book.id)) {
        await writeLibrary({ ...data, books: [book, ...data.books] });
      }
      return res.status(200).json({ ok: true });
    } catch (error) {
      console.error('Book add failed:', error);
      return res.status(500).json({ error: 'Could not add that book' });
    }
  }

  const id = typeof req.body?.id === 'string' ? req.body.id : '';
  if (!id) return res.status(400).json({ error: 'Expected an id' });

  try {
    const data = await readLibrary();
    const index = data.books.findIndex((b) => b.id === id);
    if (index === -1) return res.status(404).json({ error: 'No such book' });

    if (req.method === 'DELETE') {
      await writeLibrary({ ...data, books: data.books.filter((b) => b.id !== id) });
      return res.status(200).json({ ok: true });
    }

    const incoming = req.body?.patch ?? {};
    const patch: Partial<LibraryBook> = {};
    for (const key of EDITABLE) {
      if (key in incoming) (patch as Record<string, unknown>)[key] = incoming[key];
    }

    const books = [...data.books];
    books[index] = { ...books[index], ...patch };
    await writeLibrary({ ...data, books });

    return res.status(200).json({ book: books[index] });
  } catch (error) {
    console.error('Book entry update failed:', error);
    return res.status(500).json({ error: 'Could not save that change' });
  }
}
