// Shared shapes for the books section of /library. Safe to import from client
// code: no secrets, no server-only dependencies.
//
// Books are deliberately thinner than games. There is no ranking, no platform
// model and no store detection to worry about, so an entry is close to what
// Open Library already hands back.

export type BookStatus = 'reading' | 'finished' | 'shelved' | 'dnf' | 'wishlist';

export interface BookStatusMeta {
  id: BookStatus;
  label: string;
  hint: string;
  color: string;
}

export const BOOK_STATUSES: BookStatusMeta[] = [
  { id: 'reading', label: 'READING', hint: 'Open on the nightstand', color: '#00a9fb' },
  { id: 'finished', label: 'FINISHED', hint: 'Read it cover to cover', color: '#4ade80' },
  { id: 'shelved', label: 'SHELVED', hint: 'Own it, have not started', color: '#8b98a9' },
  { id: 'dnf', label: 'GAVE UP', hint: 'Started and put it down', color: '#f87171' },
  { id: 'wishlist', label: 'WISHLIST', hint: 'Do not own it yet', color: '#22d3ee' },
];

export const BOOK_STATUS_BY_ID: Record<BookStatus, BookStatusMeta> = BOOK_STATUSES.reduce(
  (acc, s) => ({ ...acc, [s.id]: s }),
  {} as Record<BookStatus, BookStatusMeta>
);

// One printing of a book: what tells the copy on the shelf from the others.
export interface BookEdition {
  // Open Library edition id, e.g. OL7357422M.
  id: string;
  title: string;
  // Null where Open Library has no picture of it. The ISBN may still find one.
  coverId: number | null;
  publisher: string | null;
  year: number | null;
  format: string | null;
  // Null for English, which is what goes without saying here.
  language: string | null;
  pages: number | null;
  isbns: string[];
}

export interface SpineColors {
  base: string;
  edge: string;
  ink: string;
}

export interface LibraryBook {
  // Open Library work id without the path, e.g. OL893414W. The book rather
  // than the printing, so it stays the same when a different edition is chosen.
  id: string;
  title: string;
  authors: string[];
  // Year only. Open Library's full dates are inconsistent across editions and
  // nothing here needs the month.
  published: number | null;
  // Open Library cover id, which is what builds a cover URL. Null where the
  // book has no cover on file, which is common for older works.
  coverId: number | null;
  // Median page count across editions. Decides how thick the book looks on the
  // shelf, so it has a visible job beyond being a number on the page.
  pages: number | null;
  subjects?: string[];
  // Which shelf it stands on. Worked out from the subjects when the book is
  // added and kept on the record from then on, so moving a book by hand
  // sticks and a change to the rules below never reshuffles a shelf that
  // was already arranged.
  genre?: BookGenre;
  // Index into the bindings below, when the colour was chosen by hand.
  // Absent means the one its id lands on.
  binding?: number | null;
  // The printing that is actually owned, when one was picked.
  edition?: BookEdition | null;
  // Binding colours read off the cover in use. A binding chosen by hand
  // still wins over these.
  spine?: SpineColors | null;
  // A cover chosen over the one Open Library supplies: an uploaded image,
  // served from the art store.
  poster?: string | null;
  // Width over height of the cover in use, so it is never cropped.
  coverRatio?: number | null;
  customArt?: boolean;
  status: BookStatus;
  // Personal score out of 10, sharing the games' scale and colours.
  rating: number | null;
  addedAt: number;
}

export type BookCoverSize = 'S' | 'M' | 'L';

export function bookCoverUrl(
  coverId: number | null | undefined,
  size: BookCoverSize = 'M'
): string | null {
  if (coverId == null) return null;
  return `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg`;
}

// The thirteen digit form, whichever one was written down. Null for a 979
// number, which has no ten digit form and is looked up nowhere here.
export function isbn13Of(isbn: string): string | null {
  if (/^978\d{10}$/.test(isbn)) return isbn;
  if (!/^\d{9}[\dXx]$/.test(isbn)) return null;
  const digits = `978${isbn.slice(0, 9)}`;
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(digits[i]) * (i % 2 ? 3 : 1);
  return digits + ((10 - (sum % 10)) % 10);
}

const RETAIL_COVER = '/api/library/books/cover?isbn=';

// The cover a printing is sold with now, as opposed to the one on file.
export function retailCoverUrl(edition: BookEdition | null | undefined): string | null {
  for (const isbn of edition?.isbns ?? []) {
    const full = isbn13Of(isbn);
    if (full) return RETAIL_COVER + full;
  }
  return null;
}

export function isRetailCover(url: string | null | undefined): boolean {
  return Boolean(url && url.startsWith(RETAIL_COVER));
}

