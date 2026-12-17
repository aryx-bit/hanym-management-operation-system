import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BOTTLE_COLOR_LABEL,
  CLOSING_STATUS_LABEL,
  formatEnumLabel,
  INVENTORY_MOVEMENT_LABEL,
  KASBON_CATEGORY_LABEL,
  PRICE_TIER_LABEL,
  SOUVENIR_STATUS_LABEL,
  SOUVENIR_TYPE_LABEL,
  SP_STATUS_LABEL,
} from '../../apps/web/src/lib/labels.js';
import { normalizeWarehouseId } from '../../apps/web/src/store/hanym-store.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

describe('normalizeWarehouseId', () => {
  it('normalizes Bandung aliases and codes to wh-bdg', () => {
    expect(normalizeWarehouseId('GD-BDG')).toBe('wh-bdg');
    expect(normalizeWarehouseId('BDG-01')).toBe('wh-bdg');
    expect(normalizeWarehouseId('Bandung')).toBe('wh-bdg');
    expect(normalizeWarehouseId('wh-bdg')).toBe('wh-bdg');
  });

  it('normalizes Surabaya aliases and codes to wh-sby', () => {
    expect(normalizeWarehouseId('GD-SBY')).toBe('wh-sby');
    expect(normalizeWarehouseId('SBY-02')).toBe('wh-sby');
    expect(normalizeWarehouseId('Surabaya')).toBe('wh-sby');
    expect(normalizeWarehouseId('wh-sby')).toBe('wh-sby');
  });

  it('resolves Postgres UUID + warehouseCode/warehouseCity metadata combinations', () => {
    const pgUuid = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';

    expect(
      normalizeWarehouseId({
        warehouseId: pgUuid,
        warehouseCode: 'SBY-02',
        warehouseCity: null,
        warehouseName: null,
      }),
    ).toBe('wh-sby');

    expect(
      normalizeWarehouseId({
        warehouseId: pgUuid,
        warehouseCode: null,
        warehouseCity: 'Surabaya',
        warehouseName: null,
      }),
    ).toBe('wh-sby');

    expect(
      normalizeWarehouseId({
        warehouseId: pgUuid,
        warehouseCode: 'BDG-01',
        warehouseCity: 'Bandung',
        warehouseName: 'Gudang Bandung Utama',
      }),
    ).toBe('wh-bdg');

    expect(normalizeWarehouseId(pgUuid, undefined, 'wh-sby')).toBe('wh-sby');
    expect(normalizeWarehouseId(pgUuid)).toBe('wh-bdg');
  });
});

describe('UI enum label coverage (DEC-009)', () => {
  it('covers all souvenir, kasbon category, SP, price tier, closing, inventory, and bottle labels', () => {
    expect(formatEnumLabel(SOUVENIR_TYPE_LABEL, 'PAKET_PROMOSI_200_UNIT')).toBe(
      'Paket Promosi 200 Unit',
    );
    for (const status of ['ALLOCATED', 'DISTRIBUTED', 'CLAIMED', 'CANCELLED']) {
      const label = formatEnumLabel(SOUVENIR_STATUS_LABEL, status);
      expect(label).not.toBe(status);
      expect(label).not.toContain('_');
    }

    for (const category of [
      'UANG_JALAN',
      'TRANSPORT',
      'LOGISTIK',
      'PERJAMUAN',
      'LAINNYA',
      'OPERASIONAL',
      'BARANG',
      'SEABANK',
      'MINREF_SPLIT',
    ]) {
      const label = formatEnumLabel(KASBON_CATEGORY_LABEL, category);
      expect(label).not.toBe(category);
      expect(label).not.toContain('_');
    }

    for (const status of [
      'PENDING_SP',
      'READY_DISPATCH',
      'ACTIVE',
      'PAID_OFF',
      'PARTIAL_MINREF',
      'CN_CANCELLED',
      'GAJADI',
      'WRITTEN_OFF',
    ]) {
      const label = formatEnumLabel(SP_STATUS_LABEL, status);
      expect(label).not.toBe(status);
      expect(label).not.toContain('_');
    }

    for (const tier of [
      'STANDARD_140K',
      'UMUM_100K',
      'KHUSUS_80K',
      'HISTORIS_133K',
      'HISTORIS_135K',
      'HISTORIS_150K',
    ]) {
      const label = formatEnumLabel(PRICE_TIER_LABEL, tier);
      expect(label).not.toBe(tier);
      expect(label).not.toContain('_');
    }

    for (const status of ['OPEN', 'REVIEW', 'LOCKED']) {
      const label = formatEnumLabel(CLOSING_STATUS_LABEL, status);
      expect(label).not.toBe(status);
      expect(label).not.toContain('_');
    }

    for (const movement of [
      'INBOUND_PLANNED',
      'INBOUND_ACTUAL',
      'OUTBOUND_JB',
      'BUFFER_OUT',
      'BUFFER_RETURN',
      'STOCK_OPNAME_ADJUST',
      'RETURN_SELLABLE',
      'RETURN_DAMAGED',
      'GAJADI',
      'SUVENIR_OUT',
    ]) {
      const label = formatEnumLabel(INVENTORY_MOVEMENT_LABEL, movement);
      expect(label).not.toBe(movement);
      expect(label).not.toContain('_');
    }

    for (const color of ['UNGU', 'HIJAU', 'BIRU', 'Purple', 'Green', 'Blue']) {
      const label = formatEnumLabel(BOTTLE_COLOR_LABEL, color);
      expect(label).not.toBe(color);
      expect(label).not.toContain('_');
    }
  });
});

