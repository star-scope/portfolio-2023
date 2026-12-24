import { Redis } from '@upstash/redis';

const TOKEN_KEY = 'instagram:access_token';

function getRedisUrl(): string {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  if (!url) {
    throw new Error('Missing KV_REST_API_URL (or UPSTASH_REDIS_REST_URL) environment variable');
  }
  return url;
}

function getRedisToken(): string {
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!token) {
    throw new Error('Missing KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_TOKEN) environment variable');
  }
  return token;
}

// Built on first use, not at import time: constructing this at module scope made a
// missing env var throw during import, which crashed every /api/instagram/* route
// with an HTML 500 before its own try/catch could return a useful JSON error.
let redisClient: Redis | null = null;

function getRedis(): Redis {
  if (!redisClient) {
    redisClient = new Redis({ url: getRedisUrl(), token: getRedisToken() });
  }
  return redisClient;
}

export interface InstagramMedia {
  id: string;
  media_type: string;
  media_url: string;
  permalink: string;
}

export function getRedirectUri(): string {
  const uri = process.env.INSTAGRAM_REDIRECT_URI;
  if (!uri) {
    throw new Error('Missing INSTAGRAM_REDIRECT_URI environment variable');
  }
  return uri;
}

export async function getStoredAccessToken(): Promise<string | null> {
  return getRedis().get<string>(TOKEN_KEY);
}

export async function setStoredAccessToken(token: string): Promise<void> {
  await getRedis().set(TOKEN_KEY, token);
}

// The one Instagram account allowed to feed /photography. Without this check, anyone who
// signed in through /api/instagram/authorize would have their token saved in place of ours.
// Stored as {"id": "..."} rather than a bare string: the Redis client turns a stored
// all-digit string back into a number, and Instagram ids are too long for that to be exact.
const OWNER_KEY = 'instagram:owner_user_id';

interface InstagramAccount {
  id: string;
  user_id?: string;
}

export async function fetchInstagramAccount(token: string): Promise<InstagramAccount> {
  const params = new URLSearchParams({ fields: 'id,user_id', access_token: token });
  const response = await fetch(`https://graph.instagram.com/me?${params}`);

  if (!response.ok) {
    throw new Error(`Failed to look up the Instagram account: ${await response.text()}`);
  }

  const data = await response.json();
  return { id: String(data.id), user_id: data.user_id != null ? String(data.user_id) : undefined };
}

function accountKey(account: InstagramAccount): string {
  return account.user_id ?? account.id;
}

function sameAccount(allowedId: string, account: InstagramAccount): boolean {
  return allowedId === account.id || allowedId === account.user_id;
}

// Remembers which account the saved token belongs to, so the owner stays known even if the
// token itself later expires. Safe to call repeatedly; it only writes the first time.
export async function rememberOwnerFromToken(token: string): Promise<string> {
  const ownerId = accountKey(await fetchInstagramAccount(token));
  await getRedis().set(OWNER_KEY, { id: ownerId }, { nx: true });
  return ownerId;
}

// Who may connect, in order: INSTAGRAM_ALLOWED_USER_ID if set, the owner remembered in
// Redis, or the account behind the token that is saved right now. Null means none of
// those is available, and the caller should refuse rather than guess.
async function getAllowedOwnerId(): Promise<string | null> {
  const fromEnv = process.env.INSTAGRAM_ALLOWED_USER_ID?.trim();
  if (fromEnv) {
    return fromEnv;
  }

  const remembered = await getRedis().get<{ id?: string }>(OWNER_KEY);
  if (remembered?.id) {
    return remembered.id;
  }

  const currentToken = await getStoredAccessToken();
  if (!currentToken) {
    return null;
  }

  try {
    return await rememberOwnerFromToken(currentToken);
  } catch {
    return null;
  }
}

export type ConnectResult = 'saved' | 'wrong-account' | 'owner-unknown';

// Saves a newly authorized token only when it belongs to the site owner's account.
// Any other account is turned away and the saved token is left exactly as it was.
export async function saveTokenIfOwner(token: string): Promise<ConnectResult> {
  const allowedId = await getAllowedOwnerId();
  if (!allowedId) {
    return 'owner-unknown';
  }

  const account = await fetchInstagramAccount(token);
  if (!sameAccount(allowedId, account)) {
    return 'wrong-account';
  }

  await setStoredAccessToken(token);
  await getRedis().set(OWNER_KEY, { id: allowedId }, { nx: true });
  return 'saved';
}

export async function exchangeCodeForShortLivedToken(code: string): Promise<string> {
  const appId = process.env.INSTAGRAM_APP_ID;
  const appSecret = process.env.INSTAGRAM_APP_SECRET;
  if (!appId || !appSecret) {
    throw new Error('Missing INSTAGRAM_APP_ID or INSTAGRAM_APP_SECRET environment variable');
  }

  const body = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    grant_type: 'authorization_code',
    redirect_uri: getRedirectUri(),
    code,
  });

  const response = await fetch('https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    body,
  });

  if (!response.ok) {
    throw new Error(`Failed to exchange code for short-lived token: ${await response.text()}`);
  }

  const data = await response.json();
  return data.access_token;
}

export async function exchangeForLongLivedToken(shortLivedToken: string): Promise<string> {
  const appSecret = process.env.INSTAGRAM_APP_SECRET;
  if (!appSecret) {
    throw new Error('Missing INSTAGRAM_APP_SECRET environment variable');
  }

  const params = new URLSearchParams({
    grant_type: 'ig_exchange_token',
    client_secret: appSecret,
    access_token: shortLivedToken,
  });

  const response = await fetch(`https://graph.instagram.com/access_token?${params}`);

  if (!response.ok) {
    throw new Error(`Failed to exchange for long-lived token: ${await response.text()}`);
  }

  const data = await response.json();
  return data.access_token;
}

export async function refreshLongLivedToken(currentToken: string): Promise<string> {
  const params = new URLSearchParams({
    grant_type: 'ig_refresh_token',
    access_token: currentToken,
  });

  const response = await fetch(`https://graph.instagram.com/refresh_access_token?${params}`);

  if (!response.ok) {
    throw new Error(`Failed to refresh long-lived token: ${await response.text()}`);
  }

  const data = await response.json();
  return data.access_token;
}

export interface InstagramMediaPage {
  media: InstagramMedia[];
  nextCursor: string | null;
}

export async function fetchInstagramMedia(
  token: string,
  { after, limit = 50 }: { after?: string; limit?: number } = {}
): Promise<InstagramMediaPage> {
  const params = new URLSearchParams({
    fields: 'id,media_type,media_url,permalink',
    limit: String(limit),
    access_token: token,
  });
  if (after) {
    params.set('after', after);
  }

  const response = await fetch(`https://graph.instagram.com/me/media?${params}`);

  if (!response.ok) {
    throw new Error(`Failed to fetch Instagram media: ${await response.text()}`);
  }

  const data = await response.json();
  const media = (data.data as InstagramMedia[]).filter((item) => item.media_type === 'IMAGE');
  // cursors.after is present even on the final page, so it can't signal "more to come" on
  // its own. paging.next is what actually disappears at the end of the feed.
  const nextCursor: string | null = data.paging?.next ? data.paging?.cursors?.after ?? null : null;

  return { media, nextCursor };
}
