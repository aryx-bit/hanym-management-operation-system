/**
 * Secret resolver yang aman dipakai di Edge middleware maupun Node runtime.
 *
 * - Production: fail-closed bila secret tidak ada, terlalu pendek (< 32 byte),
 *   atau masih memakai nilai contoh pengembangan.
 * - Development/test: memakai fallback lokal agar pengalaman dev tetap jalan.
 */

const DEV_FALLBACK_JWT_SECRET = 'hanyym-dev-jwt-secret-change-in-production-minimum-32-bytes';
const DEV_FALLBACK_PRESIGN_SECRET = 'hanyym-dev-presign-secret';

const MIN_SECRET_LENGTH = 32;

function assertUsableSecret(value: string, envName: string): string {
  if (value.length < MIN_SECRET_LENGTH) {
    throw new Error(`${envName} wajib diisi minimal ${MIN_SECRET_LENGTH} karakter`);
  }
  if (value === DEV_FALLBACK_JWT_SECRET || value === DEV_FALLBACK_PRESIGN_SECRET) {
    throw new Error(`${envName} tidak boleh memakai nilai contoh pengembangan di production`);
  }
  return value;
}

export function readJwtSecretString(): string {
  const configured = process.env.AUTH_JWT_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!configured) {
      throw new Error('AUTH_JWT_SECRET wajib diisi di production');
    }
    return assertUsableSecret(configured, 'AUTH_JWT_SECRET');
  }
  return configured && configured.length >= MIN_SECRET_LENGTH ? configured : DEV_FALLBACK_JWT_SECRET;
}

export function readJwtSecret(): Uint8Array {
  return new TextEncoder().encode(readJwtSecretString());
}

export function readPresignSecretString(): string {
  const presignSecret = process.env.AUTH_PRESIGN_SECRET?.trim();
  const configured = presignSecret || process.env.AUTH_JWT_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!configured) {
      throw new Error('AUTH_PRESIGN_SECRET atau AUTH_JWT_SECRET wajib diisi di production');
    }
    return assertUsableSecret(
      configured,
      presignSecret ? 'AUTH_PRESIGN_SECRET' : 'AUTH_JWT_SECRET',
    );
  }
  return configured && configured.length >= MIN_SECRET_LENGTH
    ? configured
    : `${DEV_FALLBACK_PRESIGN_SECRET}-minimum-32-bytes`;
}
