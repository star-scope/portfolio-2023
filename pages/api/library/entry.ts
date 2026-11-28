import type { NextApiRequest, NextApiResponse } from 'next';
import { requestHasLibraryAccess } from '../../../src/lib/libraryAuth';
import { readLibrary, writeLibrary } from '../../../src/lib/libraryStore';
import type { LibraryGame } from '../../../src/lib/libraryTypes';

// One game at a time.
//
// A game's own page holds that game and nothing else, and the collection is
// now a few hundred entries and several hundred kilobytes. Sending the whole
// thing back to change a status would be wasteful, and worse, it would let a
// page that loaded ten minutes ago overwrite everything edited since with its
// own stale copy. The merge happens on the server against what is stored now,
// so only the fields actually named are touched.

// Everything a client is allowed to change. Anything else in the body is
// dropped rather than trusted, so a stray field cannot rewrite an id or
// quietly introduce a property nothing else expects.
const EDITABLE: (keyof LibraryGame)[] = [
  'name',
  'status',
  'platforms',
  'genres',
  'rating',
  'poster',
  'customArt',
];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!requestHasLibraryAccess(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (req.method !== 'PATCH' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'PATCH, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const id = typeof req.body?.id === 'string' ? req.body.id : '';
  if (!id) return res.status(400).json({ error: 'Expected an id' });

  try {
    const data = await readLibrary();
    const index = data.games.findIndex((g) => g.id === id);
    if (index === -1) return res.status(404).json({ error: 'No such game' });

    if (req.method === 'DELETE') {
      const games = data.games.filter((g) => g.id !== id);
      // GOTY picks hold a game id, so a deleted game left behind a slot
      // pointing at a page that no longer exists, which answered 404. The
      // picks go with the game, and the ones below it close up.
      const goty: typeof data.goty = {};
      for (const [year, picks] of Object.entries(data.goty)) {
        const kept = picks
          .filter((p) => p.gameId !== id)
          .sort((a, b) => a.rank - b.rank)
          .map((p, i) => ({ ...p, rank: i + 1 }));
        if (kept.length > 0) goty[year] = kept;
      }
      await writeLibrary({ ...data, games, goty });
      return res.status(200).json({ ok: true });
    }

    const incoming = req.body?.patch ?? {};
    const patch: Partial<LibraryGame> = {};
    for (const key of EDITABLE) {
      if (key in incoming) (patch as Record<string, unknown>)[key] = incoming[key];
    }

    const games = [...data.games];
    games[index] = { ...games[index], ...patch };
    await writeLibrary({ ...data, games });

    return res.status(200).json({ game: games[index] });
  } catch (error) {
    console.error('Library entry update failed:', error);
    return res.status(500).json({ error: 'Could not save that change' });
  }
}
