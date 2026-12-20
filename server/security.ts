import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../src/schemas/domain.ts';

/**
 * Server-side security utilities:
 * - Salted scrypt password hashing + constant-time verification
 * - Short-lived CSPRNG session tokens with sliding idle timeout & shared-computer mode
 * - Short-lived MFA challenge tokens for mandatory staff TOTP verification
 * - Logout-everywhere session revocation
 * - Exponential-backoff login rate limiter with lockout
 * - Strict CSP (zero third-party font/CDN hosts) + HTTPS-conditional HSTS
 */

export const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours hard cap
export const SESSION_IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 min idle timeout
export const SHARED_IDLE_TIMEOUT_MS = 5 * 60 * 1000; // 5 min on shared devices
export const MFA_CHALLENGE_TTL_MS = 3 * 60 * 1000; // 3 min TOTP step window

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = 16384;

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_COST,
    r: 8,
    p: 1,
  });
  return `scrypt$${SCRYPT_COST}$${salt}$${derived.toString('hex')}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') return false;
  const cost = Number(parts[1]);
  const salt = parts[2];
  const expectedHex = parts[3];
  if (!Number.isFinite(cost) || !salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, {
      N: cost,
      r: 8,
      p: 1,
    });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface ServerSession {
  readonly tokenHash: string;
  readonly userId: string;
  readonly schoolId: string;
  readonly role: UserRole;
  readonly sharedComputer: boolean;
  readonly idleTimeoutMs: number;
  readonly createdAt: number;
  lastActiveAt: number;
  readonly expiresAt: number;
}

interface MfaChallenge {
  readonly userId: string;
  readonly schoolId: string;
  readonly sharedComputer: boolean;
  readonly expiresAt: number;
  attempts: number;
}

const sessions = new Map<string, ServerSession>();
const mfaChallenges = new Map<string, MfaChallenge>();

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createSession(
  userId: string,
  schoolId: string,
  role: UserRole,
  options?: { sharedComputer?: boolean; now?: number },
): { rawToken: string; session: ServerSession } {
  const now = options?.now ?? Date.now();
  const sharedComputer = Boolean(options?.sharedComputer);
  const idleTimeoutMs = sharedComputer
    ? SHARED_IDLE_TIMEOUT_MS
    : SESSION_IDLE_TIMEOUT_MS;
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const session: ServerSession = {
    tokenHash,
    userId,
    schoolId,
    role,
    sharedComputer,
    idleTimeoutMs,
    createdAt: now,
    lastActiveAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  sessions.set(tokenHash, session);
  return { rawToken, session };
}

export function resolveSession(
  rawToken: string | undefined,
  now = Date.now(),
): ServerSession | null {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const session = sessions.get(tokenHash);
  if (!session) return null;

  if (now > session.expiresAt || now - session.lastActiveAt > session.idleTimeoutMs) {
    sessions.delete(tokenHash);
    return null;
  }
  session.lastActiveAt = now;
  return session;
}

export function revokeSession(rawToken: string | undefined): void {
  if (!rawToken) return;
  sessions.delete(hashToken(rawToken));
}

export function revokeAllUserSessions(userId: string): number {
  let removed = 0;
  for (const [key, session] of sessions.entries()) {
    if (session.userId === userId) {
      sessions.delete(key);
      removed += 1;
    }
  }
  return removed;
}

export function revokeOtherUserSessions(
  userId: string,
  keepRawToken: string | undefined,
): number {
  const keepHash = keepRawToken ? hashToken(keepRawToken) : null;
  let removed = 0;
  for (const [key, session] of sessions.entries()) {
    if (session.userId === userId && key !== keepHash) {
      sessions.delete(key);
      removed += 1;
    }
  }
  return removed;
}

const MAX_MFA_CHALLENGE_ATTEMPTS = 5;

export function createMfaChallenge(
  userId: string,
  schoolId: string,
  sharedComputer = false,
  now = Date.now(),
): string {
  const raw = crypto.randomBytes(24).toString('base64url');
  mfaChallenges.set(hashToken(raw), {
    userId,
    schoolId,
    sharedComputer,
    expiresAt: now + MFA_CHALLENGE_TTL_MS,
    attempts: 0,
  });
  return raw;
}

export function consumeMfaChallenge(
  raw: string,
  now = Date.now(),
): MfaChallenge | null {
  const key = hashToken(raw);
  const entry = mfaChallenges.get(key);
  if (!entry) return null;
  if (now > entry.expiresAt || entry.attempts >= MAX_MFA_CHALLENGE_ATTEMPTS) {
    mfaChallenges.delete(key);
    return null;
  }
  return entry;
}

export function recordMfaChallengeFailure(raw: string): boolean {
  const key = hashToken(raw);
  const entry = mfaChallenges.get(key);
  if (!entry) return true;
  entry.attempts += 1;
  if (entry.attempts >= MAX_MFA_CHALLENGE_ATTEMPTS) {
    mfaChallenges.delete(key);
    return true;
  }
  return false;
}

export function deleteMfaChallenge(raw: string): void {
  mfaChallenges.delete(hashToken(raw));
}

export function extractBearerToken(req: Request): string | undefined {
  const header = req.header('authorization');
  if (!header) return undefined;
  const match = /^Bearer\s+([A-Za-z0-9\-._~+/]+=*)$/i.exec(header.trim());
  return match?.[1];
}

// --- Exponential-backoff rate limiter for authentication attempts ---
interface AttemptEntry {
  failures: number;
  lockedUntil: number;
  lastAttempt: number;
}

const loginAttempts = new Map<string, AttemptEntry>();
const MAX_FREE_FAILURES = 4;
const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 60_000;
const WINDOW_RESET_MS = 10 * 60 * 1000;

export function makeRateLimitKey(
  ip: string,
  scope: 'student' | 'staff' | 'mfa',
  identifier: string,
): string {
  return `${ip}::${scope}::${identifier.trim().toLowerCase()}`;
}

export function checkLoginRateLimit(
  key: string,
  now = Date.now(),
): { allowed: boolean; retryAfterMs: number } {
  const entry = loginAttempts.get(key);
  if (!entry) return { allowed: true, retryAfterMs: 0 };
  if (now - entry.lastAttempt > WINDOW_RESET_MS) {
    loginAttempts.delete(key);
    return { allowed: true, retryAfterMs: 0 };
  }
  if (now < entry.lockedUntil) {
    return { allowed: false, retryAfterMs: entry.lockedUntil - now };
  }
  return { allowed: true, retryAfterMs: 0 };
}

export function recordLoginFailure(key: string, now = Date.now()): void {
  const entry = loginAttempts.get(key) ?? {
    failures: 0,
    lockedUntil: 0,
    lastAttempt: now,
  };
  entry.failures += 1;
  entry.lastAttempt = now;
  if (entry.failures > MAX_FREE_FAILURES) {
    const exponent = Math.min(8, entry.failures - MAX_FREE_FAILURES - 1);
    const delay = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, exponent));
    entry.lockedUntil = now + delay;
  }
  loginAttempts.set(key, entry);
}

export function clearLoginFailures(key: string): void {
  loginAttempts.delete(key);
}

export function clearAllSessionsForTest(): void {
  sessions.clear();
  mfaChallenges.clear();
  loginAttempts.clear();
}

export function applySecurityHeaders(req: Request, res: Response, next: NextFunction): void {
  const isProd = process.env.NODE_ENV === 'production';
  const forwardedProto = req.header('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const isHttps = req.secure || forwardedProto === 'https';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=()',
  );
  if (isProd && isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Strict self-hosted CSP: zero third-party font/CDN hosts; production bans unsafe-inline scripts.
  const scriptSrc = isProd
    ? "script-src 'self' 'wasm-unsafe-eval' blob:"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:";
  const styleSrc = isProd
    ? "style-src 'self'"
    : "style-src 'self' 'unsafe-inline'";

  // Allow AI Studio share-link / Cloud Run preview frames by default; standalone deployments can opt into 'none'.
  const frameAncestors =
    isProd && process.env.STRICT_FRAME_ANCESTORS === 'true'
      ? "frame-ancestors 'none'"
      : "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.run.app";

  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      scriptSrc,
      styleSrc,
      "font-src 'self' data:",
      "img-src 'self' data: blob:",
      "connect-src 'self' ws: wss:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'",
      frameAncestors,
    ].join('; '),
  );
  next();
}
