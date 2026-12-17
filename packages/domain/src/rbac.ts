import { ForbiddenError, NotFoundError } from './errors.js';
import type { Rupiah } from './money.js';

export const ROLES = [
  'OWNER',
  'ADMIN',
  'BOXER',
  'DEMONSTRATOR',
  'COORDINATOR',
  'DELIVERY',
] as const;

export type Role = (typeof ROLES)[number];

export interface SessionScope {
  userId: string;
  role: Role;
  warehouseId: string | null;
  partnerTeamId?: string | null;
}

export type AccessLevel = 'FULL' | 'SCOPED' | 'READ' | 'NONE';

export const PERMISSION_MATRIX: Record<string, Partial<Record<Role, AccessLevel>>> = {
  'demo_slots:create': { BOXER: 'SCOPED', ADMIN: 'SCOPED', OWNER: 'FULL' },
  'demo_slots:read': {
    BOXER: 'SCOPED',
    DEMONSTRATOR: 'SCOPED',
    COORDINATOR: 'READ',
    ADMIN: 'SCOPED',
    DELIVERY: 'READ',
    OWNER: 'FULL',
  },
  'demo_slots:update': { BOXER: 'SCOPED', ADMIN: 'SCOPED', OWNER: 'FULL' },
  'demo_slots:delete': { BOXER: 'SCOPED', ADMIN: 'SCOPED', OWNER: 'FULL' },
  'demo_slots:claim': { DEMONSTRATOR: 'SCOPED' },
  'demo_slots:cancel_claim': { DEMONSTRATOR: 'SCOPED', ADMIN: 'SCOPED', OWNER: 'FULL' },

  'sales_orders:create': { DEMONSTRATOR: 'SCOPED', ADMIN: 'SCOPED', OWNER: 'FULL' },
  'sales_orders:read': {
    BOXER: 'SCOPED',
    DEMONSTRATOR: 'SCOPED',
    COORDINATOR: 'SCOPED',
    ADMIN: 'SCOPED',
    DELIVERY: 'SCOPED',
    OWNER: 'FULL',
  },
  'sales_orders:update': { DEMONSTRATOR: 'SCOPED', ADMIN: 'SCOPED', OWNER: 'FULL' },
  'sales_orders:delete': { OWNER: 'FULL' },

  'sp_stakeholder_fees:read': {
    BOXER: 'SCOPED',
    DEMONSTRATOR: 'SCOPED',
    COORDINATOR: 'SCOPED',
    ADMIN: 'SCOPED',
    DELIVERY: 'READ',
    OWNER: 'FULL',
  },
  'sp_stakeholder_fees:write': { ADMIN: 'SCOPED', OWNER: 'FULL' },

  'inventory:write': { ADMIN: 'SCOPED', DELIVERY: 'SCOPED', OWNER: 'FULL' },
  'inventory:opname': { ADMIN: 'SCOPED', OWNER: 'FULL' },
  'inventory:read': {
    BOXER: 'READ',
    DEMONSTRATOR: 'READ',
    COORDINATOR: 'READ',
    ADMIN: 'SCOPED',
    DELIVERY: 'SCOPED',
    OWNER: 'FULL',
  },

  'installments:create': { ADMIN: 'SCOPED', DELIVERY: 'SCOPED', OWNER: 'FULL' },
  'cn_minref:propose': { ADMIN: 'SCOPED', DELIVERY: 'SCOPED', OWNER: 'FULL' },
  'cn_minref:approve': { ADMIN: 'SCOPED', OWNER: 'FULL' },
  'write_off:create': { OWNER: 'FULL' },

  'kasbon:create': {
    BOXER: 'SCOPED',
    DEMONSTRATOR: 'SCOPED',
    ADMIN: 'SCOPED',
    DELIVERY: 'SCOPED',
    OWNER: 'FULL',
  },
  'kasbon:update': { ADMIN: 'SCOPED', OWNER: 'FULL' },
  'kasbon:approve': { ADMIN: 'SCOPED', OWNER: 'FULL' },
  'kasbon:read': {
    BOXER: 'SCOPED',
    DEMONSTRATOR: 'SCOPED',
    ADMIN: 'SCOPED',
    DELIVERY: 'SCOPED',
    OWNER: 'FULL',
  },

  'closing:review': { ADMIN: 'SCOPED', OWNER: 'FULL' },
  'closing:lock': { OWNER: 'FULL' },
  'preclosing:read': { COORDINATOR: 'READ', ADMIN: 'SCOPED', OWNER: 'FULL' },

  'payroll:read': {
    BOXER: 'SCOPED',
    DEMONSTRATOR: 'SCOPED',
    ADMIN: 'SCOPED',
    DELIVERY: 'SCOPED',
    OWNER: 'FULL',
  },
  'payroll:lock': { OWNER: 'FULL' },

  'archive:upload': { DEMONSTRATOR: 'SCOPED', ADMIN: 'SCOPED', DELIVERY: 'SCOPED', OWNER: 'FULL' },
  'archive:read': {
    BOXER: 'SCOPED',
    DEMONSTRATOR: 'SCOPED',
    COORDINATOR: 'SCOPED',
    ADMIN: 'SCOPED',
    DELIVERY: 'SCOPED',
    OWNER: 'FULL',
  },
};

export const ADMIN_KASBON_APPROVAL_LIMIT: Rupiah = 5_000_000n;

export function can(scope: SessionScope, action: string): boolean {
  return (PERMISSION_MATRIX[action]?.[scope.role] ?? 'NONE') !== 'NONE';
}

export function assertPermission(scope: SessionScope, action: string): void {
  if (!can(scope, action)) {
    throw new ForbiddenError('FORBIDDEN_ROLE', `Peran ${scope.role} tidak diizinkan melakukan ${action}`);
  }
}

export function assertWarehouseAccess(scope: SessionScope, targetWarehouseId: string): void {
  if (scope.role === 'OWNER') {
    return;
  }
  if (!scope.warehouseId || scope.warehouseId !== targetWarehouseId) {
    // Sesuai 01-MATRIKS-6-PERAN-RBAC §4.3: kembalikan 404, bukan 403, agar tidak membocorkan keberadaan data
    throw new NotFoundError('RESOURCE_NOT_FOUND', 'Data tidak ditemukan');
  }
}

export function assertKasbonApprovalAuthority(scope: SessionScope, amount: Rupiah): void {
  assertPermission(scope, 'kasbon:approve');
  if (scope.role === 'ADMIN' && amount >= ADMIN_KASBON_APPROVAL_LIMIT) {
    throw new ForbiddenError(
      'OWNER_APPROVAL_REQUIRED',
      'Kasbon Rp5.000.000 ke atas wajib disetujui oleh OWNER',
      { amount: amount.toString() },
    );
  }
}
