import {
  closingPeriods,
  createDbConnection,
  type DbConnectionHandle,
  hashPassword,
  partnerTeams,
  products,
  runMigrations,
  runPreClosingValidation,
  salesOrders,
  spLineItems,
  users,
  warehouses,
  withScopedTx,
  withSystemTx,
  eq,
} from '@hanyym/db';
import type { SessionScope } from '@hanyym/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('Validasi Deterministik Pra-Closing (DEC-008 & 03-ALUR-CLOSING-2-MINGGUAN)', () => {
  let handle: DbConnectionHandle;
  let whId = '';
  let adminId = '';
  let boxerId = '';
  let demoId = '';
  let teamId = '';
  let closingId = '';
  let pendingSpId = '';

  beforeAll(async () => {
    handle = await createDbConnection(process.env.TEST_DATABASE_URL ?? 'pglite://memory');
    await runMigrations('up', { handle });

    await withSystemTx(
      async (tx) => {
        const pw = await hashPassword('TestPass#123');
        const [wh] = await tx
          .insert(warehouses)
          .values({ code: 'GD-PRE', name: 'Gudang PreClosing', city: 'Jakarta' })
          .returning();
        whId = wh!.id;

        const [prod] = await tx
          .insert(products)
          .values({ sku: 'BTL-HIJAU', variant: 'HIJAU', name: 'Botol Hijau' })
          .returning();

        const [admin] = await tx
          .insert(users)
          .values({ email: 'admin.pre@test.id', fullName: 'Admin Pre', role: 'ADMIN', warehouseId: whId, passwordHash: pw })
          .returning();
        const [boxer] = await tx
          .insert(users)
          .values({ email: 'boxer.pre@test.id', fullName: 'Boxer Pre', role: 'BOXER', warehouseId: whId, passwordHash: pw })
          .returning();
        const [demo] = await tx
          .insert(users)
          .values({ email: 'demo.pre@test.id', fullName: 'Demo Pre', role: 'DEMONSTRATOR', warehouseId: whId, passwordHash: pw })
          .returning();

        adminId = admin!.id;
        boxerId = boxer!.id;
        demoId = demo!.id;

        const [team] = await tx
          .insert(partnerTeams)
          .values({ warehouseId: whId, label: 'pre-box / pre-demo', boxerUserId: boxerId, demonstratorUserId: demoId })
          .returning();
        teamId = team!.id;

        const [cp] = await tx
          .insert(closingPeriods)
          .values({
            warehouseId: whId,
            year: 2026,
            month: 11,
            closingNo: 1,
            periodStart: '2026-11-01',
            periodEnd: '2026-11-15',
            status: 'REVIEW',
          })
          .returning();
        closingId = cp!.id;

        const [sp] = await tx
          .insert(salesOrders)
          .values({
            spNumber: 'SP-2026-11-80001',
            warehouseId: whId,
            boxerId,
            demonstratorId: demoId,
            partnerTeamId: teamId,
            customerName: 'Ibu Sari',
            customerAddress: 'Jl. Kebon Jeruk 10',
            kelurahan: 'Kebon Jeruk',
            kecamatan: 'Kebon Jeruk',
            spType: 'CREDIT',
            tenor: 10,
            monthlyInstallment: 1_400_000n,
            totalValue: 14_000_000n,
            status: 'PENDING_SP',
            orderDate: '2026-11-03',
            pjtDate: '2026-11-10',
            scheduledJbDate: '2026-11-10',
            createdBy: demoId,
          })
          .returning();
        pendingSpId = sp!.id;

        await tx.insert(spLineItems).values({
          spId: pendingSpId,
          productId: prod!.id,
          variant: 'HIJAU',
          qtyUnit: 10,
          unitPrice: 140_000n,
          priceTier: 'STANDARD_140K',
          lineMonthly: 1_400_000n,
          lineTotal: 14_000_000n,
          isPending: true,
        });
      },
      { handle },
    );
  });

  afterAll(async () => {
    await runMigrations('down', { handle });
    await handle.close();
  });

  it('Mendeteksi PENDING_SP_OVERDUE_JB sebagai BLOCKER, lalu bersih (0 BLOCKER) setelah dijadwalkan ulang', async () => {
    const scope: SessionScope = { userId: adminId, role: 'ADMIN', warehouseId: whId };

    const issuesBefore = await withScopedTx(
      scope,
      async (tx) => runPreClosingValidation(tx, scope, closingId),
      { handle },
    );

    expect(issuesBefore.some((i) => i.code === 'PENDING_SP_OVERDUE_JB' && i.severity === 'BLOCKER')).toBe(true);

    await withScopedTx(
      scope,
      async (tx) => {
        await tx
          .update(salesOrders)
          .set({ scheduledJbDate: '2026-12-05' })
          .where(eq(salesOrders.id, pendingSpId));
      },
      { handle },
    );

    const issuesAfter = await withScopedTx(
      scope,
      async (tx) => runPreClosingValidation(tx, scope, closingId),
      { handle },
    );

    const blockers = issuesAfter.filter((i) => i.severity === 'BLOCKER');
    expect(blockers).toHaveLength(0);
  });
});
