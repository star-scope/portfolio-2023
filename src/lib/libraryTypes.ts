import type { LibraryBook } from './bookTypes';

// Shared shapes for the /library page. Safe to import from client code: no
// secrets, no server-only dependencies.
//
// The page is built around sections so more can be added later without
// reworking storage or auth. Games is the first one.

export type GameStatus =
  | 'playing'
  | 'completed'
  | 'hundred'
  | 'played'
  | 'backlog'
  | 'dropped'
  | 'wishlist';

export interface StatusMeta {
  id: GameStatus;
  label: string;
  // Shown under the label in the filter bar so the distinctions stay obvious.
  hint: string;
  color: string;
}

export const STATUSES: StatusMeta[] = [
  { id: 'playing', label: 'PLAYING', hint: 'In progress right now', color: '#00a9fb' },
  { id: 'completed', label: 'COMPLETED', hint: 'Finished the main story', color: '#4ade80' },
  { id: 'hundred', label: '100%', hint: 'Fully cleared or platinumed', color: '#fbbf24' },
  { id: 'played', label: 'PLAYED', hint: 'Put time in, never finished', color: '#a78bfa' },
  { id: 'backlog', label: 'BACKLOG', hint: 'Own it, have not started', color: '#8b98a9' },
  { id: 'dropped', label: 'DROPPED', hint: 'Started and gave up on', color: '#f87171' },
  { id: 'wishlist', label: 'WISHLIST', hint: 'Do not own it yet', color: '#22d3ee' },
];

export const STATUS_BY_ID: Record<GameStatus, StatusMeta> = STATUSES.reduce(
  (acc, s) => ({ ...acc, [s.id]: s }),
  {} as Record<GameStatus, StatusMeta>
);

// Where a game is owned, which is not the same as the platforms it exists on.
// A game can sit in more than one of these.
export const PLATFORM_GROUPS: { group: string; platforms: string[] }[] = [
  { group: 'PC', platforms: ['Steam', 'Epic Games', 'GOG', 'EA App', 'Ubisoft Connect', 'Battle.net', 'Xbox Game Pass', 'Itch.io'] },
  { group: 'PlayStation', platforms: ['PlayStation 5', 'PlayStation 4', 'PlayStation 3', 'PlayStation 2', 'PlayStation 1', 'PS Vita', 'PSP'] },
  { group: 'Xbox', platforms: ['Xbox Series X|S', 'Xbox One', 'Xbox 360', 'Xbox'] },
  { group: 'Nintendo', platforms: ['Switch 2', 'Switch', 'Wii U', 'Wii', '3DS', 'DS', 'GameCube', 'Nintendo 64', 'SNES', 'NES', 'Game Boy'] },
  { group: 'Other', platforms: ['Steam Deck', 'Meta Quest', 'PS VR2', 'iOS', 'Android', 'Mac', 'Emulated', 'Physical', 'Other'] },
];

export const ALL_PLATFORMS: string[] = PLATFORM_GROUPS.flatMap((g) => g.platforms);