// The same cover at the size it is wanted: `small` for shelves and lists, `full`
// for the book's own page. An uploaded cover only comes in the one.
export function coverAt(url: string | null, size: 'small' | 'full'): string | null {
  if (!url) return null;
  if (isRetailCover(url)) return `${url}&size=${size}`;
  if (url.startsWith('https://covers.openlibrary.org/')) {
    return url.replace(/-[SML]\.jpg$/, size === 'full' ? '.jpg' : '-L.jpg');
  }
  return url;
}

// Open Library hands back work keys as paths. Only the id is stored, since it
// is also what goes in a URL.
export function workIdFromKey(key: unknown): string | null {
  if (typeof key !== 'string') return null;
  const match = key.match(/OL\d+W/);
  return match ? match[0] : null;
}

export function isValidWorkId(id: string): boolean {
  return /^OL\d{1,12}W$/.test(id);
}

// Cloth bindings rather than arbitrary hues. A hue wheel gives neon greens and
// baby pinks next to each other, which looks like a colour picker; these are
// the colours books are actually bound in, and any two of them sit together.
const BINDINGS: { base: string; edge: string; ink: string }[] = [
  { base: '#7c2d33', edge: '#4d1b1f', ink: '#f0d8c4' },
  { base: '#1f4d3f', edge: '#123027', ink: '#d9ecd8' },
  { base: '#223a63', edge: '#14233d', ink: '#d6e2f4' },
  { base: '#8a6a1f', edge: '#554112', ink: '#f6ecd0' },
  { base: '#3c4450', edge: '#242a32', ink: '#dfe5ec' },
  { base: '#4a2a58', edge: '#2c1836', ink: '#ead9f1' },
  { base: '#16534f', edge: '#0d3330', ink: '#d4eee9' },
  { base: '#7a3b1c', edge: '#4a2310', ink: '#f6dfcb' },
  { base: '#2b2b2b', edge: '#171717', ink: '#e0e0e0' },
  { base: '#4e5423', edge: '#2f3315', ink: '#edefd3' },
];

