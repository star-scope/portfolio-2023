import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../../src/lib/libraryAuth';

// The cover an ISBN is sold with now. Open Library files whatever a reader
// uploaded, which for a book still in print is often a jacket from decades
// ago, or nothing.
//
// Passed through this server so the page can read the colours off it, which a
// browser will not allow of a picture from somewhere else.

// Wide enough to stay sharp on a high density screen: the first on a shelf or
// in a list, the second on the book's own page.
const WIDTHS = { small: 480, full: 1000 };

const TIMEOUT_MS = 8000;
const MAX_BYTES = 3 * 1024 * 1024;

// Width of a JPEG, from its frame header. Null for anything that is not one.
function jpegWidth(data: Buffer): number | null {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < data.length) {
    if (data[at] !== 0xff) return null;
    const marker = data[at + 1];
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return data.readUInt16BE(at + 7);
    at += 2 + data.readUInt16BE(at + 2);
  }
  return null;
}

// Both sources answer a cover they do not have with a small stand-in picture
// rather than an error. Google also sends title pages, always as PNGs.
async function fetchCover(url: string): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length > MAX_BYTES) return null;
    return (jpegWidth(data) ?? 0) >= 200 ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    res.status(401).end();
    return;
  }

  const isbn = typeof req.query.isbn === 'string' ? req.query.isbn : '';
  if (!/^978\d{10}$/.test(isbn)) {
    res.status(400).end();
    return;
  }

  const width = req.query.size === 'full' ? WIDTHS.full : WIDTHS.small;

  const core = isbn.slice(3, 12);
  let sum = 0;
  for (let i = 0; i < 9; i += 1) sum += Number(core[i]) * (10 - i);
  const check = (11 - (sum % 11)) % 11;
  const isbn10 = core + (check === 10 ? 'X' : check);

  const cover =
    (await fetchCover(
      `https://images-na.ssl-images-amazon.com/images/P/${isbn10}.01._SCRM_SX${width}_.jpg`
    )) ??
    (await fetchCover(
      `https://books.google.com/books/content?vid=ISBN${isbn}&printsec=frontcover&img=1&zoom=1&fife=w${width}`
    ));

  if (!cover) {
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.status(404).end();
    return;
  }
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=2592000');
  res.status(200).send(cover);
}
