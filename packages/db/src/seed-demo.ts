import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addMonthsClampedIso,
  buildInstallmentSchedule,
  computeClosingPeriodBounds,
  computeSalesOrderTotals,
  type PriceTier,
  type Role,
  type SpType,
} from '@hanyym/domain';
import { eq } from 'drizzle-orm';
import { hashPassword } from './password.js';
import { createDbConnection, type DbConnectionHandle, type DbTx, withSystemTx } from './rls.js';
import {
  closingPeriods,
  collectionFollowups,
  demoSlots,
  installmentAndCnLedger,
  installmentSchedules,
  kasbonLedger,
  partnerTeams,
  products,
  salesOrders,
  spLineItems,
  stockLevels,
  users,
  warehouseStockMovements,
  warehouses,
} from './schema/tables.js';

export const DEMO_PASSWORD = 'HanyymDemo#2026';

const DEMO_STAFF = [
  { email: 'admin@hanyym.id', fullName: 'Siti Rahmawati', role: 'ADMIN' as const, wh: 'BDG' },
  { email: 'coordinator@hanyym.id', fullName: 'Dedi Kurniawan', role: 'COORDINATOR' as const, wh: 'BDG' },
  { email: 'delivery@hanyym.id', fullName: 'Agus Setiawan', role: 'DELIVERY' as const, wh: 'BDG' },
  { email: 'boxer@hanyym.id', fullName: 'Asep Sunandar', role: 'BOXER' as const, wh: 'BDG' },
  { email: 'demonstrator@hanyym.id', fullName: 'Sri Wahyuni', role: 'DEMONSTRATOR' as const, wh: 'BDG' },
  { email: 'admin.sby@hanyym.id', fullName: 'Fajar Nugroho', role: 'ADMIN' as const, wh: 'SBY' },
  { email: 'boxer.sby@hanyym.id', fullName: 'Budi Santoso', role: 'BOXER' as const, wh: 'SBY' },
  { email: 'demonstrator.sby@hanyym.id', fullName: 'Rina Marlina', role: 'DEMONSTRATOR' as const, wh: 'SBY' },
];

const STOCK: Record<string, Record<'UNGU' | 'HIJAU' | 'BIRU', { onHand: number; quarantine: number }>> = {
  BDG: {
    UNGU: { onHand: 186, quarantine: 6 },
    HIJAU: { onHand: 154, quarantine: 2 },
    BIRU: { onHand: 121, quarantine: 4 },
  },
  SBY: {
    UNGU: { onHand: 142, quarantine: 0 },
    HIJAU: { onHand: 108, quarantine: 3 },
    BIRU: { onHand: 94, quarantine: 1 },
  },
};

function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function firstOfMonthIso(offsetMonths = 0): string {
  const d = new Date();
  const shifted = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offsetMonths, 1));
  return shifted.toISOString().slice(0, 10);
}

async function ensureWarehouse(tx: DbTx, code: string, name: string, city: string): Promise<string> {
  const [existing] = await tx
    .select({ id: warehouses.id })
    .from(warehouses)
    .where(eq(warehouses.code, code))
    .limit(1);
  if (existing) return existing.id;

  const [created] = await tx
    .insert(warehouses)
    .values({ code, name, city })
    .returning({ id: warehouses.id });
  return created!.id;
}

async function ensureUser(
  tx: DbTx,
  input: { email: string; fullName: string; role: Role; warehouseId: string | null },
): Promise<string> {
  const [existing] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .limit(1);
  if (existing) return existing.id;

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const [created] = await tx
    .insert(users)
    .values({
      email: input.email,
      fullName: input.fullName,
      role: input.role,
      warehouseId: input.warehouseId,
      passwordHash,
    })
    .returning({ id: users.id });
  return created!.id;
}

interface SeedOrderInput {
  spNumber: string;
  warehouseId: string;
  teamId: string;
  boxerId: string;
  demonstratorId: string;
  coordinatorId: string | null;
  customerName: string;
  customerAddress: string;
  kelurahan: string;
  kecamatan: string;
  spType: SpType;
  tenor: number;
  orderDate: string;
  pjtDate: string;
  status: 'PENDING_SP' | 'ACTIVE' | 'PAID_OFF';
  lines: Array<{ variant: 'UNGU' | 'HIJAU' | 'BIRU'; qtyUnit: number; priceTier: PriceTier }>;
  paidPeriods?: number;
  createdBy: string;
}

