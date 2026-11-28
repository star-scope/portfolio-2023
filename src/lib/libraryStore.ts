import fs from 'fs';
import path from 'path';
import { Redis } from '@upstash/redis';
import { EMPTY_LIBRARY, type LibraryData } from './libraryTypes';
import seed from '../data/librarySeed.json';

// Server only. Never import this from a component.
//
// Production keeps the library in the Upstash Redis this project already uses.
// Local development usually has no KV credentials in .env.local, so rather than
// failing there, it falls back to a JSON file at the repo root. That keeps
// localhost usable without handing dev machines production credentials.

const REDIS_KEY = 'library:data';
const DEV_FILE = path.join(process.cwd(), '.library-dev.json');

function redisConfigured(): boolean {
  return Boolean(
    (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
      (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN)
  );
}

// The file fallback is a development convenience and must never stand in for a
// misconfigured production deployment, where silently writing to a container's
// disk would look like it worked and then vanish on the next deploy.
function usingDevFile(): boolean {
  return !redisConfigured() && process.env.NODE_ENV !== 'production';
}

let redisClient: Redis | null = null;

function getRedis(): Redis {
  if (!redisClient) {
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) {
      throw new Error('Missing KV_REST_API_URL / KV_REST_API_TOKEN environment variables');
    }
    redisClient = new Redis({ url, token });
  }
  return redisClient;
}

// Anything coming back from storage is treated as untrusted shape: a hand-edited
// dev file or an older record should degrade to empty rather than crash a page.
function normalize(raw: unknown): LibraryData {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_LIBRARY };
  const value = raw as Partial<LibraryData>;
  return {
    games: Array.isArray(value.games) ? value.games : [],
    goty: value.goty && typeof value.goty === 'object' ? value.goty : {},
    // Absent on every record written before the books section existed, which
    // is most of them. An empty list is the right reading of "no books yet".
    books: Array.isArray(value.books) ? value.books : [],
  };
}

// Carries the local library to production on a deploy.
//
// src/data/librarySeed.json is a snapshot of the dev file, written by
// `npm run library:snapshot` and committed. On a store that has never held a
// library it is planted, so a fresh deployment comes up with the real
// collection rather than an empty page.
//
// The write is conditional on the key not existing (nx), which Redis settles
// atomically. That is what makes this safe to leave in place: once production
// has a library of its own, a stale snapshot from someone's laptop can never
// overwrite it, and two requests arriving at once cannot both seed.
async function seedIfAbsent(): Promise<LibraryData | null> {
  const payload = normalize(seed);
  if (
    payload.games.length === 0 &&
    payload.books.length === 0 &&
    Object.keys(payload.goty).length === 0
  ) {
    return null;
  }

  const created = await getRedis().set(REDIS_KEY, payload, { nx: true });
  if (!created) return null;

  console.log(
    `[library] seeded an empty store with ${payload.games.length} games from librarySeed.json`
  );
  return payload;
}

export async function readLibrary(): Promise<LibraryData> {
  if (usingDevFile()) {
    try {
      return normalize(JSON.parse(fs.readFileSync(DEV_FILE, 'utf8')));
    } catch {
      // Missing or unreadable file just means nothing has been saved yet.
      return { ...EMPTY_LIBRARY };
    }
  }

  const stored = await getRedis().get<LibraryData>(REDIS_KEY);
  // A missing key is the only thing that invites a seed. An empty library that
  // was saved on purpose is a real state, and refilling it would be a bug.
  if (stored === null || stored === undefined) {
    const seeded = await seedIfAbsent();
    if (seeded) return seeded;
  }

  return normalize(stored);
}

export async function writeLibrary(data: LibraryData): Promise<void> {
  const payload = normalize(data);

  if (usingDevFile()) {
    fs.writeFileSync(DEV_FILE, JSON.stringify(payload, null, 2), 'utf8');
    return;
  }

  await getRedis().set(REDIS_KEY, payload);
}

export function storageMode(): 'redis' | 'dev-file' {
  return usingDevFile() ? 'dev-file' : 'redis';
}
