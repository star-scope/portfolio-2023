import fs from 'fs';
import path from 'path';
import { Redis } from '@upstash/redis';
import { EMPTY_LIBRARY, type LibraryData } from './libraryTypes';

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
  };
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
