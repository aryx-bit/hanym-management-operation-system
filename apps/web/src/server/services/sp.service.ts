import {
  and,
  archiveFolders,
  asc,
  collectionFollowups,
  demoSlots,
  desc,
  eq,
  extractRows,
  installmentAndCnLedger,
  installmentSchedules,
  isNull,
  partnerTeams,
  products,
  salesOrders,
  souvenirAllocations,
  spLineItems,
  spStakeholderFees,
  sql,
  stockLevels,
  warehouseStockMovements,
  warehouses,
  withScopedTx,
  writeAuditLog,
} from '@hanyym/db';
import {
  assertPermission,
  assertRepeatOrderMatch,
  assertTransition,
  assertWarehouseAccess,
  buildInstallmentSchedule,
  computeCreditToCashConversion,
  computeSalesOrderTotals,
  computeSouvenirTriggerIndex,
  ConflictError,
  NotFoundError,
  type PriceTier,
  type Rupiah,
  type SessionScope,
  SP_TRANSITIONS,
  type SpLineInput,
  type SpType,
  toRupiah,
  ValidationError,
} from '@hanyym/domain';

export async function listSalesOrders(scope: SessionScope) {
  assertPermission(scope, 'sales_orders:read');

  return withScopedTx(scope, async (tx) => {
    const orders = await tx
      .select()
      .from(salesOrders)
      .where(isNull(salesOrders.deletedAt))
      .orderBy(desc(salesOrders.orderDate), desc(salesOrders.createdAt))
      .limit(100);

    return orders;
  });
}

export async function getSalesOrderDetail(scope: SessionScope, spId: string) {
  assertPermission(scope, 'sales_orders:read');

  return withScopedTx(scope, async (tx) => {
    const [sp] = await tx
      .select()
      .from(salesOrders)
      .where(and(eq(salesOrders.id, spId), isNull(salesOrders.deletedAt)))
      .limit(1);

    if (!sp) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Surat Pesanan tidak ditemukan');
    }
    assertWarehouseAccess(scope, sp.warehouseId);

    const lines = await tx
      .select()
      .from(spLineItems)
      .where(eq(spLineItems.spId, sp.id))
      .orderBy(asc(spLineItems.createdAt));

    const fees = await tx
      .select()
      .from(spStakeholderFees)
      .where(eq(spStakeholderFees.spId, sp.id));

    const schedules = await tx
      .select()
      .from(installmentSchedules)
      .where(eq(installmentSchedules.spId, sp.id))
      .orderBy(asc(installmentSchedules.periodNo));

    const ledger = await tx
      .select()
      .from(installmentAndCnLedger)
      .where(eq(installmentAndCnLedger.spId, sp.id))
      .orderBy(asc(installmentAndCnLedger.entryDate), asc(installmentAndCnLedger.createdAt));

    const followups = await tx
      .select()
      .from(collectionFollowups)
      .where(eq(collectionFollowups.spId, sp.id))
      .orderBy(desc(collectionFollowups.followupDate));

    let totalPaid = 0n;
    let totalCn = 0n;
    let totalMinref = 0n;
    for (const entry of ledger) {
      if (entry.entryType === 'INSTALLMENT') totalPaid += entry.amount;
      if (entry.entryType === 'CN') totalCn += entry.amount;
      if (entry.entryType === 'MINREF') totalMinref += entry.amount;
    }

    const remainingPrincipal = sp.totalValue - totalPaid - totalCn - totalMinref;

    return {
      sp,
      lines,
      fees,
      schedules,
      ledger,
      followups,
      summary: {
        totalPaid,
        totalCn,
        totalMinref,
        remainingPrincipal: remainingPrincipal > 0n ? remainingPrincipal : 0n,
      },
    };
  });
}