async function seedOrders(
  tx: DbTx,
  productByVariant: Map<string, string>,
  closingId: string,
  input: SeedOrderInput,
): Promise<void> {
  const [existing] = await tx
    .select({ id: salesOrders.id })
    .from(salesOrders)
    .where(eq(salesOrders.spNumber, input.spNumber))
    .limit(1);
  if (existing) return;

  const computed = computeSalesOrderTotals({
    spType: input.spType,
    tenor: input.tenor,
    lines: input.lines.map((line) => {
      const productId = productByVariant.get(line.variant);
      if (!productId) throw new Error(`Produk varian ${line.variant} belum terdaftar`);
      return { productId, variant: line.variant, qtyUnit: line.qtyUnit, priceTier: line.priceTier };
    }),
  });

  const [sp] = await tx
    .insert(salesOrders)
    .values({
      spNumber: input.spNumber,
      warehouseId: input.warehouseId,
      boxerId: input.boxerId,
      demonstratorId: input.demonstratorId,
      partnerTeamId: input.teamId,
      customerName: input.customerName,
      customerPhone: '0812-0000-0000',
      customerAddress: input.customerAddress,
      kelurahan: input.kelurahan,
      kecamatan: input.kecamatan,
      coordinatorId: input.coordinatorId,
      spType: input.spType,
      tenor: input.tenor,
      monthlyInstallment: computed.monthlyInstallment,
      totalValue: computed.totalValue,
      status: input.status,
      orderDate: input.orderDate,
      pjtDate: input.pjtDate,
      scheduledJbDate: input.status === 'PENDING_SP' ? input.pjtDate : null,
      activatedAt: input.status === 'PENDING_SP' ? null : new Date(),
      createdBy: input.createdBy,
    })
    .returning({ id: salesOrders.id });

  await tx.insert(spLineItems).values(
    computed.lines.map((line) => ({
      spId: sp!.id,
      productId: line.productId,
      variant: line.variant,
      qtyUnit: line.qtyUnit,
      unitPrice: line.unitPrice,
      priceTier: line.priceTier,
      priceNote: line.priceNote,
      lineMonthly: line.lineMonthly,
      lineTotal: line.lineTotal,
      isPending: input.status === 'PENDING_SP',
    })),
  );

  if (input.spType === 'CREDIT') {
    const schedule = buildInstallmentSchedule(input.pjtDate, computed.monthlyInstallment, input.tenor);
    const paidPeriods = input.paidPeriods ?? 0;

    await tx.insert(installmentSchedules).values(
      schedule.map((item) => ({
        spId: sp!.id,
        periodNo: item.periodNo,
        dueDate: item.dueDate,
        expectedAmount: item.expectedAmount,
        paidAmount: item.periodNo <= paidPeriods ? item.expectedAmount : 0n,
        status: item.periodNo <= paidPeriods ? ('PAID' as const) : ('UNPAID' as const),
        settledBy: item.periodNo <= paidPeriods ? 'INSTALLMENT' : null,
        paidAt: item.periodNo <= paidPeriods ? new Date() : null,
      })),
    );

    if (paidPeriods > 0) {
      await tx.insert(installmentAndCnLedger).values(
        schedule.slice(0, paidPeriods).map((item) => ({
          spId: sp!.id,
          closingId,
          entryType: 'INSTALLMENT' as const,
          periodNo: item.periodNo,
          amount: item.expectedAmount,
          entryDate: item.dueDate,
          collectorId: input.coordinatorId,
          createdBy: input.createdBy,
        })),
      );
    }
  }
}

