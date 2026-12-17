import type { Role } from '@/types/hanym';

/**
 * Normalisasi role dari API (UPPER_SNAKE / UPPER_CASE) atau UI (Title Case)
 * ke representasi kanonik UI: Owner | Admin | Boxer | Demonstrator | Gudang | Kurir.
 *
 * Idempoten: normalizeRole(normalizeRole(x)) === normalizeRole(x).
 */
const ROLE_BY_UPPER: Record<string, Role> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  BOXER: 'Boxer',
  DEMONSTRATOR: 'Demonstrator',
  COORDINATOR: 'Gudang',
  GUDANG: 'Gudang',
  DELIVERY: 'Kurir',
  KURIR: 'Kurir',
};

export const UI_ROLES: readonly Role[] = [
  'Owner',
  'Admin',
  'Boxer',
  'Demonstrator',
  'Gudang',
  'Kurir',
];

export function normalizeRole(role: string | null | undefined): Role {
  if (!role) return 'Boxer';
  const trimmed = role.trim();
  const upper = trimmed.toUpperCase().replace(/[\s-]+/g, '_');
  const mapped = ROLE_BY_UPPER[upper];
  if (mapped) return mapped;
  const byTitleCase = UI_ROLES.find(
    (candidate) => candidate.toLowerCase() === trimmed.toLowerCase(),
  );
  return byTitleCase ?? 'Boxer';
}

/** Kebalikan normalizeRole: role UI → role API (UPPER_SNAKE) untuk dikirim ke backend. */
export function toApiRole(role: Role): string {
  switch (role) {
    case 'Owner':
      return 'OWNER';
    case 'Admin':
      return 'ADMIN';
    case 'Boxer':
      return 'BOXER';
    case 'Demonstrator':
      return 'DEMONSTRATOR';
    case 'Gudang':
      return 'COORDINATOR';
    case 'Kurir':
      return 'DELIVERY';
  }
}
