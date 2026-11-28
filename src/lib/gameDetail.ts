// Server only. The extra detail a single game's page shows, which is far more
// than the grid needs and so is fetched per page rather than stored.

export interface GameDetail {
  name: string;
  description: string | null;
  released: string | null;
  // Critic score out of 100. Null where nobody scored it.
  metacritic: number | null;
  // RAWG's own user score, out of 5.
  userRating: number | null;
  userRatingCount: number;
  // Average hours to finish, as reported by RAWG.
  //
  // This is where HowLongToBeat would go, and it is not here on purpose:
  // their search API answers 403 to anything without a token lifted from
  // their own JS bundle, which rotates. A scraper would break regularly and
  // is plainly not wanted. RAWG's figure is one number rather than HLTB's
  // three, but it arrives under a licence this project already has.
  playtimeHours: number | null;
  esrb: string | null;
  website: string | null;
  genres: string[];
  platforms: string[];
  studios: string[];
  // Wide key art for the top of the page, and how wide it actually is where
  // that is known, so the page can tell a 4K still from a 1280 one.
  heroImage: string | null;
  heroWidth: number;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function namesFrom(raw: any, key: string): string[] {
  const list = raw?.[key];
  if (!Array.isArray(list)) return [];
  const names: string[] = [];
  for (const entry of list) {
    const name = asString(entry?.platform?.name) ?? asString(entry?.name);
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

// RAWG's description is mostly plain text, but some entries carry HTML and a
// few carry a Spanish translation after an "Español" heading. Only the first
// language is kept, and any stray markup is stripped rather than rendered.
function cleanDescription(raw: unknown): string | null {
  const text = asString(raw);
  if (!text) return null;
  const withoutTags = text.replace(/<[^>]*>/g, '');
  const firstLanguage = withoutTags.split(/\n\s*Espa(?:ñ|n)ol\s*\n/i)[0];
  const trimmed = firstLanguage.replace(/\s+\n/g, '\n').trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function fetchGameDetail(id: string): Promise<GameDetail | null> {
  const apiKey = process.env.RAWG_API_KEY;
  if (!apiKey) return null;
  if (!/^\d+$/.test(id)) return null;

  try {
    // The screenshots endpoint is the only one that reports dimensions, and
    // they vary enormously: the best RAWG holds for Ocarina of Time is
    // 3840x2160, for The Witcher 3 it is 1280x720. Across a whole screen that
    // difference is the gap between crisp and obviously soft, so the largest
    // is picked rather than whatever background_image_additional happens to
    // be. Fetched alongside the game so it costs no extra wait.
    const [response, shotsRes] = await Promise.all([
      fetch(`https://api.rawg.io/api/games/${id}?key=${apiKey}`),
      fetch(`https://api.rawg.io/api/games/${id}/screenshots?key=${apiKey}`).catch(() => null),
    ]);
    if (!response.ok) return null;
    const data = await response.json();

    let bestShot: { url: string; width: number } | null = null;
    if (shotsRes && shotsRes.ok) {
      try {
        const shots = await shotsRes.json();
        for (const shot of shots?.results ?? []) {
          const url = asString(shot?.image);
          const width = typeof shot?.width === 'number' ? shot.width : 0;
          if (url && (!bestShot || width > bestShot.width)) bestShot = { url, width };
        }
      } catch {
        // The game's own fields are still there to fall back on.
      }
    }

    const name = asString(data?.name);
    if (!name) return null;

    const specific = namesFrom(data, 'platforms');

    return {
      name,
      description: cleanDescription(data?.description_raw ?? data?.description),
      released: asString(data?.released),
      metacritic: typeof data?.metacritic === 'number' ? data.metacritic : null,
      userRating: typeof data?.rating === 'number' && data.rating > 0 ? data.rating : null,
      userRatingCount: typeof data?.ratings_count === 'number' ? data.ratings_count : 0,
      playtimeHours: typeof data?.playtime === 'number' && data.playtime > 0 ? data.playtime : null,
      esrb: asString(data?.esrb_rating?.name),
      website: asString(data?.website),
      genres: namesFrom(data, 'genres'),
      platforms: specific.length > 0 ? specific : namesFrom(data, 'parent_platforms'),
      studios: Array.from(
        new Set([...namesFrom(data, 'developers'), ...namesFrom(data, 'publishers')])
      ),
      heroImage:
        bestShot?.url ??
        asString(data?.background_image_additional) ??
        asString(data?.background_image) ??
        null,
      heroWidth: bestShot?.width ?? 0,
    };
  } catch {
    // The page still has everything the library itself knows.
    return null;
  }
}
