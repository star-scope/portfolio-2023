import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../src/lib/libraryAuth';

// Looks up one game by its RAWG id, purely to recover the platforms it shipped
// on. Entries saved before those were recorded would otherwise keep showing the
// full platform picker forever; the editor calls this once for such an entry
// and stores the answer, so each one heals on first open.

function namesFrom(raw: any, key: string): string[] {
  const list = raw?.[key];
  if (!Array.isArray(list)) return [];
  const names: string[] = [];
  for (const entry of list) {
    const name =
      typeof entry?.platform?.name === 'string'
        ? entry.platform.name
        : typeof entry?.store?.name === 'string'
        ? entry.store.name
        : typeof entry?.name === 'string'
        ? entry.name
        : null;
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const apiKey = process.env.RAWG_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'RAWG_API_KEY is not set', platforms: [] });
  }

  const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
  // Ids added by hand are not RAWG ids and would only waste a request.
  if (!/^\d+$/.test(id)) {
    return res.status(400).json({ error: 'Expected a numeric RAWG id', platforms: [] });
  }

  try {
    const response = await fetch(`https://api.rawg.io/api/games/${id}?key=${apiKey}`);
    if (!response.ok) {
      return res.status(502).json({ error: `Lookup failed (${response.status})`, platforms: [] });
    }

    const data = await response.json();
    const specific = namesFrom(data, 'platforms');
    const platforms = specific.length > 0 ? specific : namesFrom(data, 'parent_platforms');

    // A game's platform list barely changes, so this is worth caching hard.
    res.setHeader('Cache-Control', 's-maxage=604800, stale-while-revalidate=2592000');
    return res.status(200).json({
      platforms,
      stores: namesFrom(data, 'stores'),
      genres: namesFrom(data, 'genres'),
    });
  } catch (error) {
    console.error('Game lookup error:', error);
    return res.status(500).json({ error: 'Lookup failed', platforms: [] });
  }
}
