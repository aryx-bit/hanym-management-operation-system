import {
  and,
  asc,
  closingPeriods,
  collectionFollowups,
  eq,
  installmentAndCnLedger,
  installmentSchedules,
  isNull,
  kasbonLedger,
  partnerTeams,
  salesOrders,
  withScopedTx,
  writeAuditLog,
} from '@hanyym/db';
import {
  assertPermission,
  assertTransition,
  assertWarehouseAccess,
  ConflictError,
  computeRemainingPrincipal,
  NotFoundError,
  type SessionScope,
  SP_TRANSITIONS,
  splitMinref5050,
  toRupiah,
  ValidationError,
  validateCnAmount,
  validateInstallmentPayment,
  validateWriteOffEligibility,
} from '@hanyym/domain';

async function loadSpBalancesForUpdate(
  tx: Parameters<Parameters<typeof withScopedTx>[1]>[0],
  scope: SessionScope,
  spId: string,
) {
  const [sp] = await tx
    .select()
    .from(salesOrders)
    .where(and(eq(salesOrders.id, spId), isNull(salesOrders.deletedAt)))
    .for('update');

  if (!sp) {
    throw new NotFoundError('RESOURCE_NOT_FOUND', 'Surat Pesanan tidak ditemukan');
  }
  assertWarehouseAccess(scope, sp.warehouseId);

  const ledger = await tx
    .select()
    .from(installmentAndCnLedger)
    .where(eq(installmentAndCnLedger.spId, sp.id));

  let totalInstallmentsPaid = 0n;
  let totalCn = 0n;
  let totalMinref = 0n;
  for (const row of ledger) {
    if (row.entryType === 'INSTALLMENT') totalInstallmentsPaid += row.amount;
    if (row.entryType === 'CN') totalCn += row.amount;
    if (row.entryType === 'MINREF') totalMinref += row.amount;
  }

  const remainingPrincipal = computeRemainingPrincipal({
    totalValue: sp.totalValue,
    totalInstallmentsPaid,
    totalCn,
    totalMinref,
  });

  return { sp, remainingPrincipal };
}

export async function recordInstallmentPayment(
  scope: SessionScope,
  input: {
    spId: string;
    closingId: string;
    periodNo: number;
    amount: string | number;
    entryDate?: string;
    earlyPayoff?: boolean;
  },
) {
  assertPermission(scope, 'installments:create');
  const paymentAmount = toRupiah(input.amount);

  return withScopedTx(scope, async (tx) => {
    const { sp, remainingPrincipal } = await loadSpBalancesForUpdate(tx, scope, input.spId);

    if (sp.status !== 'ACTIVE' && sp.status !== 'PARTIAL_MINREF') {
      throw new ConflictError('SP_NOT_ACTIVE', 'Setoran hanya dapat dicatat pada SP berstatus ACTIVE atau PARTIAL_MINREF');
    }

    const [sched] = await tx
      .select()
      .from(installmentSchedules)
      .where(and(eq(installmentSchedules.spId, sp.id), eq(installmentSchedules.periodNo, input.periodNo)))
      .for('update');

    if (!sched) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', `Jadwal angsuran bulan ke-${input.periodNo} tidak ditemukan`);
    }
    if (sched.status === 'PAID') {
      throw new ConflictError('PERIOD_ALREADY_PAID', `Periode angsuran ke-${input.periodNo} sudah lunas`);
    }

    const validated = validateInstallmentPayment({
      paymentAmount,
      remainingPrincipal,
    });

    const [ledgerRow] = await tx
      .insert(installmentAndCnLedger)
      .values({
        spId: sp.id,
        closingId: input.closingId,
        entryType: 'INSTALLMENT',
        periodNo: input.periodNo,
        amount: paymentAmount,
        entryDate: input.entryDate ?? new Date().toISOString().slice(0, 10),
        collectorId: scope.userId,
        createdBy: scope.userId,
      })
      .returning();

    const newPaidAmount = sched.paidAmount + paymentAmount;
    const newSchedStatus = newPaidAmount >= sched.expectedAmount || validated.isPaidOff ? 'PAID' : 'PARTIAL';

    await tx
      .update(installmentSchedules)
      .set({
        paidAmount: newPaidAmount,
        status: newSchedStatus,
        paidAt: new Date(),
        settledBy: input.earlyPayoff ? 'EARLY_PAYOFF' : null,
      })
      .where(eq(installmentSchedules.id, sched.id));

    if (validated.isPaidOff) {
      assertTransition(SP_TRANSITIONS, sp.status, 'PAID_OFF');
      await tx
        .update(salesOrders)
        .set({ status: 'PAID_OFF', updatedAt: new Date() })
        .where(eq(salesOrders.id, sp.id));

      await tx
        .update(installmentSchedules)
        .set({ status: 'PAID', settledBy: 'EARLY_PAYOFF', paidAt: new Date() })
        .where(and(eq(installmentSchedules.spId, sp.id), eq(installmentSchedules.status, 'UNPAID')));
    }

    await writeAuditLog(tx, {
      scope,
      warehouseId: sp.warehouseId,
      entity: 'installment_and_cn_ledger',
      entityId: ledgerRow!.id,
      action: 'INSTALLMENT_PAYMENT',
      after: {
        spId: sp.id,
        periodNo: input.periodNo,
        amount: paymentAmount.toString(),
        isPaidOff: validated.isPaidOff,
      },
    });

    return { ledger: ledgerRow!, isPaidOff: validated.isPaidOff, newRemainingPrincipal: validated.newRemainingPrincipal };
  });
}

