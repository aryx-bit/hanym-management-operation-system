import {
  closingPeriods,
  createDbConnection,
  type DbConnectionHandle,
  hashPassword,
  installmentAndCnLedger,
  kasbonLedger,
  partnerTeams,
  payrollClosingSnapshots,
  products,
  runMigrations,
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
import { listPayrollForClosing } from '../../apps/web/src/server/services/closing-payroll.service.js';
import {
  cancelDemoSlotClaim,
  claimDemoSlot,
  createDemoSlot,
  listDemoSlots,
} from '../../apps/web/src/server/services/demo-slots.service.js';

describe('PostgreSQL RLS Multi-Gudang & Trigger Immutability (01-ERD-DAN-RELASI-TABEL)', () => {
  let handle: DbConnectionHandle;
  let whAId = '';
  let whBId = '';
  let ownerId = '';
  let adminAId = '';
  let boxerAId = '';
  let demoAId = '';
  let demoAOtherId = '';
  let boxerBId = '';
  let demoBId = '';
  let teamAId = '';
  let teamBId = '';
  let closingBId = '';
  let prodUnguId = '';
  let spAId = '';
  let spBId = '';
  let closingAId = '';

  beforeAll(async () => {
    handle = await createDbConnection(process.env.TEST_DATABASE_URL ?? 'pglite://memory');
    await runMigrations('up', { handle });

    await withSystemTx(
      async (tx) => {
        const pw = await hashPassword('TestPass#123');

        const [whA] = await tx
          .insert(warehouses)
          .values({ code: 'GD-TEST-A', name: 'Gudang Uji A', city: 'Bandung' })
          .returning();
        const [whB] = await tx
          .insert(warehouses)
          .values({ code: 'GD-TEST-B', name: 'Gudang Uji B', city: 'Surabaya' })
          .returning();
        whAId = whA!.id;
        whBId = whB!.id;

        const [prod] = await tx
          .insert(products)
          .values({ sku: 'BTL-UNGU', variant: 'UNGU', name: 'Botol Ungu' })
          .returning();
        prodUnguId = prod!.id;

        const [owner] = await tx
          .insert(users)
          .values({ email: 'owner@test.id', fullName: 'Owner', role: 'OWNER', warehouseId: null, passwordHash: pw })
          .returning();
        const [adminA] = await tx
          .insert(users)
          .values({ email: 'admin.a@test.id', fullName: 'Admin A', role: 'ADMIN', warehouseId: whAId, passwordHash: pw })
          .returning();
        const [boxerA] = await tx
          .insert(users)
          .values({ email: 'boxer.a@test.id', fullName: 'Asep A', role: 'BOXER', warehouseId: whAId, passwordHash: pw })
          .returning();
        const [demoA] = await tx
          .insert(users)
          .values({ email: 'demo.a@test.id', fullName: 'Sri A', role: 'DEMONSTRATOR', warehouseId: whAId, passwordHash: pw })
          .returning();
        const [demoAOther] = await tx
          .insert(users)
          .values({ email: 'demo.a.other@test.id', fullName: 'Dewi A', role: 'DEMONSTRATOR', warehouseId: whAId, passwordHash: pw })
          .returning();
        const [boxerB] = await tx
          .insert(users)
          .values({ email: 'boxer.b@test.id', fullName: 'Budi B', role: 'BOXER', warehouseId: whBId, passwordHash: pw })
          .returning();
        const [demoB] = await tx
          .insert(users)
          .values({ email: 'demo.b@test.id', fullName: 'Rina B', role: 'DEMONSTRATOR', warehouseId: whBId, passwordHash: pw })
          .returning();

        ownerId = owner!.id;
        adminAId = adminA!.id;
        boxerAId = boxerA!.id;
        demoAId = demoA!.id;
        demoAOtherId = demoAOther!.id;
        boxerBId = boxerB!.id;
        demoBId = demoB!.id;

        const [teamA] = await tx
          .insert(partnerTeams)
          .values({ warehouseId: whAId, label: 'asp / sri', boxerUserId: boxerAId, demonstratorUserId: demoAId })
          .returning();
        const [teamB] = await tx
          .insert(partnerTeams)
          .values({ warehouseId: whBId, label: 'budi / rina', boxerUserId: boxerBId, demonstratorUserId: demoBId })
          .returning();
        teamAId = teamA!.id;
        teamBId = teamB!.id;

        const [cpA] = await tx
          .insert(closingPeriods)
          .values({
            warehouseId: whAId,
            year: 2026,
            month: 11,
            closingNo: 1,
            periodStart: '2026-11-01',
            periodEnd: '2026-11-15',
            status: 'OPEN',
          })
          .returning();
        closingAId = cpA!.id;

        const [cpB] = await tx
          .insert(closingPeriods)
          .values({
            warehouseId: whBId,
            year: 2026,
            month: 11,
            closingNo: 1,
            periodStart: '2026-11-01',
            periodEnd: '2026-11-15',
            status: 'OPEN',
          })
          .returning();
        closingBId = cpB!.id;

        const [spA] = await tx
          .insert(salesOrders)
          .values({
            spNumber: 'SP-2026-11-90001',
            warehouseId: whAId,
            boxerId: boxerAId,
            demonstratorId: demoAId,
            partnerTeamId: teamAId,
            customerName: 'Pelanggan A',
            customerAddress: 'Jl. Merdeka 1',
            kelurahan: 'Citarum',
            kecamatan: 'Bandung Wetan',
            spType: 'CREDIT',
            tenor: 10,
            monthlyInstallment: 1_400_000n,
            totalValue: 14_000_000n,
            status: 'ACTIVE',
            orderDate: '2026-11-05',
            pjtDate: '2026-11-10',
            createdBy: demoAId,
          })
          .returning();
        spAId = spA!.id;

        await tx.insert(spLineItems).values({
          spId: spAId,
          productId: prodUnguId,
          variant: 'UNGU',
          qtyUnit: 10,
          unitPrice: 140_000n,
          priceTier: 'STANDARD_140K',
          lineMonthly: 1_400_000n,
          lineTotal: 14_000_000n,
          isPending: false,
        });

        const [spB] = await tx
          .insert(salesOrders)
          .values({
            spNumber: 'SP-2026-11-90002',
            warehouseId: whBId,
            boxerId: boxerBId,
            demonstratorId: demoBId,
            partnerTeamId: teamBId,
            customerName: 'Pelanggan B',
            customerAddress: 'Jl. Pemuda 2',
            kelurahan: 'Genteng',
            kecamatan: 'Genteng',
            spType: 'CREDIT',
            tenor: 10,
            monthlyInstallment: 1_400_000n,
            totalValue: 14_000_000n,
            status: 'ACTIVE',
            orderDate: '2026-11-06',
            pjtDate: '2026-11-12',
            createdBy: demoBId,
          })
          .returning();
        spBId = spB!.id;
      },
      { handle },
    );
  });

  afterAll(async () => {
    await runMigrations('down', { handle });
    await handle.close();
  });

  it('Admin Gudang A hanya melihat SP Gudang A (0 baris Gudang B), sedangkan OWNER melihat keduanya', async () => {
    const adminAScope: SessionScope = { userId: adminAId, role: 'ADMIN', warehouseId: whAId };
    const ownerScope: SessionScope = { userId: ownerId, role: 'OWNER', warehouseId: null };

    const adminRows = await withScopedTx(
      adminAScope,
      async (tx) => tx.select().from(salesOrders),
      { handle },
    );
    expect(adminRows).toHaveLength(1);
    expect(adminRows[0]?.id).toBe(spAId);

    const directLookupWhB = await withScopedTx(
      adminAScope,
      async (tx) => tx.select().from(salesOrders).where(eq(salesOrders.id, spBId)),
      { handle },
    );
    expect(directLookupWhB).toHaveLength(0);

    const ownerRows = await withScopedTx(
      ownerScope,
      async (tx) => tx.select().from(salesOrders),
      { handle },
    );
    expect(ownerRows).toHaveLength(2);
  });

  it('Slot demo memvalidasi link koordinat dan membatasi sharing demonstrator ke gudang yang sama', async () => {
    const boxerScope: SessionScope = {
      userId: boxerAId,
      role: 'BOXER',
      warehouseId: whAId,
      partnerTeamId: teamAId,
    };
    const baseInput = {
      locationAddress: 'Jl. Asia Afrika 1',
      kelurahan: 'Citarum',
      kecamatan: 'Bandung Wetan',
      picName: 'PIC Demo',
      mapsUrl: 'https://maps.google.com/?q=-6.921800,107.607000',
      demoDate: '2026-12-20',
      demoStartTime: '2026-12-20T09:00:00+07:00',
      demoEndTime: '2026-12-20T10:00:00+07:00',
      targetSharing: 'SPECIFIC_DEMONSTRATOR' as const,
    };

    await expect(
      createDemoSlot(
        boxerScope,
        { ...baseInput, targetDemonstratorId: demoBId },
        { handle },
      ),
    ).rejects.toThrow(/gudang slot yang sama/);

    await expect(
      createDemoSlot(
        boxerScope,
        {
          ...baseInput,
          mapsUrl: 'https://maps.app.goo.gl/short',
          targetDemonstratorId: demoAId,
        },
        { handle },
      ),
    ).rejects.toThrow(/wajib memuat koordinat/);

    await expect(
      createDemoSlot(
        boxerScope,
        { ...baseInput, targetDemonstratorId: demoAOtherId },
        { handle },
      ),
    ).rejects.toMatchObject({
      code: 'TARGET_NOT_PARTNER',
      message: 'Demonstrator tujuan harus pasangan tetap Boxer (Team Pairing aktif)',
    });

    const specificSlot = await createDemoSlot(
      boxerScope,
      { ...baseInput, targetDemonstratorId: demoAId },
      { handle },
    );
    const warehouseSlot = await createDemoSlot(
      boxerScope,
      {
        ...baseInput,
        targetSharing: 'WAREHOUSE_WIDE',
      },
      { handle },
    );

    expect(specificSlot.warehouseId).toBe(whAId);
    expect(specificSlot.targetDemonstratorId).toBe(demoAId);
    expect(warehouseSlot.targetDemonstratorId).toBeNull();

    const boxerSlots = await listDemoSlots(boxerScope, { handle });
    expect(boxerSlots.map((slot) => slot.id)).toEqual(
      expect.arrayContaining([specificSlot.id, warehouseSlot.id]),
    );

    const demonstratorScope: SessionScope = {
      userId: demoAId,
      role: 'DEMONSTRATOR',
      warehouseId: whAId,
      partnerTeamId: teamAId,
    };
    const visibleSlots = await listDemoSlots(demonstratorScope, { handle });
    expect(visibleSlots.map((slot) => slot.id)).toEqual(
      expect.arrayContaining([specificSlot.id, warehouseSlot.id]),
    );

    const otherDemonstratorScope: SessionScope = {
      userId: demoAOtherId,
      role: 'DEMONSTRATOR',
      warehouseId: whAId,
    };
    const otherVisibleSlots = await listDemoSlots(otherDemonstratorScope, { handle });
    expect(otherVisibleSlots.map((slot) => slot.id)).toContain(warehouseSlot.id);
    expect(otherVisibleSlots.map((slot) => slot.id)).not.toContain(specificSlot.id);

    const boxerScopeB: SessionScope = {
      userId: boxerBId,
      role: 'BOXER',
      warehouseId: whBId,
      partnerTeamId: teamBId,
    };
    const otherWarehouseSlot = await createDemoSlot(
      boxerScopeB,
      {
        ...baseInput,
        targetSharing: 'WAREHOUSE_WIDE',
      },
      { handle },
    );

    const boxerVisibleSlots = await listDemoSlots(boxerScope, { handle });
    expect(boxerVisibleSlots.map((slot) => slot.id)).not.toContain(otherWarehouseSlot.id);

    await expect(claimDemoSlot(demonstratorScope, otherWarehouseSlot.id)).rejects.toThrow(
      /Slot demo tidak ditemukan/,
    );
    await expect(cancelDemoSlotClaim(demonstratorScope, otherWarehouseSlot.id)).rejects.toThrow(
      /Slot demo tidak ditemukan/,
    );
  });

  it('Slot SPECIFIC_DEMONSTRATOR ke Demonstrator non-pasangan di gudang yang sama ditolak dengan TARGET_NOT_PARTNER', async () => {
    const boxerScope: SessionScope = {
      userId: boxerAId,
      role: 'BOXER',
      warehouseId: whAId,
      partnerTeamId: teamAId,
    };

    await expect(
      createDemoSlot(
        boxerScope,
        {
          locationAddress: 'Jl. Braga 10',
          kelurahan: 'Braga',
          kecamatan: 'Sumur Bandung',
          picName: 'PIC Non Partner',
          mapsUrl: 'https://maps.google.com/?q=-6.917500,107.609500',
          demoDate: '2026-12-21',
          demoStartTime: '2026-12-21T09:00:00+07:00',
          demoEndTime: '2026-12-21T10:00:00+07:00',
          targetSharing: 'SPECIFIC_DEMONSTRATOR',
          targetDemonstratorId: demoAOtherId,
        },
        { handle },
      ),
    ).rejects.toMatchObject({
      code: 'TARGET_NOT_PARTNER',
      message: 'Demonstrator tujuan harus pasangan tetap Boxer (Team Pairing aktif)',
    });
  });

  it('Slot SPECIFIC_DEMONSTRATOR ke pasangan tetap aktif berhasil dibuat', async () => {
    const boxerScope: SessionScope = {
      userId: boxerAId,
      role: 'BOXER',
      warehouseId: whAId,
      partnerTeamId: teamAId,
    };

    const created = await createDemoSlot(
      boxerScope,
      {
        locationAddress: 'Jl. Dago 20',
        kelurahan: 'Dago',
        kecamatan: 'Coblong',
        picName: 'PIC Partner Aktif',
        mapsUrl: 'https://maps.google.com/?q=-6.890400,107.610800',
        demoDate: '2026-12-21',
        demoStartTime: '2026-12-21T11:00:00+07:00',
        demoEndTime: '2026-12-21T12:00:00+07:00',
        targetSharing: 'SPECIFIC_DEMONSTRATOR',
        targetDemonstratorId: demoAId,
      },
      { handle },
    );

    expect(created.warehouseId).toBe(whAId);
    expect(created.boxerId).toBe(boxerAId);
    expect(created.targetSharing).toBe('SPECIFIC_DEMONSTRATOR');
    expect(created.targetDemonstratorId).toBe(demoAId);
    expect(created.status).toBe('OPEN');
  });

  it('Payroll mengabaikan CN dan kasbon yang referensinya tidak sesuai gudang closing', async () => {
    const ownerScope: SessionScope = { userId: ownerId, role: 'OWNER', warehouseId: null };

    await withScopedTx(
      ownerScope,
      async (tx) => {
        // Simulasikan referensi legacy lintas gudang yang hanya dapat terbaca Owner.
        await tx
          .update(salesOrders)
          .set({ partnerTeamId: teamAId })
          .where(eq(salesOrders.id, spBId));

        await tx.insert(installmentAndCnLedger).values({
          spId: spBId,
          closingId: closingAId,
          entryType: 'CN',
          amount: 1_000_000n,
          reason: 'Fixture referensi lintas gudang',
          createdBy: ownerId,
          approvedBy: ownerId,
        });

        await tx.insert(kasbonLedger).values({
          warehouseId: whBId,
          userId: boxerAId,
          partnerTeamId: teamAId,
          closingIdTarget: closingAId,
          lane: 'OPS',
          category: 'UANG_JALAN',
          description: 'Fixture referensi lintas gudang',
          amount: 2_000_000n,
          entryDate: '2026-11-10',
          receiptUrl: 'test://receipt',
          status: 'APPROVED',
          createdBy: ownerId,
          approvedBy: ownerId,
        });
      },
      { handle },
    );

    const payroll = await listPayrollForClosing(ownerScope, closingAId, { handle });
    const boxerRow = payroll.rows.find((row) => row.userId === boxerAId);

    expect(boxerRow?.cnTotal).toBe(0n);
    expect(boxerRow?.kasbonOps).toBe(0n);
  });

  it('Payroll DRAFT untuk Boxer dan Demonstrator hanya mengembalikan slip milik sesi tersebut', async () => {
    const boxerScope: SessionScope = {
      userId: boxerAId,
      role: 'BOXER',
      warehouseId: whAId,
      partnerTeamId: teamAId,
    };
    const demonstratorScope: SessionScope = {
      userId: demoAId,
      role: 'DEMONSTRATOR',
      warehouseId: whAId,
      partnerTeamId: teamAId,
    };

    const boxerPayroll = await listPayrollForClosing(boxerScope, closingAId, { handle });
    const demonstratorPayroll = await listPayrollForClosing(
      demonstratorScope,
      closingAId,
      { handle },
    );

    expect(boxerPayroll.rows).toHaveLength(1);
    expect(boxerPayroll.rows[0]?.userId).toBe(boxerAId);
    expect(boxerPayroll.rows[0]?.isDraft).toBe(true);
    expect(demonstratorPayroll.rows).toHaveLength(1);
    expect(demonstratorPayroll.rows[0]?.userId).toBe(demoAId);
    expect(demonstratorPayroll.rows[0]?.isDraft).toBe(true);
  });

  it('Partial unique index menolak duplikasi CN pada (closing_id, sp_id) yang sama', async () => {
    const ownerScope: SessionScope = { userId: ownerId, role: 'OWNER', warehouseId: null };

    await withScopedTx(
      ownerScope,
      async (tx) => {
        await tx.insert(installmentAndCnLedger).values({
          spId: spAId,
          closingId: closingAId,
          entryType: 'CN',
          amount: 1_260_000n,
          reason: 'PINDAH_DOMISILI pelanggan pindah',
          createdBy: adminAId,
          approvedBy: ownerId,
        });
      },
      { handle },
    );

    await expect(
      withScopedTx(
        ownerScope,
        async (tx) => {
          await tx.insert(installmentAndCnLedger).values({
            spId: spAId,
            closingId: closingAId,
            entryType: 'CN',
            amount: 1_260_000n,
            reason: 'Duplikasi CN SP 6870',
            createdBy: adminAId,
          });
        },
        { handle },
      ),
    ).rejects.toThrow();
  });

  it('Deferred constraint trigger trg_minref_split menolak MINREF tanpa 2 baris kasbon 50:50', async () => {
    const ownerScope: SessionScope = { userId: ownerId, role: 'OWNER', warehouseId: null };

    await expect(
      withScopedTx(
        ownerScope,
        async (tx) => {
          await tx.insert(installmentAndCnLedger).values({
            spId: spAId,
            closingId: closingAId,
            entryType: 'MINREF',
            amount: 480_000n,
            reason: 'Keringanan akhir',
            createdBy: adminAId,
            approvedBy: ownerId,
          });
        },
        { handle },
      ),
    ).rejects.toThrow(/MINREF_SPLIT_MISMATCH/);

    await withScopedTx(
      ownerScope,
      async (tx) => {
        const [minref] = await tx
          .insert(installmentAndCnLedger)
          .values({
            spId: spAId,
            closingId: closingAId,
            entryType: 'MINREF',
            amount: 480_000n,
            reason: 'Keringanan sah 50:50',
            createdBy: adminAId,
            approvedBy: ownerId,
          })
          .returning();

        await tx.insert(kasbonLedger).values([
          {
            warehouseId: whAId,
            userId: boxerAId,
            partnerTeamId: teamAId,
            closingIdTarget: closingAId,
            lane: 'KASBON_BARANG',
            category: 'MINREF_SHARE',
            description: 'Porsi 50% MINREF Boxer',
            amount: 240_000n,
            entryDate: '2026-11-12',
            status: 'APPROVED',
            referenceType: 'MINREF',
            referenceId: minref!.id,
            createdBy: ownerId,
            approvedBy: ownerId,
          },
          {
            warehouseId: whAId,
            userId: demoAId,
            partnerTeamId: teamAId,
            closingIdTarget: closingAId,
            lane: 'KASBON_BARANG',
            category: 'MINREF_SHARE',
            description: 'Porsi 50% MINREF Demonstrator',
            amount: 240_000n,
            entryDate: '2026-11-12',
            status: 'APPROVED',
            referenceType: 'MINREF',
            referenceId: minref!.id,
            createdBy: ownerId,
            approvedBy: ownerId,
          },
        ]);
      },
      { handle },
    );
  });

  it('Trigger periode LOCKED menolak mutasi kasbon/ledger baru & menjaga snapshot payroll immutable', async () => {
    const ownerScope: SessionScope = { userId: ownerId, role: 'OWNER', warehouseId: null };

    const [snap] = await withScopedTx(
      ownerScope,
      async (tx) => {
        const [snapshot] = await tx
          .insert(payrollClosingSnapshots)
          .values({
            closingId: closingAId,
            warehouseId: whAId,
            userId: boxerAId,
            partnerTeamId: teamAId,
            grossValue: 188_800_000n,
            cnTotal: 17_920_000n,
            minrefTotal: 0n,
            netValue: 170_880_000n,
            incentivePerPartner: 17_942_400n,
            kasbonOps: 1_825_000n,
            kasbonTunai: 15_920_000n,
            kasbonBarang: 10_715_000n,
            kasbonTotal: 28_460_000n,
            carryoverIn: 0n,
            netSalary: -10_517_600n,
            carryoverOut: -10_517_600n,
            status: 'DEFISIT',
            lockedAt: new Date(),
            lockedBy: ownerId,
          })
          .returning();

        await tx.insert(payrollClosingSnapshots).values({
          closingId: closingAId,
          warehouseId: whAId,
          userId: demoAId,
          partnerTeamId: teamAId,
          grossValue: 188_800_000n,
          cnTotal: 17_920_000n,
          minrefTotal: 0n,
          netValue: 170_880_000n,
          incentivePerPartner: 17_942_400n,
          kasbonOps: 0n,
          kasbonTunai: 0n,
          kasbonBarang: 0n,
          kasbonTotal: 0n,
          carryoverIn: 0n,
          netSalary: 17_942_400n,
          carryoverOut: 0n,
          status: 'LOCKED',
          lockedAt: new Date(),
          lockedBy: ownerId,
        });

        await tx
          .update(closingPeriods)
          .set({ status: 'LOCKED', lockedAt: new Date(), lockedBy: ownerId })
          .where(eq(closingPeriods.id, closingAId));

        return [snapshot];
      },
      { handle },
    );

    await expect(
      withScopedTx(
        ownerScope,
        async (tx) => {
          await tx.insert(kasbonLedger).values({
            warehouseId: whAId,
            userId: boxerAId,
            partnerTeamId: teamAId,
            closingIdTarget: closingAId,
            lane: 'OPS',
            category: 'UANG_JALAN',
            description: 'Terlambat input',
            amount: 75_000n,
            entryDate: '2026-11-10',
            status: 'APPROVED',
            createdBy: adminAId,
          });
        },
        { handle },
      ),
    ).rejects.toThrow(/CLOSING_LOCKED/);

    const immutableChanges: Array<Partial<typeof payrollClosingSnapshots.$inferInsert>> = [
      { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
      { closingId: closingBId },
      { warehouseId: whBId },
      { userId: demoAId },
      { partnerTeamId: teamBId },
      { grossValue: 1n },
      { cnTotal: 1n },
      { minrefTotal: 1n },
      { netValue: 1n },
      { incentivePerPartner: 1n },
      { kasbonOps: 1n },
      { kasbonTunai: 1n },
      { kasbonBarang: 1n },
      { kasbonTotal: 1n },
      { carryoverIn: 1n },
      { netSalary: 0n },
      { carryoverOut: 0n },
      { status: 'LOCKED' },
      { pdfGeneratedAt: new Date('2026-12-17T00:00:00Z') },
      { lockedAt: new Date('2026-12-17T00:00:00Z') },
      { lockedBy: adminAId },
    ];

    for (const changes of immutableChanges) {
      await expect(
        withScopedTx(
          ownerScope,
          async (tx) => {
            await tx
              .update(payrollClosingSnapshots)
              .set(changes)
              .where(eq(payrollClosingSnapshots.id, snap!.id));
          },
          { handle },
        ),
      ).rejects.toThrow(/PAYROLL_SNAPSHOT_IMMUTABLE/);
    }

    await expect(
      withScopedTx(
        ownerScope,
        async (tx) => {
          await tx.insert(payrollClosingSnapshots).values({
            closingId: closingAId,
            warehouseId: whAId,
            userId: demoAOtherId,
            partnerTeamId: teamAId,
            grossValue: 0n,
            cnTotal: 0n,
            minrefTotal: 0n,
            netValue: 0n,
            incentivePerPartner: 0n,
            kasbonOps: 0n,
            kasbonTunai: 0n,
            kasbonBarang: 0n,
            kasbonTotal: 0n,
            carryoverIn: 0n,
            netSalary: 0n,
            carryoverOut: 0n,
            status: 'DRAFT',
          });
        },
        { handle },
      ),
    ).rejects.toThrow(/PAYROLL_SNAPSHOT_IMMUTABLE/);

    await withScopedTx(
      ownerScope,
      async (tx) => {
        await tx
          .update(payrollClosingSnapshots)
          .set({ pdfUrl: 'HANYYM-Archive/GD-TEST-A/2026/11/Closing-1/05-Slip-Gaji-Terkunci/test.pdf' })
          .where(eq(payrollClosingSnapshots.id, snap!.id));
      },
      { handle },
    );

    const boxerScope: SessionScope = {
      userId: boxerAId,
      role: 'BOXER',
      warehouseId: whAId,
      partnerTeamId: teamAId,
    };
    const demonstratorScope: SessionScope = {
      userId: demoAId,
      role: 'DEMONSTRATOR',
      warehouseId: whAId,
      partnerTeamId: teamAId,
    };
    const [boxerPayroll, demonstratorPayroll] = await Promise.all([
      listPayrollForClosing(boxerScope, closingAId, { handle }),
      listPayrollForClosing(demonstratorScope, closingAId, { handle }),
    ]);
    expect(boxerPayroll.rows.map((row) => row.userId)).toEqual([boxerAId]);
    expect(demonstratorPayroll.rows.map((row) => row.userId)).toEqual([demoAId]);
  });
});