// RAWG describes hardware and operating systems; the list above describes where
// a copy is actually owned. One RAWG entry can therefore open up several
// options, and names come straight from RAWG's /platforms endpoint.
const RAWG_TO_OWNABLE: Record<string, string[]> = {
  PC: ['Steam', 'Epic Games', 'GOG', 'EA App', 'Ubisoft Connect', 'Battle.net', 'Xbox Game Pass', 'Itch.io', 'Steam Deck'],
  Linux: ['Steam', 'GOG', 'Itch.io', 'Steam Deck'],
  macOS: ['Mac'],
  'Classic Macintosh': ['Mac'],
  'PlayStation 5': ['PlayStation 5'],
  'PlayStation 4': ['PlayStation 4'],
  'PlayStation 3': ['PlayStation 3'],
  'PlayStation 2': ['PlayStation 2'],
  PlayStation: ['PlayStation 1'],
  'PS Vita': ['PS Vita'],
  PSP: ['PSP'],
  'Xbox Series S/X': ['Xbox Series X|S', 'Xbox Game Pass'],
  'Xbox One': ['Xbox One', 'Xbox Game Pass'],
  'Xbox 360': ['Xbox 360'],
  Xbox: ['Xbox'],
  // RAWG has no Switch 2 entry yet, and the Switch 2 plays Switch games, so a
  // Switch release has to offer both or newer purchases could not be filed.
  'Nintendo Switch': ['Switch', 'Switch 2'],
  'Wii U': ['Wii U'],
  Wii: ['Wii'],
  'Nintendo 3DS': ['3DS'],
  'Nintendo DS': ['DS'],
  'Nintendo DSi': ['DS'],
  GameCube: ['GameCube'],
  'Nintendo 64': ['Nintendo 64'],
  SNES: ['SNES'],
  NES: ['NES'],
  'Game Boy': ['Game Boy'],
  'Game Boy Color': ['Game Boy'],
  'Game Boy Advance': ['Game Boy'],
  iOS: ['iOS'],
  Android: ['Android'],
};

// True of any game regardless of where it shipped, so they survive filtering.
const ALWAYS_OWNABLE = ['Emulated', 'Physical', 'Other'];

// RAWG's "PC" only says a game runs on PC, not where it is sold, which is why
// Steam was being offered for things that are not on Steam. Its separate stores
// list is the real answer, so these storefronts are gated on it.
const STORE_TO_OWNABLE: Record<string, string[]> = {
  Steam: ['Steam', 'Steam Deck'],
  'Epic Games': ['Epic Games'],
  GOG: ['GOG'],
  'itch.io': ['Itch.io'],
  'App Store': ['iOS'],
  'Google Play': ['Android'],
};

// Everything the stores list can speak for. Anything here that a game's stores
// do not mention gets removed once the stores are known.
const STORE_GATED = Array.from(new Set(Object.values(STORE_TO_OWNABLE).flat()));

// RAWG has no store entries for these, so there is no way to tell whether a
// given PC game is on them. They stay available whenever the game is on PC and
// are never auto-selected.
const UNDETECTABLE_PC = ['EA App', 'Ubisoft Connect', 'Battle.net', 'Xbox Game Pass'];

// Narrows the platform picker to places a game could actually be owned. Falls
// back to the full list when RAWG gave nothing, or when nothing it gave is
// recognised (an Atari or Amiga release, say), since showing everything is a
// far smaller problem than making a platform impossible to pick.
export function ownablePlatformsFor(
  available: string[] | undefined,
  stores?: string[] | undefined
): string[] {
  if (!available || available.length === 0) return ALL_PLATFORMS;

  const allowed = new Set<string>(ALWAYS_OWNABLE);
  let matched = false;
  for (const name of available) {
    const mapped = RAWG_TO_OWNABLE[name];
    if (!mapped) continue;
    matched = true;
    for (const platform of mapped) allowed.add(platform);
  }

  if (!matched) return ALL_PLATFORMS;

  // With the stores known, drop every storefront they can speak for that this
  // game is not actually sold on. Where they are unknown, which is common for
  // older records, the broader platform guess stands rather than wrongly
  // ruling storefronts out.
  if (stores && stores.length > 0) {
    const sold = new Set<string>();
    for (const store of stores) {
      for (const platform of STORE_TO_OWNABLE[store] ?? []) sold.add(platform);
    }
    for (const platform of STORE_GATED) {
      if (!sold.has(platform)) allowed.delete(platform);
    }
  }

  return ALL_PLATFORMS.filter((p) => allowed.has(p));
}

// Where a newly added game should be filed without being asked. Steam covers
// nearly everything bought on PC, but only when it is genuinely sold there.
export function defaultPlatformsFor(available?: string[], stores?: string[]): string[] {
  if (!stores || stores.length === 0) return [];
  return stores.includes('Steam') && ownablePlatformsFor(available, stores).includes('Steam')
    ? ['Steam']
    : [];
}

export { UNDETECTABLE_PC };