export async function createCnEntry(
  scope: SessionScope,
  input: {
    spId: string;
    closingId: string;
    amount?: string | number;
    reason: string;
    entryDate?: string;
  },
) {
  assertPermission(scope, 'cn_minref:approve');

  return withScopedTx(scope, async (tx) => {
    const { sp, remainingPrincipal } = await loadSpBalancesForUpdate(tx, scope, input.spId);
    assertTransition(SP_TRANSITIONS, sp.status, 'CN_CANCELLED');

    const cnAmount = input.amount !== undefined ? toRupiah(input.amount) : remainingPrincipal;
    validateCnAmount(cnAmount, remainingPrincipal, input.reason);

    const [created] = await tx
      .insert(installmentAndCnLedger)
      .values({
        spId: sp.id,
        closingId: input.closingId,
        entryType: 'CN',
        amount: cnAmount,
        entryDate: input.entryDate ?? new Date().toISOString().slice(0, 10),
        reason: input.reason.trim(),
        approvedBy: scope.userId,
        createdBy: scope.userId,
      })
      .returning();

    await tx
      .update(salesOrders)
      .set({ status: 'CN_CANCELLED', updatedAt: new Date() })
      .where(eq(salesOrders.id, sp.id));

    await writeAuditLog(tx, {
      scope,
      warehouseId: sp.warehouseId,
      entity: 'installment_and_cn_ledger',
      entityId: created!.id,
      action: 'CREATE_CN',
      before: { spStatus: sp.status },
      after: { spStatus: 'CN_CANCELLED', cnAmount: cnAmount.toString(), reason: input.reason },
    });

    return created!;
  });
}