export async function createSalesOrder(
  scope: SessionScope,
  input: {
    warehouseId?: string;
    demoSlotId?: string | null;
    partnerTeamId: string;
    parentSpId?: string | null;
    customerName: string;
    customerPhone?: string | null;
    customerAddress: string;
    kelurahan: string;
    kecamatan: string;
    coordinatorId?: string | null;
    collectorId?: string | null;
    spType: SpType;
    tenor: number;
    orderDate: string;
    pjtDate: string;
    scheduledJbDate: string;
    notes?: string | null;
    lines: Array<{
      variant: 'UNGU' | 'HIJAU' | 'BIRU';
      qtyUnit: number;
      priceTier: PriceTier;
      unitPrice?: string | number;
      priceNote?: string | null;
    }>;
    stakeholderFees?: Array<{
      stakeholderType: 'FIELD' | 'COORDINATOR';
      stakeholderName: string;
      stakeholderId?: string | null;
      amount: string | number;
      notes?: string | null;
    }>;
  },
) {
  assertPermission(scope, 'sales_orders:create');

  const warehouseId = scope.role === 'OWNER' ? input.warehouseId : scope.warehouseId;
  if (!warehouseId) {
    throw new ValidationError('WAREHOUSE_REQUIRED', 'Gudang wajib diisi');
  }
  assertWarehouseAccess(scope, warehouseId);

  return withScopedTx(scope, async (tx) => {
    const [team] = await tx
      .select()
      .from(partnerTeams)
      .where(eq(partnerTeams.id, input.partnerTeamId))
      .limit(1);

    if (!team || team.warehouseId !== warehouseId) {
      throw new ValidationError('PARTNER_TEAM_INCOMPLETE', 'Pasangan tim tidak ditemukan di gudang ini');
    }

    if (input.parentSpId) {
      const [parent] = await tx
        .select()
        .from(salesOrders)
        .where(eq(salesOrders.id, input.parentSpId))
        .limit(1);
      if (!parent) {
        throw new NotFoundError('RESOURCE_NOT_FOUND', 'SP induk Repeat Order tidak ditemukan');
      }
      assertRepeatOrderMatch(
        {
          warehouseId: parent.warehouseId,
          customerName: parent.customerName,
          customerAddress: parent.customerAddress,
        },
        {
          warehouseId,
          customerName: input.customerName,
          customerAddress: input.customerAddress,
        },
      );
    }

    const allProducts = await tx.select().from(products);
    const productByVariant = new Map(allProducts.map((p) => [p.variant, p.id]));

    const lineInputs: SpLineInput[] = input.lines.map((l) => {
      const productId = productByVariant.get(l.variant);
      if (!productId) {
        throw new ValidationError('PRODUCT_NOT_FOUND', `Produk varian ${l.variant} belum terdaftar`);
      }
      return {
        productId,
        variant: l.variant,
        qtyUnit: l.qtyUnit,
        priceTier: l.priceTier,
        unitPrice: l.unitPrice !== undefined ? toRupiah(l.unitPrice) : undefined,
        priceNote: l.priceNote ?? null,
        isPending: true,
      };
    });

    const computed = computeSalesOrderTotals({
      spType: input.spType,
      tenor: input.tenor,
      lines: lineInputs,
    });

    const seqRes = await tx.execute(sql`SELECT nextval('sp_number_seq')::text AS seq`);
    const seqNo = extractRows<{ seq: string }>(seqRes)[0]?.seq ?? '1';
    const [yyyy, mm] = input.orderDate.split('-');
    const spNumber = `SP-${yyyy}-${mm}-${seqNo.padStart(5, '0')}`;

    const [createdSp] = await tx
      .insert(salesOrders)
      .values({
        spNumber,
        warehouseId,
        demoSlotId: input.demoSlotId ?? null,
        boxerId: team.boxerUserId,
        demonstratorId: team.demonstratorUserId,
        partnerTeamId: team.id,
        parentSpId: input.parentSpId ?? null,
        customerName: input.customerName.trim(),
        customerPhone: input.customerPhone?.trim() || null,
        customerAddress: input.customerAddress.trim(),
        kelurahan: input.kelurahan.trim(),
        kecamatan: input.kecamatan.trim(),
        coordinatorId: input.coordinatorId ?? null,
        collectorId: input.collectorId ?? null,
        spType: input.spType,
        tenor: input.tenor,
        monthlyInstallment: computed.monthlyInstallment,
        totalValue: computed.totalValue,
        status: 'PENDING_SP',
        orderDate: input.orderDate,
        pjtDate: input.pjtDate,
        scheduledJbDate: input.scheduledJbDate,
        notes: input.notes?.trim() || null,
        createdBy: scope.userId,
      })
      .returning();

    await tx.insert(spLineItems).values(
      computed.lines.map((line) => ({
        spId: createdSp!.id,
        productId: line.productId,
        variant: line.variant,
        qtyUnit: line.qtyUnit,
        unitPrice: line.unitPrice,
        priceTier: line.priceTier,
        priceNote: line.priceNote,
        lineMonthly: line.lineMonthly,
        lineTotal: line.lineTotal,
        isPending: true,
      })),
    );

    if (input.stakeholderFees && input.stakeholderFees.length > 0) {
      for (const fee of input.stakeholderFees) {
        if (fee.stakeholderType === 'COORDINATOR' && !input.coordinatorId) {
          throw new ValidationError(
            'COORDINATOR_REQUIRED',
            'Fee koordinator hanya boleh dibuat bila coordinator_id pada SP terisi',
          );
        }
        await tx.insert(spStakeholderFees).values({
          spId: createdSp!.id,
          stakeholderType: fee.stakeholderType,
          stakeholderName: fee.stakeholderName.trim(),
          stakeholderId: fee.stakeholderId ?? null,
          amount: toRupiah(fee.amount),
          notes: fee.notes?.trim() || null,
        });
      }
    }

    if (input.demoSlotId) {
      await tx
        .update(demoSlots)
        .set({
          status: 'COMPLETED',
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(demoSlots.id, input.demoSlotId), eq(demoSlots.status, 'CLAIMED')));
    }

    const [wh] = await tx.select().from(warehouses).where(eq(warehouses.id, warehouseId)).limit(1);
    if (wh) {
      const closingNo = Number(input.orderDate.slice(8, 10)) <= 15 ? 1 : 2;
      const folderPath = `/HANYYM-Archive/${wh.code}/${yyyy}/${mm}/Closing-${closingNo}/01-SP-dan-Bukti-Kirim/${spNumber}`;
      await tx
        .insert(archiveFolders)
        .values({
          warehouseId,
          closingId: null,
          folderPath,
        })
        .onConflictDoNothing();
    }

    await writeAuditLog(tx, {
      scope,
      warehouseId,
      entity: 'sales_orders',
      entityId: createdSp!.id,
      action: 'CREATE',
      after: {
        spNumber,
        totalValue: computed.totalValue.toString(),
        status: 'PENDING_SP',
      },
    });

    return createdSp!;
  });
}