// Stable for a given book, so a shelf looks the same every time it is opened
// rather than reshuffling its colours on each render.
function hashOf(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export const BINDING_COUNT = BINDINGS.length;

export function bindingAt(index: number) {
  return BINDINGS[((index % BINDINGS.length) + BINDINGS.length) % BINDINGS.length];
}

type Bound = Pick<LibraryBook, 'id' | 'binding' | 'spine'>;

// Picked by hand, or matched to the cover, or failing both the one its id
// lands on.
export function bindingFor(book: Bound): SpineColors {
  if (typeof book.binding === 'number') return bindingAt(book.binding);
  if (book.spine) return book.spine;
  return BINDINGS[hashOf(book.id) % BINDINGS.length];
}

// Null when the spine is matched to the cover, which is none of the bindings.
export function bindingIndexFor(book: Bound): number | null {
  if (typeof book.binding === 'number') {
    return ((book.binding % BINDINGS.length) + BINDINGS.length) % BINDINGS.length;
  }
  if (book.spine) return null;
  return hashOf(book.id) % BINDINGS.length;
}

// The owned printing's own length where it is known, so the spine is as thick
// as that copy is.
export function pagesOf(book: Pick<LibraryBook, 'pages' | 'edition'>): number | null {
  return book.edition?.pages ?? book.pages;
}

export function editionLabel(edition: BookEdition): string {
  return (
    [edition.publisher, edition.year, edition.format, edition.language]
      .filter(Boolean)
      .join(' · ') || 'Edition unknown'
  );
}

// Page count is the only honest signal of thickness on offer, and it is the
// one thing that makes a shelf look like a shelf rather than a row of tiles.
export function spineWidthFor(pages: number | null | undefined): number {
  const count = typeof pages === 'number' && pages > 0 ? pages : 300;
  return Math.round(Math.min(58, Math.max(21, 18 + count / 14)));
}

// Height has no real signal behind it: a 900 page paperback is not taller than
// a 200 page one. It is varied anyway, deterministically, because a shelf of
// books all exactly level reads as a chart rather than a shelf.
export function bookHeightFor(id: string): number {
  return 184 + (hashOf(`h${id}`) % 5) * 9;
}

// The shape of a cover until its picture has been measured.
export const DEFAULT_COVER_RATIO = 2 / 3;

export function authorLine(authors: string[] | undefined): string {
  if (!authors || authors.length === 0) return 'AUTHOR UNKNOWN';
  if (authors.length <= 2) return authors.join(' & ');
  return `${authors[0]} +${authors.length - 1}`;
}

// Matches a typed query against a book the way the games list does: title
// first, then authors, so "herbert" finds Dune.
export function bookMatches(book: LibraryBook, query: string): boolean {
  const typed = query.trim().toLowerCase();
  if (!typed) return true;
  if (book.title.toLowerCase().includes(typed)) return true;
  return (book.authors ?? []).some((a) => a.toLowerCase().includes(typed));
}

// ---- Shelves ----

// What a shelf can be. Ordered as a room would be rather than
// alphabetically: the fiction together, then the rest, so a shelf does not
// move the day a book about ecology is added above the one about economics.
//
// Only the shelves with something on them are ever drawn, so a long list
// here costs nothing. It is long on purpose: a handful of broad shelves
// would put Piketty and Sagan side by side under "non-fiction", which is
// not a shelf, it is a shrug.
export const BOOK_GENRES = [
  'Science Fiction',
  'Fantasy',
  'Horror',
  'Crime & Mystery',
  'Thriller',
  'Romance',
  'Literary Fiction',
  'Classics',
  'Comics & Graphic Novels',
  'Poetry & Plays',
  'History',
  'Biography & Memoir',
  'Economics',
  'Business',
  'Politics & Society',
  'Philosophy',
  'Psychology',
  'Science',
  'Technology',
  'Nature & Environment',
  'Health & Fitness',
  'Travel',
  'Food & Drink',
  'Art & Design',
  'Religion & Spirituality',
  'Reference',
  'Unshelved',
] as const;

export type BookGenre = (typeof BOOK_GENRES)[number];

// Where anything unrecognised goes. Named for what it is rather than
// "Other", so it reads as a job to be done instead of a dustbin.
export const DEFAULT_GENRE: BookGenre = 'Unshelved';

// Open Library's subjects are a cataloguer's list, not a bookshop's: a
// single novel carries "Fiction", "Fiction in English", "New York Times
// reviewed", "Accessible book" and eighty more. None of them is a genre,
// but between them they say what the book is.
//
// Order is the whole design. Within a tier the first rule to match a given
// subject claims it, and the first rule listed wins a tie, so anything
// specific has to come before anything that overlaps it.
interface GenreRule {
  pattern: RegExp;
  genre: BookGenre;
  // Shelves a novel can stand on. Cataloguers tag fiction with what it is
  // about as readily as with what it is, so The Road carries "Voyages and
  // travels" and "Regression (Civilization)" and was shelved under History
  // next to actual history books. A book the catalogue insists is fiction
  // is only ever considered for one of these.
  fiction?: true;
  // True of the rules that only say "this is a novel". Kept apart from the
  // rest rather than merely listed last, because Open Library repeats the
  // generic terms far more often than the specific ones: Dune carries four
  // flavours of "Fiction" against three of "Science fiction", so counting
  // them together shelved it, Narnia and Neuromancer alike under Literary
  // Fiction. One specific match now outranks any number of generic ones.
  broad?: true;
}

const GENRE_RULES: GenreRule[] = [
  { pattern: /graphic novel|comic book|comics|manga/, genre: 'Comics & Graphic Novels', fiction: true },
  {
    pattern: /science fiction|sci-?fi|space opera|cyberpunk|dystopia|post-?apocalyptic|time travel|robots|aliens/,
    genre: 'Science Fiction',
    fiction: true,
  },
  {
    pattern: /\bfantasy\b|sword and sorcery|dragons|wizards|fairy tales|mythical|epic fantasy/,
    genre: 'Fantasy',
    fiction: true,
  },
  { pattern: /\bhorror\b|ghost stories|vampires|gothic fiction/, genre: 'Horror', fiction: true },
  {
    pattern: /detective|mystery fiction|crime fiction|murder|police procedural|noir/,
    genre: 'Crime & Mystery',
    fiction: true,
  },
  { pattern: /thriller|suspense|espionage/, genre: 'Thriller', fiction: true },
  { pattern: /romance fiction|love stories/, genre: 'Romance', fiction: true },
  { pattern: /poetry|poems|\bdrama\b|\bplays\b|shakespeare/, genre: 'Poetry & Plays', fiction: true },
  {
    pattern: /economics|economic|capitalism|macroeconom|microeconom|\bfinance\b|wealth of nations/,
    genre: 'Economics',
  },
  { pattern: /\bbusiness\b|management|entrepreneur|marketing|leadership|startup/, genre: 'Business' },
  {
    // "Civilization" is deliberately absent. It turns up as "Regression
    // (Civilization)" and "Manual for Civilization" on novels far more
    // often than it marks a history book.
    pattern: /\bhistory\b|historical|ancient|medieval|world war|\bempire\b/,
    genre: 'History',
  },
  {
    pattern: /biography|autobiograph|memoir|correspondence|diaries|personal narratives/,
    genre: 'Biography & Memoir',
  },
  {
    pattern: /politic|government|democracy|public policy|social science|sociology|race relations/,
    genre: 'Politics & Society',
  },
  { pattern: /philosoph|\bethics\b|metaphysics|\blogic\b|stoic/, genre: 'Philosophy' },
  { pattern: /psycholog|cognitive|behaviou?r|consciousness|mental health/, genre: 'Psychology' },
  {
    pattern: /computer|programming|software|engineering|artificial intelligence|internet|technolog/,
    genre: 'Technology',
  },
  {
    pattern: /physics|astronom|biology|chemistry|mathematic|evolution|genetics|\bscience\b|medicine|cosmolog/,
    genre: 'Science',
  },
  { pattern: /nature|ecolog|environment|climate|wildlife|gardening|animals/, genre: 'Nature & Environment' },
  { pattern: /cook|recipes|\bfood\b|\bwine\b|baking|cuisine/, genre: 'Food & Drink' },
  { pattern: /fitness|exercise|nutrition|\bdiet\b|yoga|running/, genre: 'Health & Fitness' },
  { pattern: /travel|voyages|guidebook|description and travel/, genre: 'Travel' },
  { pattern: /\bart\b|painting|photograph|architecture|\bdesign\b|typography|sculpture/, genre: 'Art & Design' },
  {
    pattern: /religio|christian|bible|islam|buddhis|spiritual|theolog|mytholog/,
    genre: 'Religion & Spirituality',
  },
  { pattern: /dictionar|encyclopedia|handbook|reference|almanac/, genre: 'Reference' },

  // Everything below here only says "this is a novel".
  { pattern: /classic|literature|literary/, genre: 'Classics', broad: true },
  { pattern: /fiction|novel|stories/, genre: 'Literary Fiction', broad: true },
];

// Genres in the order their rules are listed, which is how ties are settled:
// the earlier rule is the more specific one.
const RULE_ORDER: BookGenre[] = GENRE_RULES.reduce<BookGenre[]>((acc, rule) => {
  if (!acc.includes(rule.genre)) acc.push(rule.genre);
  return acc;
}, []);

const BROAD_GENRES: BookGenre[] = GENRE_RULES.filter((r) => r.broad).map((r) => r.genre);

const FICTION_GENRES: BookGenre[] = GENRE_RULES.filter((r) => r.fiction).map((r) => r.genre);

// How many subjects have to say "this is a novel" before the non-fiction
// shelves are taken off the table. Two is noise; a catalogue that says it
// three times over is telling you something.
const NOVEL_THRESHOLD = 3;

// Which shelf a book goes on when nobody has said.
//
// Every subject votes rather than the first one deciding. Open Library's
// lists are unordered, so letting subject one win put the same book on a
// different shelf depending on which edition had been catalogued more
// thoroughly.
export function inferGenre(subjects: string[] | undefined): BookGenre {
  if (!subjects || subjects.length === 0) return DEFAULT_GENRE;

  const votes = new Map<BookGenre, number>();

  for (const subject of subjects) {
    const value = subject.toLowerCase();
    for (const rule of GENRE_RULES) {
      if (!rule.pattern.test(value)) continue;
      // One subject speaks once, or "Science fiction, American" would vote
      // for Science Fiction and again for Literary Fiction.
      votes.set(rule.genre, (votes.get(rule.genre) ?? 0) + 1);
      break;
    }
  }

  if (votes.size === 0) return DEFAULT_GENRE;

  // Walked in rule order rather than in whatever order the subjects happened
  // to be listed, so a tie always falls the same way: to the earlier rule,
  // which is the more specific one.
  const winnerAmong = (allowed: BookGenre[]): BookGenre | null => {
    let best: BookGenre | null = null;
    let bestCount = 0;
    for (const genre of RULE_ORDER) {
      if (allowed.indexOf(genre) === -1) continue;
      const count = votes.get(genre) ?? 0;
      if (count > bestCount) {
        best = genre;
        bestCount = count;
      }
    }
    return best;
  };

  const novel =
    BROAD_GENRES.reduce((total, genre) => total + (votes.get(genre) ?? 0), 0) >= NOVEL_THRESHOLD;

  // A novel is considered for the fiction shelves first. Then any specific
  // shelf at all, which is what catches the non-fiction. Only if nothing
  // specific scored does "it is a novel" get to decide, and that is the
  // whole job of the broad rules.
  return (
    (novel ? winnerAmong(FICTION_GENRES) : null) ??
    winnerAmong(RULE_ORDER.filter((g) => BROAD_GENRES.indexOf(g) === -1)) ??
    winnerAmong(BROAD_GENRES) ??
    DEFAULT_GENRE
  );
}

// A book's shelf: what was chosen by hand, or failing that what its
// subjects suggest.
export function genreOf(book: LibraryBook): BookGenre {
  if (book.genre && (BOOK_GENRES as readonly string[]).includes(book.genre)) return book.genre;
  return inferGenre(book.subjects);
}
