import { createHash, createHmac, randomBytes } from 'node:crypto';
import {
  and,
  authLoginRateLimits,
  authRefreshTokens,
  bootstrapSystem,
  eq,
  gt,
  isNull,
  lt,
  sql,
  users,
  verifyPassword,
  withSystemTx,
  type DbConnectionHandle,
  type DbTx,
} from '@hanyym/db';
import {
  DomainError,
  type Role,
  type SessionScope,
  UnauthorizedError,
} from '@hanyym/domain';
import { jwtVerify, SignJWT } from 'jose';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import { readJwtSecret, readJwtSecretString } from '@/lib/auth-secret';

export const ACCESS_COOKIE = 'hanyym_access';
export const REFRESH_COOKIE = 'hanyym_refresh';

const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60;

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 5;
const MAX_IP_LOGIN_ATTEMPTS = 30;

// Hash Argon2id dummy dengan parameter sama seperti password asli; dipakai
// saat email tidak ditemukan agar waktu respons tidak membocorkan keberadaan akun.
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$E0j1YGZoSnMcPQSr2W6DHA$f55H/VAIrU3TSUQYoEMjeztmBkVh1ykgIQn9OptC62U';

function normalizeIp(ipAddress: string): string {
  const trimmed = ipAddress.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 100) : 'unknown';
}

function loginBucketHash(kind: 'email' | 'ip', value: string): string {
  return createHmac('sha256', readJwtSecretString())
    .update(`${kind}:${value}`)
    .digest('hex');
}

async function incrementLoginBucket(
  tx: DbTx,
  keyHash: string,
  limit: number,
  now: Date,
): Promise<number> {
  const cutoff = new Date(now.getTime() - RATE_WINDOW_MS);
  const cutoffIso = cutoff.toISOString();
  const nowIso = now.toISOString();
  const [row] = await tx
    .insert(authLoginRateLimits)
    .values({
      keyHash,
      attemptCount: 1,
      windowStartedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: authLoginRateLimits.keyHash,
      set: {
        attemptCount: sql`
          CASE
            WHEN ${authLoginRateLimits.windowStartedAt} <= ${cutoffIso}::timestamptz THEN 1
            ELSE LEAST(${authLoginRateLimits.attemptCount} + 1, ${limit + 1})
          END
        `,
        windowStartedAt: sql`
          CASE
            WHEN ${authLoginRateLimits.windowStartedAt} <= ${cutoffIso}::timestamptz THEN ${nowIso}::timestamptz
            ELSE ${authLoginRateLimits.windowStartedAt}
          END
        `,
        updatedAt: now,
      },
    })
    .returning({ attemptCount: authLoginRateLimits.attemptCount });
  return row?.attemptCount ?? 0;
}

/**
 * Persist and atomically reserve an authentication attempt before password
 * verification. Account keys are independent of IP so spoofing forwarding
 * headers cannot bypass the per-account ceiling. Only HMACs are stored.
 */
export async function reserveLoginAttempt(
  ipAddress: string,
  email: string,
  options?: { handle?: DbConnectionHandle; now?: Date },
): Promise<void> {
  const now = options?.now ?? new Date();
  const normalizedEmail = email.trim().toLowerCase();
  const emailKey = loginBucketHash('email', normalizedEmail);
  const normalizedIp = normalizeIp(ipAddress);
  const hasTrustedIp = normalizedIp !== 'unknown';
  const ipKey = loginBucketHash('ip', normalizedIp);
  const rateLimited = await withSystemTx(
    async (tx) => {
      // Buckets are useful only during the active 15-minute rate-limit window.
      await tx
        .delete(authLoginRateLimits)
        .where(
          lt(
            authLoginRateLimits.windowStartedAt,
            new Date(now.getTime() - RATE_WINDOW_MS),
          ),
        );
      if (hasTrustedIp) {
        const ipAttempts = await incrementLoginBucket(tx, ipKey, MAX_IP_LOGIN_ATTEMPTS, now);
        if (ipAttempts > MAX_IP_LOGIN_ATTEMPTS) {
          // Do not consume the target account's budget when this source is
          // already throttled; that would allow one IP to lock other accounts.
          return true;
        }
      }

      const emailAttempts = await incrementLoginBucket(tx, emailKey, MAX_LOGIN_ATTEMPTS, now);
      if (emailAttempts > MAX_LOGIN_ATTEMPTS && hasTrustedIp) {
        await tx
          .update(authLoginRateLimits)
          .set({
            attemptCount: sql`GREATEST(${authLoginRateLimits.attemptCount} - 1, 0)`,
            updatedAt: now,
          })
          .where(eq(authLoginRateLimits.keyHash, ipKey));
      }
      return emailAttempts > MAX_LOGIN_ATTEMPTS;
    },
    { handle: options?.handle },
  );

  if (rateLimited) {
    throw new DomainError(
      'LOGIN_RATE_LIMITED',
      'Terlalu banyak percobaan login gagal. Coba kembali dalam 15 menit.',
      429,
    );
  }
}

