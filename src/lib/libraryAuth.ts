import crypto from 'crypto';

// Same shape as the work page gate: an HMAC of a fixed phrase, kept in an
// HttpOnly cookie. Reuses SESSION_SECRET, and the distinct phrase below means a
// work cookie can never unlock the library or the other way round.

export const LIBRARY_COOKIE_NAME = 'library_access';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error('Missing SESSION_SECRET environment variable');
  }
  return secret;
}

export function createLibraryAccessToken(): string {
  return crypto.createHmac('sha256', getSessionSecret()).update('library-access-granted').digest('hex');
}

export function isValidLibraryAccessToken(token: string | undefined | null): boolean {
  if (!token) return false;

  const expected = createLibraryAccessToken();
  const provided = Buffer.from(token);
  const expectedBuf = Buffer.from(expected);

  return provided.length === expectedBuf.length && crypto.timingSafeEqual(provided, expectedBuf);
}

export function serializeLibraryCookie(token: string): string {
  const parts = [
    `${LIBRARY_COOKIE_NAME}=${token}`,
    'Path=/',
    `Max-Age=${MAX_AGE_SECONDS}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure');
  }
  return parts.join('; ');
}

// Every /api/library/* route calls this before doing anything. Without it the
// data would be readable and writable by anyone who found the endpoints, which
// would make the page's password meaningless.
export function requestHasLibraryAccess(req: { cookies: Partial<Record<string, string>> }): boolean {
  return isValidLibraryAccessToken(req.cookies[LIBRARY_COOKIE_NAME]);
}