export async function createMinrefEntry(
  scope: SessionScope,
  input: {
    spId: string;
    closingId: string;
    amount: string | number;
    reason: string;
    entryDate?: string;
    crossMonthReason?: string;
  },
) {
  assertPermission(scope, 'cn_minref:approve');
  const minrefAmount = toRupiah(input.amount);

  return withScopedTx(scope, async (tx) => {
    const { sp, remainingPrincipal } = await loadSpBalancesForUpdate(tx, scope, input.spId);
    assertTransition(SP_TRANSITIONS, sp.status, 'PARTIAL_MINREF');

    const [team] = await tx
      .select()
      .from(partnerTeams)
      .where(eq(partnerTeams.id, sp.partnerTeamId))
      .limit(1);

    if (!team || !team.isActive) {
      throw new ConflictError('PARTNER_TEAM_INCOMPLETE', 'Pasangan tim SP tidak aktif atau tidak lengkap');
    }

    const [closing] = await tx
      .select()
      .from(closingPeriods)
      .where(eq(closingPeriods.id, input.closingId))
      .limit(1);
    if (!closing) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Periode closing tidak ditemukan');
    }

    const { boxerShare, demonstratorShare } = splitMinref5050(minrefAmount, remainingPrincipal);
    const entryDate = input.entryDate ?? closing.periodEnd;

    const [minrefRow] = await tx
      .insert(installmentAndCnLedger)
      .values({
        spId: sp.id,
        closingId: input.closingId,
        entryType: 'MINREF',
        amount: minrefAmount,
        entryDate,
        reason: input.reason.trim(),
        approvedBy: scope.userId,
        createdBy: scope.userId,
      })
      .returning();

    await tx.insert(kasbonLedger).values([
      {
        warehouseId: sp.warehouseId,
        userId: team.boxerUserId,
        partnerTeamId: team.id,
        closingIdTarget: input.closingId,
        lane: 'KASBON_BARANG',
        category: 'MINREF_SHARE',
        description: `Porsi 50% MINREF SP ${sp.spNumber} (Boxer)`,
        amount: boxerShare,
        entryDate,
        crossMonthReason: input.crossMonthReason ?? null,
        status: 'APPROVED',
        referenceType: 'MINREF',
        referenceId: minrefRow!.id,
        createdBy: scope.userId,
        approvedBy: scope.userId,
      },
      {
        warehouseId: sp.warehouseId,
        userId: team.demonstratorUserId,
        partnerTeamId: team.id,
        closingIdTarget: input.closingId,
        lane: 'KASBON_BARANG',
        category: 'MINREF_SHARE',
        description: `Porsi 50% MINREF SP ${sp.spNumber} (Demonstrator)`,
        amount: demonstratorShare,
        entryDate,
        crossMonthReason: input.crossMonthReason ?? null,
        status: 'APPROVED',
        referenceType: 'MINREF',
        referenceId: minrefRow!.id,
        createdBy: scope.userId,
        approvedBy: scope.userId,
      },
    ]);

    const nextSpStatus = remainingPrincipal - minrefAmount === 0n ? 'PAID_OFF' : 'PARTIAL_MINREF';
    await tx
      .update(salesOrders)
      .set({ status: nextSpStatus, updatedAt: new Date() })
      .where(eq(salesOrders.id, sp.id));

    await writeAuditLog(tx, {
      scope,
      warehouseId: sp.warehouseId,
      entity: 'installment_and_cn_ledger',
      entityId: minrefRow!.id,
      action: 'CREATE_MINREF_50_50',
      after: {
        minrefAmount: minrefAmount.toString(),
        boxerShare: boxerShare.toString(),
        demonstratorShare: demonstratorShare.toString(),
      },
    });

    return { minref: minrefRow!, boxerShare, demonstratorShare };
  });
}