export async function recordLoginSuccess(
  ipAddress: string,
  email: string,
  options?: { handle?: DbConnectionHandle; now?: Date },
): Promise<void> {
  const emailKey = loginBucketHash('email', email.trim().toLowerCase());
  const normalizedIp = normalizeIp(ipAddress);
  const ipKey = loginBucketHash('ip', normalizedIp);
  const now = options?.now ?? new Date();
  await withSystemTx(
    async (tx) => {
      await tx.delete(authLoginRateLimits).where(eq(authLoginRateLimits.keyHash, emailKey));
      if (normalizedIp !== 'unknown') {
        await tx
          .update(authLoginRateLimits)
          .set({
            attemptCount: sql`GREATEST(${authLoginRateLimits.attemptCount} - 1, 0)`,
            updatedAt: now,
          })
          .where(
            and(
              eq(authLoginRateLimits.keyHash, ipKey),
              gt(authLoginRateLimits.attemptCount, 0),
            ),
          );
      }
    },
    { handle: options?.handle },
  );
}

export interface SessionUser extends SessionScope {
  email: string;
  fullName: string;
}

export async function signAccessToken(user: SessionUser): Promise<string> {
  return new SignJWT({
    role: user.role,
    warehouseId: user.warehouseId,
    partnerTeamId: user.partnerTeamId ?? null,
    email: user.email,
    fullName: user.fullName,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.userId)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
    .sign(readJwtSecret());
}

export async function verifyAccessToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, readJwtSecret());
    if (!payload.sub || typeof payload.role !== 'string') {
      return null;
    }
    return {
      userId: payload.sub,
      role: payload.role as Role,
      warehouseId: (payload.warehouseId as string | null) ?? null,
      partnerTeamId: (payload.partnerTeamId as string | null) ?? null,
      email: String(payload.email ?? ''),
      fullName: String(payload.fullName ?? ''),
    };
  } catch {
    return null;
  }
}

function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

const BOOTSTRAP_ONCE_SYMBOL = Symbol.for('hanyym.web.bootstrapOncePromise');

type GlobalAuthRegistry = typeof globalThis & {
  [BOOTSTRAP_ONCE_SYMBOL]?: Promise<unknown> | null;
};

const globalAuthRegistry = globalThis as GlobalAuthRegistry;

export async function ensureInitializedDb(): Promise<void> {
  if (!globalAuthRegistry[BOOTSTRAP_ONCE_SYMBOL]) {
    globalAuthRegistry[BOOTSTRAP_ONCE_SYMBOL] = bootstrapSystem().catch((err) => {
      globalAuthRegistry[BOOTSTRAP_ONCE_SYMBOL] = null;
      throw err;
    });
  }
  await globalAuthRegistry[BOOTSTRAP_ONCE_SYMBOL];
}

export async function authenticateWithPassword(
  email: string,
  password: string,
  ipAddress: string,
): Promise<{
  user: SessionUser;
  accessToken: string;
  refreshToken: string;
}> {
  await ensureInitializedDb();
  await reserveLoginAttempt(ipAddress, email);

  const normalizedEmail = email.trim().toLowerCase();

  const found = await withSystemTx(async (tx) => {
    const rows = await tx
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);
    return rows[0] ?? null;
  });

  // Selalu jalankan verifikasi Argon2id (termasuk untuk email yang tidak ada)
  // agar durasi respons tidak dapat dipakai untuk enumerasi akun.
  const passwordOk = await verifyPassword(password, found?.passwordHash ?? DUMMY_PASSWORD_HASH);

  if (!found || !found.isActive || !passwordOk) {
    throw new UnauthorizedError('INVALID_CREDENTIALS', 'Email atau kata sandi tidak sesuai');
  }

  await recordLoginSuccess(ipAddress, email);

  const sessionUser: SessionUser = {
    userId: found.id,
    role: found.role,
    warehouseId: found.warehouseId,
    partnerTeamId: found.partnerTeamId,
    email: found.email,
    fullName: found.fullName,
  };

  const accessToken = await signAccessToken(sessionUser);
  const refreshToken = randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000);

  await withSystemTx(async (tx) => {
    await tx.insert(authRefreshTokens).values({
      userId: found.id,
      tokenHash,
      expiresAt,
    });
  });

  return { user: sessionUser, accessToken, refreshToken };
}

