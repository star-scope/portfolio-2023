import type { NextApiRequest, NextApiResponse } from 'next';
import { createLibraryAccessToken, serializeLibraryCookie } from '../../../src/lib/libraryAuth';
import { readLibrary } from '../../../src/lib/libraryStore';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const correctPassword = process.env.LIBRARY_PAGE_PASSWORD;
  if (!correctPassword) {
    return res.status(500).json({ success: false, error: 'Server is missing LIBRARY_PAGE_PASSWORD' });
  }

  const { password } = req.body || {};
  if (typeof password !== 'string' || password !== correctPassword) {
    return res.status(401).json({ success: false, error: 'Incorrect password' });
  }

  const token = createLibraryAccessToken();
  res.setHeader('Set-Cookie', serializeLibraryCookie(token));

  // Return the library with the unlock so the page can render immediately
  // instead of waiting on a second request.
  try {
    const data = await readLibrary();
    return res.status(200).json({ success: true, data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return res.status(200).json({ success: true, data: null, warning: message });
  }
}
