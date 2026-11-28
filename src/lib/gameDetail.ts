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
  // Wide key art for the top of the page.
  heroImage: string | null;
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
    const response = await fetch(`https://api.rawg.io/api/games/${id}?key=${apiKey}`);
    if (!response.ok) return null;
    const data = await response.json();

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
        asString(data?.background_image_additional) ?? asString(data?.background_image) ?? null,
    };
  } catch {
    // The page still has everything the library itself knows.
    return null;
  }
}