export async function rotateRefreshToken(rawRefreshToken: string): Promise<{
  user: SessionUser;
  accessToken: string;
  refreshToken: string;
} | null> {
  await ensureInitializedDb();
  if (!/^[a-f0-9]{64}$/.test(rawRefreshToken)) {
    return null;
  }
  const oldHash = sha256Hex(rawRefreshToken);

  return withSystemTx(async (tx) => {
    const [stored] = await tx
      .select()
      .from(authRefreshTokens)
      .where(eq(authRefreshTokens.tokenHash, oldHash))
      .limit(1);

    if (!stored || stored.revokedAt || stored.expiresAt.getTime() <= Date.now()) {
      return null;
    }

    const [found] = await tx
      .select()
      .from(users)
      .where(eq(users.id, stored.userId))
      .limit(1);

    if (!found || !found.isActive) {
      return null;
    }

    // Revoke bersyarat untuk mencegah dua request paralel memakai token yang sama.
    const revoked = await tx
      .update(authRefreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(authRefreshTokens.id, stored.id), isNull(authRefreshTokens.revokedAt)))
      .returning({ id: authRefreshTokens.id });

    if (revoked.length === 0) {
      return null;
    }

    const newRefresh = randomBytes(32).toString('hex');
    await tx.insert(authRefreshTokens).values({
      userId: found.id,
      tokenHash: sha256Hex(newRefresh),
      expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
    });

    const sessionUser: SessionUser = {
      userId: found.id,
      role: found.role,
      warehouseId: found.warehouseId,
      partnerTeamId: found.partnerTeamId,
      email: found.email,
      fullName: found.fullName,
    };
    const accessToken = await signAccessToken(sessionUser);
    return { user: sessionUser, accessToken, refreshToken: newRefresh };
  });
}

export async function revokeRefreshToken(rawRefreshToken: string): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(rawRefreshToken)) return;
  await ensureInitializedDb();
  const tokenHash = sha256Hex(rawRefreshToken);
  await withSystemTx(async (tx) => {
    await tx
      .update(authRefreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(authRefreshTokens.tokenHash, tokenHash), isNull(authRefreshTokens.revokedAt)));
  });
}

function authCookieOptions(kind: 'access' | 'refresh') {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: kind === 'access' ? ACCESS_TTL_SECONDS : REFRESH_TTL_SECONDS,
  };
}

export function applyAuthCookiesOn(
  res: NextResponse,
  accessToken: string,
  refreshToken: string,
): void {
  res.cookies.set(ACCESS_COOKIE, accessToken, authCookieOptions('access'));
  res.cookies.set(REFRESH_COOKIE, refreshToken, authCookieOptions('refresh'));
}

export function clearAuthCookiesOn(res: NextResponse): void {
  res.cookies.set(ACCESS_COOKIE, '', { ...authCookieOptions('access'), maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, '', { ...authCookieOptions('refresh'), maxAge: 0 });
}

export async function setAuthCookies(accessToken: string, refreshToken: string): Promise<void> {
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, accessToken, authCookieOptions('access'));
  jar.set(REFRESH_COOKIE, refreshToken, authCookieOptions('refresh'));
}

export async function clearAuthCookies(): Promise<void> {
  const jar = await cookies();
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const access = jar.get(ACCESS_COOKIE)?.value;
  if (access) {
    const verified = await verifyAccessToken(access);
    if (verified) {
      if (verified.role !== 'OWNER' && !verified.warehouseId) {
        return null;
      }
      return verified;
    }
  }
  return null;
}

export async function hasRefreshCookie(): Promise<boolean> {
  const jar = await cookies();
  return Boolean(jar.get(REFRESH_COOKIE)?.value);
}

export async function requireSessionUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new UnauthorizedError();
  }
  await ensureInitializedDb();
  return user;
}