export interface LibraryGame {
  // RAWG id as a string, or a local id when added by hand.
  id: string;
  name: string;
  // YYYY-MM-DD from the games database, or null when unknown.
  released: string | null;
  cover: string | null;
  // Vertical box art where one exists, which currently means Steam's 600x900
  // library capsule. Falls back to the wide cover when there is none.
  poster?: string | null;
  status: GameStatus;
  // Storefronts and consoles this is owned on.
  platforms: string[];
  // Platform names as RAWG reports them, kept so the picker can be narrowed to
  // where the game actually exists. Empty for entries saved before this was
  // recorded, which simply means no filtering.
  availablePlatforms?: string[];
  // Storefronts RAWG says it is sold on, which is what decides whether Steam
  // and the rest are offered at all.
  stores?: string[];
  // Seeded from RAWG where the names line up, then whatever gets added by hand.
  genres?: string[];
  // Developers and publishers together, as RAWG names them. Absent on entries
  // saved before this was recorded; the backfill fills them in on next load.
  studios?: string[];
  // Critic score out of 100, as Metacritic has it. Null where nobody scored
  // it, undefined where it has not been looked up yet.
  metacritic?: number | null;
  // True when poster points at an image uploaded by hand rather than one
  // found automatically, which is what stops the backfill overwriting it.
  customArt?: boolean;
  // Personal score out of 10. Null means unrated.
  rating: number | null;
  // No longer edited anywhere, kept only so older records still parse.
  notes?: string;
  addedAt: number;
}

// RAWG serves whatever was uploaded, which runs to 3840x2160 and eight
// megabytes for a single cover. Its CDN will resize, but only to a fixed set of
// presets: anything else redirects to the original, so these are the sizes that
// actually exist rather than arbitrary numbers.
const COVER_SIZES = {
  thumb: 'resize/200/-',
  card: 'resize/420/-',
  large: 'resize/640/-',
  // A landscape source cropped into a portrait card is scaled to cover its
  // height, so it needs far more pixels than its on-screen width suggests.
  hero: 'resize/1280/-',
  // No transform at all, which is RAWG's original upload.
  //
  // 1280 is the largest preset they offer, and for a wide image in a tall
  // card it is not enough: covering a 2:3 box with 16:9 art uses only about
  // a third of its width, so a 1280px source contributes roughly 480 usable
  // pixels across -- under what a card needs on a high-density screen, which
  // is why the grid looked soft. The originals run to 1920 and cost about
  // 330KB against 190KB, paid only for cards actually scrolled into view.
  full: '',
} as const;

export type CoverSize = keyof typeof COVER_SIZES;

