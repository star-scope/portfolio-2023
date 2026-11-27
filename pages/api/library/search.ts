import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../src/lib/libraryAuth';

// Proxies game search to RAWG. The key stays on the server: putting it in client
// code would expose it to anyone who opened devtools, and the free tier is
// capped per month.
//
// RAWG's docs render client side and would not load for inspection, so the
// field names below are read defensively. Anything missing degrades to null
// rather than throwing, and extra fields are ignored.

export interface SearchResult {
  id: string;
  name: string;
  released: string | null;
  cover: string | null;
  // Platforms the game exists on, shown as a hint when adding. Distinct from
  // the platforms the game is owned on.
  platforms: string[];
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function extractPlatforms(raw: any): string[] {
  const names = new Set<string>();
  for (const key of ['platforms', 'parent_platforms']) {
    const list = raw?.[key];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const name = asString(entry?.platform?.name) ?? asString(entry?.name);
      if (name) names.add(name);
    }
  }
  return Array.from(names);
}

function normalize(raw: any): SearchResult | null {
  const id = raw?.id;
  const name = asString(raw?.name);
  if ((typeof id !== 'number' && typeof id !== 'string') || !name) return null;
  return {
    id: String(id),
    name,
    released: asString(raw?.released),
    cover: asString(raw?.background_image) ?? asString(raw?.image) ?? null,
    platforms: extractPlatforms(raw),
  };
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const apiKey = process.env.RAWG_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'Game search is not set up yet. Add RAWG_API_KEY from rawg.io to enable it.',
      results: [],
    });
  }

  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 2) {
    return res.status(200).json({ results: [] });
  }

  try {
    const params = new URLSearchParams({
      key: apiKey,
      search: q,
      page_size: '24',
    });

    const response = await fetch(`https://api.rawg.io/api/games?${params}`);
    if (!response.ok) {
      // The body can echo the key back on some errors, so it is not forwarded.
      return res.status(502).json({ error: `Game search failed (${response.status})`, results: [] });
    }

    const data = await response.json();
    const list = Array.isArray(data?.results) ? data.results : [];
    const results = list.map(normalize).filter(Boolean) as SearchResult[];

    // Results change rarely and the free tier is 20k requests a month, so let
    // repeat searches come from the edge cache instead.
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).json({ results });
  } catch (error) {
    console.error('Game search error:', error);
    return res.status(500).json({ error: 'Game search failed', results: [] });
  }
}