export async function transitionSalesOrderStatus(
  scope: SessionScope,
  spId: string,
  input: {
    action: 'PREPARE_DISPATCH' | 'ACTIVATE_JB' | 'CANCEL_GAJADI' | 'RESCHEDULE_JB' | 'CONVERT_TO_CASH';
    suratJalanUrl?: string;
    reason?: string;
    newScheduledJbDate?: string;
    discountAmount?: string | number;
    targetSpType?: 'CASH' | 'CASH_TEMPO';
  },
) {
  return withScopedTx(scope, async (tx) => {
    const [sp] = await tx
      .select()
      .from(salesOrders)
      .where(and(eq(salesOrders.id, spId), isNull(salesOrders.deletedAt)))
      .for('update');

    if (!sp) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Surat Pesanan tidak ditemukan');
    }
    assertWarehouseAccess(scope, sp.warehouseId);

    const lines = await tx.select().from(spLineItems).where(eq(spLineItems.spId, sp.id));

    if (input.action === 'RESCHEDULE_JB') {
      assertPermission(scope, 'sales_orders:update');
      if (sp.status !== 'PENDING_SP') {
        throw new ConflictError('INVALID_TRANSITION', 'Hanya SP berstatus PENDING_SP yang dapat dijadwalkan ulang JB');
      }
      if (!input.newScheduledJbDate) {
        throw new ValidationError('JB_DATE_REQUIRED', 'Tanggal jadwal JB baru wajib diisi');
      }
      const [updated] = await tx
        .update(salesOrders)
        .set({
          scheduledJbDate: input.newScheduledJbDate,
          notes: input.reason ? `${sp.notes ? `${sp.notes} | ` : ''}Reschedule JB: ${input.reason}` : sp.notes,
          updatedAt: new Date(),
        })
        .where(eq(salesOrders.id, sp.id))
        .returning();

      await writeAuditLog(tx, {
        scope,
        warehouseId: sp.warehouseId,
        entity: 'sales_orders',
        entityId: sp.id,
        action: 'RESCHEDULE_JB',
        before: { scheduledJbDate: sp.scheduledJbDate },
        after: { scheduledJbDate: input.newScheduledJbDate, reason: input.reason },
      });
      return updated!;
    }

    if (input.action === 'CONVERT_TO_CASH') {
      if (scope.role !== 'ADMIN' && scope.role !== 'OWNER') {
        throw new ConflictError('FORBIDDEN_ROLE', 'Hanya ADMIN atau OWNER yang boleh mengonversi skema SP');
      }
      const existingLedger = await tx
        .select()
        .from(installmentAndCnLedger)
        .where(and(eq(installmentAndCnLedger.spId, sp.id), eq(installmentAndCnLedger.entryType, 'INSTALLMENT')))
        .limit(1);

      const discount: Rupiah = toRupiah(input.discountAmount ?? 0);
      const converted = computeCreditToCashConversion({
        oldTotalValue: sp.totalValue,
        discountAmount: discount,
        hasInstallments: existingLedger.length > 0,
        targetType: input.targetSpType ?? 'CASH_TEMPO',
      });

      const [updated] = await tx
        .update(salesOrders)
        .set({
          spType: converted.newSpType,
          tenor: converted.newTenor,
          monthlyInstallment: converted.newMonthlyInstallment,
          totalValue: converted.newTotalValue,
          updatedAt: new Date(),
        })
        .where(eq(salesOrders.id, sp.id))
        .returning();

      await writeAuditLog(tx, {
        scope,
        warehouseId: sp.warehouseId,
        entity: 'sales_orders',
        entityId: sp.id,
        action: 'CONVERT_TO_CASH',
        before: { spType: sp.spType, totalValue: sp.totalValue.toString() },
        after: { spType: converted.newSpType, totalValue: converted.newTotalValue.toString() },
      });
      return updated!;
    }

    if (input.action === 'PREPARE_DISPATCH') {
      if (scope.role !== 'ADMIN' && scope.role !== 'OWNER') {
        throw new ConflictError('FORBIDDEN_ROLE', 'Hanya ADMIN/OWNER yang dapat menyiapkan pengiriman SP');
      }
      assertTransition(SP_TRANSITIONS, sp.status, 'READY_DISPATCH');

      for (const line of lines) {
        const [stock] = await tx
          .select()
          .from(stockLevels)
          .where(and(eq(stockLevels.warehouseId, sp.warehouseId), eq(stockLevels.productId, line.productId)))
          .for('update');
        if (!stock || stock.qtyOnHand < line.qtyUnit) {
          throw new ConflictError(
            'STOCK_INSUFFICIENT',
            `Stok varian ${line.variant} tidak mencukupi untuk SP ${sp.spNumber}`,
          );
        }
      }

      const [updated] = await tx
        .update(salesOrders)
        .set({ status: 'READY_DISPATCH', updatedAt: new Date() })
        .where(eq(salesOrders.id, sp.id))
        .returning();

      await writeAuditLog(tx, {
        scope,
        warehouseId: sp.warehouseId,
        entity: 'sales_orders',
        entityId: sp.id,
        action: 'PREPARE_DISPATCH',
        before: { status: sp.status },
        after: { status: 'READY_DISPATCH' },
      });
      return updated!;
    }

    if (input.action === 'ACTIVATE_JB') {
      assertPermission(scope, 'inventory:write');
      assertTransition(SP_TRANSITIONS, sp.status, 'ACTIVE');

      if (!input.suratJalanUrl || input.suratJalanUrl.trim().length === 0) {
        throw new ValidationError(
          'SURAT_JALAN_PHOTO_REQUIRED',
          'Aktivasi JB wajib menyertakan foto/bukti Surat Jalan pengiriman',
        );
      }

      for (const line of lines) {
        const [stock] = await tx
          .select()
          .from(stockLevels)
          .where(and(eq(stockLevels.warehouseId, sp.warehouseId), eq(stockLevels.productId, line.productId)))
          .for('update');
        if (!stock || stock.qtyOnHand < line.qtyUnit) {
          throw new ConflictError('STOCK_INSUFFICIENT', `Stok varian ${line.variant} tidak mencukupi`);
        }

        await tx
          .update(stockLevels)
          .set({
            qtyOnHand: stock.qtyOnHand - line.qtyUnit,
            updatedAt: new Date(),
          })
          .where(and(eq(stockLevels.warehouseId, sp.warehouseId), eq(stockLevels.productId, line.productId)));

        await tx.insert(warehouseStockMovements).values({
          warehouseId: sp.warehouseId,
          productId: line.productId,
          movementType: 'OUTBOUND_JB',
          qty: line.qtyUnit,
          referenceType: 'SP',
          referenceId: sp.id,
          photoUrl: input.suratJalanUrl.trim(),
          createdBy: scope.userId,
          notes: `JB SP ${sp.spNumber}`,
        });
      }

      await tx
        .update(spLineItems)
        .set({ isPending: false })
        .where(eq(spLineItems.spId, sp.id));

      const scheduleRows = buildInstallmentSchedule(sp.pjtDate, sp.monthlyInstallment, sp.tenor);
      for (const s of scheduleRows) {
        await tx
          .insert(installmentSchedules)
          .values({
            spId: sp.id,
            periodNo: s.periodNo,
            dueDate: s.dueDate,
            expectedAmount: s.expectedAmount,
            paidAmount: sp.spType === 'CASH' ? s.expectedAmount : 0n,
            status: sp.spType === 'CASH' ? 'PAID' : 'UNPAID',
            paidAt: sp.spType === 'CASH' ? new Date() : null,
          })
          .onConflictDoNothing();
      }

      const nextStatus = sp.spType === 'CASH' ? 'PAID_OFF' : 'ACTIVE';
      const [updated] = await tx
        .update(salesOrders)
        .set({
          status: nextStatus,
          activatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(salesOrders.id, sp.id))
        .returning();

      // Cek pemicu siklus suvenir 200 unit kumulatif per gudang
      const soldRes = await tx.execute(sql`
        SELECT COALESCE(SUM(qty), 0)::int AS total_sold
        FROM warehouse_stock_movements
        WHERE warehouse_id = ${sp.warehouseId}::uuid
          AND movement_type = 'OUTBOUND_JB'
      `);
      const totalSold = Number(extractRows<{ total_sold: number }>(soldRes)[0]?.total_sold ?? 0);
      const triggerIdx = computeSouvenirTriggerIndex(totalSold);
      for (let i = 1; i <= triggerIdx; i += 1) {
        await tx
          .insert(souvenirAllocations)
          .values({
            warehouseId: sp.warehouseId,
            triggerIndex: i,
            unitsTriggered: i * 200,
            souvenirType: 'PAKET_PROMOSI_200_UNIT',
            recipientTeamId: sp.partnerTeamId,
            status: 'ALLOCATED',
          })
          .onConflictDoNothing();
      }

      await writeAuditLog(tx, {
        scope,
        warehouseId: sp.warehouseId,
        entity: 'sales_orders',
        entityId: sp.id,
        action: 'ACTIVATE_JB',
        before: { status: sp.status },
        after: { status: nextStatus, suratJalanUrl: input.suratJalanUrl },
      });

      return updated!;
    }

    // CANCEL_GAJADI
    if (scope.role !== 'ADMIN' && scope.role !== 'OWNER') {
      throw new ConflictError('FORBIDDEN_ROLE', 'Hanya ADMIN/OWNER yang dapat mencatat GAJADI');
    }
    assertTransition(SP_TRANSITIONS, sp.status, 'GAJADI');

    const [updated] = await tx
      .update(salesOrders)
      .set({
        status: 'GAJADI',
        notes: input.reason ? `${sp.notes ? `${sp.notes} | ` : ''}GAJADI: ${input.reason}` : sp.notes,
        updatedAt: new Date(),
      })
      .where(eq(salesOrders.id, sp.id))
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId: sp.warehouseId,
      entity: 'sales_orders',
      entityId: sp.id,
      action: 'CANCEL_GAJADI',
      before: { status: sp.status },
      after: { status: 'GAJADI', reason: input.reason },
    });

    return updated!;
  });
}
