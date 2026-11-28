import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../src/lib/libraryAuth';
import {
  ART_HEIGHT,
  ART_WIDTH,
  MAX_ART_BYTES,
  deleteArt,
  isValidArtId,
  readArt,
  writeArt,
} from '../../../src/lib/libraryArt';

export const config = {
  api: {
    // The default cap is 1MB, and a resized cover is nowhere near that. Set
    // explicitly so the limit is a decision rather than a default that might
    // change underneath this.
    bodyParser: { sizeLimit: '2mb' },
  },
};

const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

// What the bytes are, not what the request claims they are. The browser only
// ever sends a JPEG from the canvas, so anything else did not come from the
// page and has no business being stored and served back as an image.
function sniffType(buffer: Buffer): 'image/jpeg' | 'image/png' | null {
  if (buffer.subarray(0, 3).equals(JPEG_MAGIC)) return 'image/jpeg';
  if (buffer.subarray(0, 4).equals(PNG_MAGIC)) return 'image/png';
  return null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const id = typeof req.query.id === 'string' ? req.query.id : '';

  if (req.method === 'GET') {
    // Reading an image is gated like everything else here: the collection is
    // behind a password, and its artwork is part of the collection.
    if (!requestHasLibraryAccess(req)) return res.status(401).end();
    if (!isValidArtId(id)) return res.status(400).end();

    const image = await readArt(id);
    if (!image) return res.status(404).end();

    const type = sniffType(image) ?? 'image/jpeg';
    res.setHeader('Content-Type', type);
    // Private, because it sits behind the gate, and revalidated because the
    // whole point is that it can be replaced when it is wrong. The version
    // in the URL is what makes a replacement visible immediately.
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
    return res.status(200).send(image);
  }

  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (req.method === 'DELETE') {
    if (!isValidArtId(id)) return res.status(400).json({ error: 'Bad id' });
    await deleteArt(id);
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'POST') {
    const body = req.body ?? {};
    const targetId = typeof body.id === 'string' ? body.id : '';
    const dataUrl = typeof body.image === 'string' ? body.image : '';

    if (!isValidArtId(targetId)) {
      return res.status(400).json({ error: 'Bad id' });
    }

    const match = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ error: 'Expected a JPEG or PNG data URL' });
    }

    const image = Buffer.from(match[2], 'base64');
    if (image.length === 0) {
      return res.status(400).json({ error: 'That image was empty' });
    }
    if (image.length > MAX_ART_BYTES) {
      return res.status(413).json({
        error: `That image is ${Math.round(image.length / 1024)}KB. The limit is ${Math.round(
          MAX_ART_BYTES / 1024
        )}KB — it should have been resized to ${ART_WIDTH}x${ART_HEIGHT} first.`,
      });
    }
    if (!sniffType(image)) {
      return res.status(400).json({ error: 'That file is not a JPEG or PNG' });
    }

    try {
      await writeArt(targetId, image);
    } catch (error) {
      console.error('Art upload failed:', error);
      return res.status(500).json({ error: 'Could not save that image' });
    }

    // The version makes the new image show up at once, despite the browser
    // holding the old one under the same URL.
    return res.status(200).json({ url: `/api/library/art?id=${targetId}&v=${Date.now()}` });
  }

  res.setHeader('Allow', 'GET, POST, DELETE');
  return res.status(405).json({ error: 'Method not allowed' });
}