export async function createOwnerWriteOff(
  scope: SessionScope,
  input: {
    spId: string;
    closingId: string;
    reason: string;
  },
) {
  assertPermission(scope, 'write_off:create');

  return withScopedTx(scope, async (tx) => {
    const { sp, remainingPrincipal } = await loadSpBalancesForUpdate(tx, scope, input.spId);

    const orderDate = new Date(sp.orderDate);
    const now = new Date();
    const monthsPastOrder =
      (now.getUTCFullYear() - orderDate.getUTCFullYear()) * 12 +
      (now.getUTCMonth() - orderDate.getUTCMonth());

    validateWriteOffEligibility({
      actorRole: scope.role,
      monthsPastOrder,
      remainingPrincipal,
      reason: input.reason,
    });

    assertTransition(SP_TRANSITIONS, sp.status, 'WRITTEN_OFF');

    const [created] = await tx
      .insert(installmentAndCnLedger)
      .values({
        spId: sp.id,
        closingId: input.closingId,
        entryType: 'WRITE_OFF',
        amount: remainingPrincipal,
        reason: input.reason.trim(),
        approvedBy: scope.userId,
        createdBy: scope.userId,
      })
      .returning();

    await tx
      .update(salesOrders)
      .set({ status: 'WRITTEN_OFF', updatedAt: new Date() })
      .where(eq(salesOrders.id, sp.id));

    await writeAuditLog(tx, {
      scope,
      warehouseId: sp.warehouseId,
      entity: 'installment_and_cn_ledger',
      entityId: created!.id,
      action: 'WRITE_OFF',
      after: { spId: sp.id, amount: remainingPrincipal.toString(), reason: input.reason },
    });

    return created!;
  });
}

export async function recordCollectionFollowup(
  scope: SessionScope,
  input: {
    spId: string;
    followupDate: string;
    method: 'PHONE' | 'VISIT' | 'LETTER' | 'LEGAL';
    result: string;
    nextActionDate?: string | null;
  },
) {
  assertPermission(scope, 'installments:create');
  if (input.result.trim().length < 3) {
    throw new ValidationError('RESULT_REQUIRED', 'Hasil tindak lanjut penagihan wajib diisi');
  }

  return withScopedTx(scope, async (tx) => {
    const [sp] = await tx.select().from(salesOrders).where(eq(salesOrders.id, input.spId)).limit(1);
    if (!sp) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'SP tidak ditemukan');
    }
    assertWarehouseAccess(scope, sp.warehouseId);

    const [created] = await tx
      .insert(collectionFollowups)
      .values({
        spId: sp.id,
        followupDate: input.followupDate,
        method: input.method,
        result: input.result.trim(),
        nextActionDate: input.nextActionDate || null,
        createdBy: scope.userId,
      })
      .returning();

    return created!;
  });
}

export async function listOverdueHorizontalLedger(scope: SessionScope) {
  assertPermission(scope, 'sales_orders:read');

  return withScopedTx(scope, async (tx) => {
    const orders = await tx
      .select()
      .from(salesOrders)
      .where(and(isNull(salesOrders.deletedAt), eq(salesOrders.spType, 'CREDIT')))
      .orderBy(asc(salesOrders.orderDate))
      .limit(100);

    const result = [];
    for (const sp of orders) {
      const schedules = await tx
        .select()
        .from(installmentSchedules)
        .where(eq(installmentSchedules.spId, sp.id))
        .orderBy(asc(installmentSchedules.periodNo));

      const followups = await tx
        .select()
        .from(collectionFollowups)
        .where(eq(collectionFollowups.spId, sp.id))
        .orderBy(asc(collectionFollowups.followupDate));

      let paidSum = 0n;
      let oldestUnpaidDue: string | null = null;
      for (const s of schedules) {
        paidSum += s.paidAmount;
        if (s.status !== 'PAID' && !oldestUnpaidDue) {
          oldestUnpaidDue = s.dueDate;
        }
      }

      const remaining = sp.totalValue - paidSum;
      const daysOverdue = oldestUnpaidDue
        ? Math.max(
            0,
            Math.floor((Date.now() - new Date(oldestUnpaidDue).getTime()) / (24 * 3600 * 1000)),
          )
        : 0;

      result.push({
        sp,
        schedules,
        remainingPrincipal: remaining > 0n ? remaining : 0n,
        daysOverdue,
        latestFollowup: followups[followups.length - 1] ?? null,
      });
    }

    return result;
  });
}