export function coverUrl(url: string | null | undefined, size: CoverSize = 'card'): string | null {
  if (!url) return null;
  // Only RAWG's own media host understands these, and an already transformed
  // URL must be left alone: chaining transforms redirects to the original.
  if (!url.includes('media.rawg.io/media/')) return url;
  if (/\/media\/(resize|crop)\//.test(url)) return url;
  const preset = COVER_SIZES[size];
  if (!preset) return url;
  return url.replace('/media/', `/media/${preset}/`);
}

// A personal score reads better as a scale than as one colour applied to every
// number: gold on a 3/10 says nothing, and gold everywhere means gold is worth
// nothing when it lands on something genuinely loved. Reserved for 8 and up.
export const RATING_TIERS: { min: number; max: number; color: string; label: string }[] = [
  { min: 8, max: 10, color: '#fbbf24', label: 'GREAT' },
  { min: 6, max: 7, color: '#4ade80', label: 'GOOD' },
  { min: 4, max: 5, color: '#fb923c', label: 'MIXED' },
  { min: 1, max: 3, color: '#f87171', label: 'POOR' },
];

const UNRATED_COLOR = '#5c5c5c';

export function ratingColor(rating: number | null | undefined): string {
  if (rating == null) return UNRATED_COLOR;
  return RATING_TIERS.find((t) => rating >= t.min && rating <= t.max)?.color ?? UNRATED_COLOR;
}

export function ratingLabel(rating: number | null | undefined): string | null {
  if (rating == null) return null;
  return RATING_TIERS.find((t) => rating >= t.min && rating <= t.max)?.label ?? null;
}

// RAWG's own nineteen, so whatever it reports for a game maps straight across
// and nothing is dropped on the way in, plus the ones worth filtering by that
// RAWG only keeps as tags or does not track at all.
export const GENRE_GROUPS: { group: string; genres: string[] }[] = [
  {
    group: 'Genre',
    genres: [
      'Action', 'Adventure', 'RPG', 'Shooter', 'Platformer', 'Puzzle', 'Strategy',
      'Simulation', 'Racing', 'Sports', 'Fighting', 'Arcade', 'Casual', 'Indie',
      'Massively Multiplayer', 'Family', 'Board Games', 'Card', 'Educational',
    ],
  },
  {
    group: 'Style',
    genres: [
      'Open World', 'Survival', 'Horror', 'Roguelike', 'Metroidvania', 'Soulslike',
      'Stealth', 'Sandbox', 'Rhythm', 'Visual Novel', 'Battle Royale',
    ],
  },
  {
    group: 'How you play it',
    genres: ['Co-op', 'Couch Co-op', 'Multiplayer', 'Competitive', 'VR', 'Comfy'],
  },
];

// A few of RAWG's genre names are a mouthful on a chip. The stored value has to
// stay exactly as RAWG writes it, since that is what games arrive tagged with
// and what is already saved against them, so only the label is swapped.
const GENRE_LABELS: Record<string, string> = {
  'Massively Multiplayer': 'MMO',
};

export function genreLabel(genre: string): string {
  return GENRE_LABELS[genre] ?? genre;
}

// How a series is typed versus how it is catalogued. Nobody searching their
// own shelf types "Grand Theft Auto", and "cs" should find Counter-Strike
// rather than the two games that happen to contain those letters.
//
// Only for narrowing the list already here: the search that reaches out to
// RAWG sends what was typed, because their index handles this itself.
//
// Several expansions per entry where the letters are genuinely ambiguous. "mk"
// is Mario Kart to one person and Mortal Kombat to another, and "ds" is both
// Dark Souls and a Nintendo handheld, so both are offered rather than guessed.
const SERIES_ALIASES: Record<string, string[]> = {
  gta: ['grand theft auto'],
  cs: ['counter-strike'],
  csgo: ['counter-strike global offensive'],
  cs2: ['counter-strike 2'],
  cod: ['call of duty'],
  bf: ['battlefield'],
  ac: ['assassins creed'],
  botw: ['breath of the wild'],
  totk: ['tears of the kingdom'],
  oot: ['ocarina of time'],
  mm: ['majoras mask'],
  tp: ['twilight princess'],
  ww: ['wind waker'],
  loz: ['the legend of zelda'],
  tlou: ['the last of us'],
  gow: ['god of war', 'gears of war'],
  rdr: ['red dead redemption'],
  mgs: ['metal gear solid'],
  re: ['resident evil'],
  ff: ['final fantasy'],
  tes: ['the elder scrolls'],
  es: ['the elder scrolls'],
  hl: ['half-life'],
  l4d: ['left 4 dead'],
  tf2: ['team fortress 2'],
  nfs: ['need for speed'],
  gt: ['gran turismo'],
  mk: ['mario kart', 'mortal kombat'],
  ds: ['dark souls', 'nintendo ds'],
  er: ['elden ring'],
  bg3: ['baldurs gate 3'],
  bg: ['baldurs gate'],
  dmc: ['devil may cry'],
  kotor: ['knights of the old republic'],
  sw: ['star wars'],
  lotr: ['the lord of the rings'],
  hp: ['harry potter'],
  wow: ['world of warcraft'],
  poe: ['path of exile'],
  dbd: ['dead by daylight'],
  pubg: ['playerunknowns battlegrounds'],
  civ: ['civilization'],
  hoi: ['hearts of iron'],
  eu4: ['europa universalis iv'],
  xcom: ['xcom'],
  ssb: ['super smash bros'],
  smb: ['super mario bros'],
  sm64: ['super mario 64'],
  tw3: ['the witcher 3'],
  witcher3: ['the witcher 3'],
  botw2: ['tears of the kingdom'],
  osrs: ['old school runescape'],
  ark: ['ark survival'],
  atlas: ['atlas'],
  sot: ['sea of thieves'],
  r6: ['rainbow six'],
  rs6: ['rainbow six'],
  tarkov: ['escape from tarkov'],
  kcd: ['kingdom come deliverance'],
  sh: ['silent hill'],
  ac6: ['armored core vi'],
  ffvii: ['final fantasy vii'],
  ff7: ['final fantasy vii'],
};

// Punctuation is the first casualty of typing quickly, and the catalogue is
// full of it: Half-Life, Marvel's Spider-Man, Tom Clancy's. Both sides are
// flattened to letters and digits so none of it has to be reproduced.
export function collapseForSearch(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

// What a typed query should be tested against: the query itself, plus the
// series any acronym stands for.
export function searchTermsFor(query: string): string[] {
  const typed = collapseForSearch(query);
  if (!typed) return [];
  const expansions = SERIES_ALIASES[typed] ?? [];
  return [typed, ...expansions.map(collapseForSearch)].filter(Boolean);
}

export function matchesSearch(name: string, query: string): boolean {
  const typed = collapseForSearch(query);
  if (!typed) return true;

  const haystack = collapseForSearch(name);

  // What the acronym stands for, matched anywhere: these are whole series
  // names, long enough that a loose match is still the right game.
  const expansions = SERIES_ALIASES[typed] ?? [];
  if (expansions.some((series) => haystack.includes(collapseForSearch(series)))) return true;

  // The letters as typed. Two or three of them land inside ordinary words all
  // over a library — "cs" is in Classics, "cod" in CrossCode, "ds" in
  // Borderlands, Wildlands and Legends — which buries the games actually
  // being looked for. Short queries therefore have to begin a word, so "ds"
  // finds Mario Kart DS and leaves Borderlands alone. Longer ones are
  // deliberate enough to match anywhere.
  if (typed.length <= 3) {
    return name
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .some((word) => word.startsWith(typed));
  }

  return haystack.includes(typed);
}

export const ALL_GENRES: string[] = GENRE_GROUPS.flatMap((g) => g.genres);

export interface GotyPick {
  // 1 through 5, 1 being game of the year.
  rank: number;
  gameId: string;
  name: string;
  cover: string | null;
  // Which platform it is being credited on, when more than one was possible.
  platform?: string | null;
  availablePlatforms?: string[];
}

// Year as a string key, because JSON object keys are strings anyway.
export type GotyByYear = Record<string, GotyPick[]>;

export const GOTY_FIRST_YEAR = 2000;
export const GOTY_SLOTS = 5;

export const RANK_STYLES: Record<number, { label: string; color: string; glow: string }> = {
  1: { label: '#1', color: '#ffd700', glow: 'rgba(255, 215, 0, 0.35)' },
  2: { label: '#2', color: '#d8d8d8', glow: 'rgba(216, 216, 216, 0.28)' },
  3: { label: '#3', color: '#cd7f32', glow: 'rgba(205, 127, 50, 0.3)' },
  4: { label: '#4', color: '#7aa2f7', glow: 'rgba(122, 162, 247, 0.28)' },
  5: { label: '#5', color: '#9d7cd8', glow: 'rgba(157, 124, 216, 0.28)' },
};

export function gotyYears(): number[] {
  const years: number[] = [];
  for (let y = new Date().getFullYear(); y >= GOTY_FIRST_YEAR; y -= 1) years.push(y);
  return years;
}

export interface LibraryData {
  games: LibraryGame[];
  goty: GotyByYear;
  // Added after the games were. Optional on the way in so a record written
  // before books existed still parses; storage fills it with an empty list.
  books: LibraryBook[];
}

export const EMPTY_LIBRARY: LibraryData = { games: [], goty: {}, books: [] };