export async function seedDemoData(options?: {
  handle?: DbConnectionHandle;
  connectionUrl?: string;
}): Promise<{
  seeded: boolean;
  message: string;
  accounts: Array<{ email: string; password: string; role: string }>;
}> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seed data demo dinonaktifkan di production karena memakai kredensial tetap');
  }

  const externalHandle = options?.handle;
  const handle = externalHandle ?? (await createDbConnection(options?.connectionUrl));

  try {
    return await withSystemTx(
      async (tx) => {
        const accounts = [
          { email: 'owner@hanyym.id', password: 'HanyymOwner#2026', role: 'OWNER' },
          ...DEMO_STAFF.map((s) => ({ email: s.email, password: DEMO_PASSWORD, role: s.role })),
        ];

        const [alreadySeeded] = await tx
          .select({ id: salesOrders.id })
          .from(salesOrders)
          .where(eq(salesOrders.spNumber, 'SP-DEMO-0001'))
          .limit(1);

        if (alreadySeeded) {
          return {
            seeded: false,
            message: 'Data demo sudah ada, seed dilewati.',
            accounts,
          };
        }

        // 1. Produk 3 warna (idempotent terhadap bootstrap).
        const defaultProducts = [
          { sku: 'BTL-UNGU', variant: 'UNGU' as const, name: 'Botol Kesehatan HANYYM Ungu' },
          { sku: 'BTL-HIJAU', variant: 'HIJAU' as const, name: 'Botol Kesehatan HANYYM Hijau' },
          { sku: 'BTL-BIRU', variant: 'BIRU' as const, name: 'Botol Kesehatan HANYYM Biru' },
        ];
        for (const item of defaultProducts) {
          await tx.insert(products).values(item).onConflictDoNothing({ target: products.sku });
        }
        const productRows = await tx.select().from(products);
        const productByVariant = new Map(productRows.map((p) => [p.variant, p.id]));

        // 2. Gudang.
        const whBdg = await ensureWarehouse(tx, 'GD-BDG', 'Gudang Bandung', 'Bandung');
        const whSby = await ensureWarehouse(tx, 'GD-SBY', 'Gudang Surabaya', 'Surabaya');
        const whByKey = { BDG: whBdg, SBY: whSby } as const;

        // 3. Akun dummy semua peran.
        const userIdByEmail = new Map<string, string>();
        const ownerId = await ensureUser(tx, {
          email: 'owner@hanyym.id',
          fullName: 'Owner HANYYM',
          role: 'OWNER',
          warehouseId: null,
        });
        userIdByEmail.set('owner@hanyym.id', ownerId);
        for (const staff of DEMO_STAFF) {
          const id = await ensureUser(tx, {
            email: staff.email,
            fullName: staff.fullName,
            role: staff.role,
            warehouseId: whByKey[staff.wh as 'BDG' | 'SBY'],
          });
          userIdByEmail.set(staff.email, id);
        }

        // 4. Pasangan tim 50:50.
        const teamDefs = [
          { wh: whBdg, label: 'asp-sri', boxer: 'boxer@hanyym.id', demo: 'demonstrator@hanyym.id' },
          { wh: whSby, label: 'budi-rina', boxer: 'boxer.sby@hanyym.id', demo: 'demonstrator.sby@hanyym.id' },
        ];
        const teamByLabel = new Map<string, { id: string; boxerId: string; demoId: string; warehouseId: string }>();
        for (const def of teamDefs) {
          const boxerId = userIdByEmail.get(def.boxer)!;
          const demoId = userIdByEmail.get(def.demo)!;
          const [existingTeam] = await tx
            .select({ id: partnerTeams.id })
            .from(partnerTeams)
            .where(eq(partnerTeams.label, def.label))
            .limit(1);
          let teamId = existingTeam?.id;
          if (!teamId) {
            const [createdTeam] = await tx
              .insert(partnerTeams)
              .values({
                warehouseId: def.wh,
                label: def.label,
                boxerUserId: boxerId,
                demonstratorUserId: demoId,
                shareBasis: 50,
                effectiveFrom: firstOfMonthIso(-1),
              })
              .returning({ id: partnerTeams.id });
            teamId = createdTeam!.id;
          }
          await tx
            .update(users)
            .set({ partnerTeamId: teamId })
            .where(eq(users.id, boxerId));
          await tx
            .update(users)
            .set({ partnerTeamId: teamId })
            .where(eq(users.id, demoId));
          teamByLabel.set(def.label, { id: teamId, boxerId, demoId, warehouseId: def.wh });
        }

        // 5. Stok 3 warna + kartu stok masuk.
        const adminBdgId = userIdByEmail.get('admin@hanyym.id')!;
        const adminSbyId = userIdByEmail.get('admin.sby@hanyym.id')!;
        for (const [whKey, whId] of Object.entries(whByKey) as Array<['BDG' | 'SBY', string]>) {
          for (const variant of ['UNGU', 'HIJAU', 'BIRU'] as const) {
            const productId = productByVariant.get(variant)!;
            const stock = STOCK[whKey]![variant];
            await tx
              .insert(stockLevels)
              .values({
                warehouseId: whId,
                productId,
                qtyOnHand: stock.onHand,
                qtyQuarantine: stock.quarantine,
              })
              .onConflictDoUpdate({
                target: [stockLevels.warehouseId, stockLevels.productId],
                set: {
                  qtyOnHand: stock.onHand,
                  qtyQuarantine: stock.quarantine,
                  updatedAt: new Date(),
                },
              });
            await tx.insert(warehouseStockMovements).values({
              warehouseId: whId,
              productId,
              movementType: 'INBOUND_ACTUAL',
              qty: stock.onHand + stock.quarantine,
              referenceType: 'SEED_DEMO',
              movementDate: new Date(`${firstOfMonthIso()}T08:00:00Z`),
              createdBy: whKey === 'BDG' ? adminBdgId : adminSbyId,
              notes: 'Stok awal data demo',
            });
          }
        }

        // 6. Periode closing bulan berjalan (OPEN) untuk kedua gudang.
        const now = new Date();
        const year = now.getUTCFullYear();
        const month = now.getUTCMonth() + 1;
        const closingIdByWarehouse = new Map<string, string>();
        for (const whId of [whBdg, whSby]) {
          for (const closingNo of [1, 2] as const) {
            const bounds = computeClosingPeriodBounds(year, month, closingNo);
            await tx
              .insert(closingPeriods)
              .values({
                warehouseId: whId,
                year,
                month,
                closingNo,
                periodStart: bounds.periodStart,
                periodEnd: bounds.periodEnd,
                status: 'OPEN',
              })
              .onConflictDoNothing();
          }
          const periods = await tx
            .select({ id: closingPeriods.id, closingNo: closingPeriods.closingNo })
            .from(closingPeriods)
            .where(eq(closingPeriods.warehouseId, whId));
          const first = periods.find((p) => p.closingNo === 1);
          if (first) closingIdByWarehouse.set(whId, first.id);
        }

        // 7. Slot demo.
        const slotDefs = [
          {
            wh: whBdg,
            boxer: 'boxer@hanyym.id',
            status: 'OPEN' as const,
            target: 'WAREHOUSE_WIDE' as const,
            location: 'Kel. Sukajadi, Bandung',
            day: 2,
          },
          {
            wh: whBdg,
            boxer: 'boxer@hanyym.id',
            status: 'CLAIMED' as const,
            target: 'SPECIFIC_DEMONSTRATOR' as const,
            location: 'Kel. Cihampelas, Bandung',
            day: 4,
          },
          {
            wh: whBdg,
            boxer: 'boxer@hanyym.id',
            status: 'COMPLETED' as const,
            target: 'WAREHOUSE_WIDE' as const,
            location: 'Kel. Antapani, Bandung',
            day: -3,
          },
          {
            wh: whSby,
            boxer: 'boxer.sby@hanyym.id',
            status: 'OPEN' as const,
            target: 'WAREHOUSE_WIDE' as const,
            location: 'Kel. Rungkut, Surabaya',
            day: 3,
          },
        ];
        for (const slot of slotDefs) {
          const boxerId = userIdByEmail.get(slot.boxer)!;
          const demoId = slot.boxer.includes('sby')
            ? userIdByEmail.get('demonstrator.sby@hanyym.id')!
            : userIdByEmail.get('demonstrator@hanyym.id')!;
          await tx.insert(demoSlots).values({
            warehouseId: slot.wh,
            boxerId,
            locationAddress: slot.location,
            kelurahan: slot.location.split(',')[0]?.replace('Kel. ', '') ?? 'Sukajadi',
            kecamatan: slot.wh === whSby ? 'Surabaya' : 'Bandung',
            picName: 'PIC Demo',
            picPhone: '0812-1111-2222',
            demoDate: todayIso(slot.day),
            demoStartTime: new Date(`${todayIso(slot.day)}T09:00:00Z`),
            demoEndTime: new Date(`${todayIso(slot.day)}T12:00:00Z`),
            targetSharing: slot.target,
            targetDemonstratorId: slot.target === 'SPECIFIC_DEMONSTRATOR' ? demoId : null,
            status: slot.status,
            claimedBy: slot.status === 'OPEN' ? null : demoId,
            claimedAt: slot.status === 'OPEN' ? null : new Date(),
            completedAt: slot.status === 'COMPLETED' ? new Date() : null,
            notes: 'SEED_DEMO',
          });
        }

        // 8. Surat Pesanan contoh (aktif, pending, lunas, parsial).
        const bdgTeam = teamByLabel.get('asp-sri')!;
        const sbyTeam = teamByLabel.get('budi-rina')!;
        const coordinatorId = userIdByEmail.get('coordinator@hanyym.id')!;
        const deliveryId = userIdByEmail.get('delivery@hanyym.id')!;
        const closingBdg = closingIdByWarehouse.get(whBdg) ?? '';
        const closingSby = closingIdByWarehouse.get(whSby) ?? '';

        await seedOrders(tx, productByVariant, closingBdg, {
          spNumber: 'SP-DEMO-0001',
          warehouseId: whBdg,
          teamId: bdgTeam.id,
          boxerId: bdgTeam.boxerId,
          demonstratorId: bdgTeam.demoId,
          coordinatorId,
          customerName: 'Ibu Ratna Kusuma',
          customerAddress: 'Jl. Sukajadi No. 21',
          kelurahan: 'Sukajadi',
          kecamatan: 'Bandung',
          spType: 'CREDIT',
          tenor: 10,
          orderDate: firstOfMonthIso(),
          pjtDate: addMonthsClampedIso(firstOfMonthIso(), 1),
          status: 'ACTIVE',
          lines: [
            { variant: 'UNGU', qtyUnit: 2, priceTier: 'STANDARD_140K' },
            { variant: 'HIJAU', qtyUnit: 1, priceTier: 'STANDARD_140K' },
          ],
          paidPeriods: 2,
          createdBy: bdgTeam.demoId,
        });

        await seedOrders(tx, productByVariant, closingBdg, {
          spNumber: 'SP-DEMO-0002',
          warehouseId: whBdg,
          teamId: bdgTeam.id,
          boxerId: bdgTeam.boxerId,
          demonstratorId: bdgTeam.demoId,
          coordinatorId,
          customerName: 'Bapak Hendra Wijaya',
          customerAddress: 'Jl. Cihampelas No. 88',
          kelurahan: 'Cihampelas',
          kecamatan: 'Bandung',
          spType: 'CREDIT',
          tenor: 10,
          orderDate: todayIso(-2),
          pjtDate: addMonthsClampedIso(todayIso(-2), 1),
          status: 'PENDING_SP',
          lines: [{ variant: 'BIRU', qtyUnit: 2, priceTier: 'STANDARD_140K' }],
          createdBy: bdgTeam.demoId,
        });

        await seedOrders(tx, productByVariant, closingBdg, {
          spNumber: 'SP-DEMO-0003',
          warehouseId: whBdg,
          teamId: bdgTeam.id,
          boxerId: bdgTeam.boxerId,
          demonstratorId: bdgTeam.demoId,
          coordinatorId: null,
          customerName: 'Ibu Lestari Ningsih',
          customerAddress: 'Jl. Antapani No. 5',
          kelurahan: 'Antapani',
          kecamatan: 'Bandung',
          spType: 'CASH',
          tenor: 1,
          orderDate: todayIso(-6),
          pjtDate: todayIso(-5),
          status: 'PAID_OFF',
          lines: [{ variant: 'UNGU', qtyUnit: 1, priceTier: 'UMUM_100K' }],
          createdBy: bdgTeam.demoId,
        });

        await seedOrders(tx, productByVariant, closingBdg, {
          spNumber: 'SP-DEMO-0004',
          warehouseId: whBdg,
          teamId: bdgTeam.id,
          boxerId: bdgTeam.boxerId,
          demonstratorId: bdgTeam.demoId,
          coordinatorId,
          customerName: 'Bapak Yusuf Maulana',
          customerAddress: 'Jl. Buah Batu No. 42',
          kelurahan: 'Buah Batu',
          kecamatan: 'Bandung',
          spType: 'CREDIT',
          tenor: 10,
          orderDate: firstOfMonthIso(-1),
          pjtDate: firstOfMonthIso(),
          status: 'ACTIVE',
          lines: [{ variant: 'HIJAU', qtyUnit: 1, priceTier: 'STANDARD_140K' }],
          paidPeriods: 3,
          createdBy: bdgTeam.demoId,
        });

        await seedOrders(tx, productByVariant, closingSby, {
          spNumber: 'SP-DEMO-0005',
          warehouseId: whSby,
          teamId: sbyTeam.id,
          boxerId: sbyTeam.boxerId,
          demonstratorId: sbyTeam.demoId,
          coordinatorId: null,
          customerName: 'Ibu Wulan Sari',
          customerAddress: 'Jl. Rungkut Asri No. 10',
          kelurahan: 'Rungkut',
          kecamatan: 'Surabaya',
          spType: 'CREDIT',
          tenor: 10,
          orderDate: firstOfMonthIso(),
          pjtDate: addMonthsClampedIso(firstOfMonthIso(), 1),
          status: 'ACTIVE',
          lines: [{ variant: 'BIRU', qtyUnit: 2, priceTier: 'STANDARD_140K' }],
          paidPeriods: 1,
          createdBy: sbyTeam.demoId,
        });

        // 9. Kasbon 3 lajur contoh.
        const kasbonDefs = [
          {
            wh: whBdg,
            userId: bdgTeam.boxerId,
            teamId: bdgTeam.id,
            lane: 'OPS' as const,
            category: 'TRANSPORT',
            description: 'Transport operasional demo Bandung',
            amount: 250_000n,
            status: 'APPROVED' as const,
            receiptUrl: 'demo/receipt/transport-bdg.pdf',
          },
          {
            wh: whBdg,
            userId: bdgTeam.demoId,
            teamId: bdgTeam.id,
            lane: 'KASBON_TUNAI' as const,
            category: 'UANG_JALAN',
            description: 'Uang jalan demonstrator minggu pertama',
            amount: 500_000n,
            status: 'POSTED' as const,
            receiptUrl: null as string | null,
          },
          {
            wh: whBdg,
            userId: bdgTeam.boxerId,
            teamId: bdgTeam.id,
            lane: 'KASBON_BARANG' as const,
            category: 'SEABANK',
            description: 'Cicilan perangkat demo',
            amount: 750_000n,
            status: 'APPROVED' as const,
            receiptUrl: 'demo/receipt/seabank-bdg.pdf',
          },
          {
            wh: whSby,
            userId: sbyTeam.boxerId,
            teamId: sbyTeam.id,
            lane: 'OPS' as const,
            category: 'TRANSPORT',
            description: 'Transport operasional demo Surabaya',
            amount: 300_000n,
            status: 'POSTED' as const,
            receiptUrl: 'demo/receipt/transport-sby.pdf',
          },
        ];
        for (const k of kasbonDefs) {
          const closingId = k.wh === whBdg ? closingBdg : closingSby;
          if (!closingId) continue;
          await tx.insert(kasbonLedger).values({
            warehouseId: k.wh,
            userId: k.userId,
            partnerTeamId: k.teamId,
            closingIdTarget: closingId,
            lane: k.lane,
            category: k.category,
            description: k.description,
            amount: k.amount,
            entryDate: todayIso(-1),
            status: k.status,
            receiptUrl: k.receiptUrl,
            createdBy: k.userId,
            approvedBy: k.status === 'APPROVED' || k.status === 'POSTED' ? ownerId : null,
          });
        }

        // 10. Tindak lanjut penagihan contoh.
        const [pendingSp] = await tx
          .select({ id: salesOrders.id })
          .from(salesOrders)
          .where(eq(salesOrders.spNumber, 'SP-DEMO-0002'))
          .limit(1);
        if (pendingSp) {
          await tx.insert(collectionFollowups).values({
            spId: pendingSp.id,
            followupDate: todayIso(-1),
            method: 'PHONE',
            result: 'Konfirmasi jadwal JB, pelanggan minta dihubungi sore hari.',
            nextActionDate: todayIso(2),
            createdBy: deliveryId,
          });
        }

        return {
          seeded: true,
          message: 'Data demo berhasil dibuat.',
          accounts,
        };
      },
      { handle },
    );
  } finally {
    if (!externalHandle) {
      await handle.close();
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  seedDemoData()
    .then((res) => {
      console.log(res.message);
      console.log('Akun demo (semua password: ' + DEMO_PASSWORD + ', kecuali owner):');
      for (const acc of res.accounts) {
        console.log(`- ${acc.role.padEnd(14)} ${acc.email.padEnd(30)} ${acc.password}`);
      }
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