describe('Store isolation and raw enum leak regressions', () => {
  it('enforces Owner-only switchWarehouse and Admin warehouse/non-Owner constraints in hanym-store.tsx', () => {
    const storeSource = readRepoFile('apps/web/src/store/hanym-store.tsx');

    // switchWarehouse must reject non-Owner callers
    const switchWhMatch =
      /const switchWarehouse = useCallback\([\s\S]*?\[warehouses,\s*currentRole\],?\s*\)/.exec(
        storeSource,
      );
    expect(switchWhMatch).not.toBeNull();
    expect(switchWhMatch![0]).toContain("if (currentRole !== 'Owner') return;");

    // createUser, updateUser, resetUserPassword, updateTeamPairing must enforce Admin warehouse & non-Owner bounds
    const createUserSection = storeSource.slice(
      storeSource.indexOf('const createUser = useCallback('),
      storeSource.indexOf('const updateUser = useCallback('),
    );
    expect(createUserSection).toContain("if (currentRole !== 'Owner' && currentRole !== 'Admin')");
    expect(createUserSection).toContain("if (input.role === 'Owner')");
    expect(createUserSection).toContain('input.warehouseId !== activeWarehouseId');

    const updateUserSection = storeSource.slice(
      storeSource.indexOf('const updateUser = useCallback('),
      storeSource.indexOf('const resetUserPassword = useCallback('),
    );
    expect(updateUserSection).toContain("if (currentRole !== 'Owner' && currentRole !== 'Admin')");
    expect(updateUserSection).toContain("existing.role === 'Owner' || patch.role === 'Owner'");
    expect(updateUserSection).toContain('existing.warehouseId !== activeWarehouseId');

    const resetPwSection = storeSource.slice(
      storeSource.indexOf('const resetUserPassword = useCallback('),
      storeSource.indexOf('const updateTeamPairing = useCallback('),
    );
    expect(resetPwSection).toContain("if (currentRole !== 'Owner' && currentRole !== 'Admin')");
    expect(resetPwSection).toContain("if (existing.role === 'Owner')");
    expect(resetPwSection).toContain('existing.warehouseId !== activeWarehouseId');

    const updatePairSection = storeSource.slice(
      storeSource.indexOf('const updateTeamPairing = useCallback('),
      storeSource.indexOf('const markNotificationRead = useCallback('),
    );
    expect(updatePairSection).toContain("if (currentRole !== 'Owner' && currentRole !== 'Admin')");
    expect(updatePairSection).toContain(
      "if (currentRole === 'Admin' && input.warehouseId !== activeWarehouseId)",
    );
    expect(updatePairSection).toContain(
      "if (currentRole === 'Admin' && existing.warehouseId !== activeWarehouseId)",
    );
  });

  it('uses local warehouse filter state in leaderboard/page.tsx instead of mutating global switchWarehouse', () => {
    const leaderboardSource = readRepoFile('apps/web/src/app/(app)/leaderboard/page.tsx');

    expect(leaderboardSource).not.toContain('switchWarehouse');
    expect(leaderboardSource).toContain('selectedWarehouseFilter');
  });

  it('does not leak raw enum strings in terms, inventory, or kasbon UI pages', () => {
    const termsSource = readRepoFile('apps/web/src/app/terms/page.tsx');
    expect(termsSource).not.toContain('PENDING_SP');

    const inventorySource = readRepoFile('apps/web/src/app/(app)/inventory/page.tsx');
    expect(inventorySource).not.toContain('{s.souvenirType}');
    expect(inventorySource).not.toContain('{s.status}');
    expect(inventorySource).toContain('SOUVENIR_TYPE_LABEL');
    expect(inventorySource).toContain('SOUVENIR_STATUS_LABEL');

    const kasbonSource = readRepoFile('apps/web/src/app/(app)/kasbon/page.tsx');
    expect(kasbonSource).not.toContain('{entry.category}');
    expect(kasbonSource).toContain('KASBON_CATEGORY_LABEL');
  });
});
