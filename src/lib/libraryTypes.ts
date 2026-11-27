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

export interface LibraryGame {
  // RAWG id as a string, or a local id when added by hand.
  id: string;
  name: string;
  // YYYY-MM-DD from the games database, or null when unknown.
  released: string | null;
  cover: string | null;
  status: GameStatus;
  // Storefronts and consoles this is owned on.
  platforms: string[];
  // Personal score out of 10. Null means unrated.
  rating: number | null;
  notes: string;
  addedAt: number;
}

export interface GotyPick {
  // 1 through 5, 1 being game of the year.
  rank: number;
  gameId: string;
  name: string;
  cover: string | null;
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
}

export const EMPTY_LIBRARY: LibraryData = { games: [], goty: {} };
