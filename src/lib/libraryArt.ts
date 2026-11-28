import fs from 'fs';
import path from 'path';
import { Redis } from '@upstash/redis';

// Server only. Custom cover art, kept one image per key.
//
// Deliberately not part of the library document. That document is read and
// rewritten on every edit, and a handful of images inlined into it would push
// a single value into the megabytes, which is both slow to save on every
// keystroke and close to the request limit the store will accept. A bad save
// there loses the whole collection, so the images live beside it instead.

const KEY_PREFIX = 'library:art:';
const DEV_DIR = path.join(process.cwd(), '.library-art');

// 2:3, the shape of the cards, and the same size Steam publishes its own
// library capsules at. Larger gains nothing on screen and costs on every load.
export const ART_WIDTH = 600;
export const ART_HEIGHT = 900;

// Generous for a 600x900 JPEG, which lands around 80KB. Anything far above
// this is a full-resolution photograph that was never resized.
export const MAX_ART_BYTES = 600 * 1024;

function redisConfigured(): boolean {
  return Boolean(
    (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
      (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN)
  );
}

function usingDevDir(): boolean {
  return !redisConfigured() && process.env.NODE_ENV !== 'production';
}

let client: Redis | null = null;

function getRedis(): Redis {
  if (!client) {
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error('Missing KV_REST_API_URL / KV_REST_API_TOKEN');
    client = new Redis({ url, token });
  }
  return client;
}

function devPath(id: string): string {
  return path.join(DEV_DIR, `${id}.jpg`);
}

// Ids come from the URL, so they decide a filename and a storage key, and
// only these two shapes are ever valid: a RAWG game id, which is digits, and
// an Open Library work id, which is OL, digits and a W. Both are safe as a
// filename and neither can reach anything else. They cannot collide with
// each other either, so one key space holds both.
export function isValidArtId(id: string): boolean {
  return /^(\d{1,12}|OL\d{1,10}W)$/.test(id);
}

export async function readArt(id: string): Promise<Buffer | null> {
  if (!isValidArtId(id)) return null;

  if (usingDevDir()) {
    try {
      return fs.readFileSync(devPath(id));
    } catch {
      return null;
    }
  }

  const stored = await getRedis().get<string>(`${KEY_PREFIX}${id}`);
  if (typeof stored !== 'string' || stored.length === 0) return null;
  return Buffer.from(stored, 'base64');
}

export async function writeArt(id: string, image: Buffer): Promise<void> {
  if (!isValidArtId(id)) throw new Error('Bad id');

  if (usingDevDir()) {
    fs.mkdirSync(DEV_DIR, { recursive: true });
    fs.writeFileSync(devPath(id), image);
    return;
  }

  await getRedis().set(`${KEY_PREFIX}${id}`, image.toString('base64'));
}

export async function deleteArt(id: string): Promise<void> {
  if (!isValidArtId(id)) return;

  if (usingDevDir()) {
    try {
      fs.unlinkSync(devPath(id));
    } catch {
      // Already gone is the outcome that was wanted.
    }
    return;
  }

  await getRedis().del(`${KEY_PREFIX}${id}`);
}
