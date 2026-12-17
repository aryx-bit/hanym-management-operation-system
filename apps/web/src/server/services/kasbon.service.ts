import {
  asc,
  closingPeriods,
  desc,
  eq,
  kasbonInstallmentPlans,
  kasbonLedger,
  partnerTeams,
  users,
  withScopedTx,
  writeAuditLog,
} from '@hanyym/db';
import {
  assertKasbonApprovalAuthority,
  assertPermission,
  assertTransition,
  assertWarehouseAccess,
  buildKasbonInstallmentAmounts,
  ConflictError,
  ForbiddenError,
  KASBON_TRANSITIONS,
  type KasbonLane,
  NotFoundError,
  type SessionScope,
  toRupiah,
  ValidationError,
  validateKasbonEntry,
} from '@hanyym/domain';

export async function listKasbonEntries(scope: SessionScope) {
  assertPermission(scope, 'kasbon:read');

  return withScopedTx(scope, async (tx) => {
    const rows = await tx
      .select({
        kasbon: kasbonLedger,
        userFullName: users.fullName,
        periodYear: closingPeriods.year,
        periodMonth: closingPeriods.month,
        periodClosingNo: closingPeriods.closingNo,
      })
      .from(kasbonLedger)
      .innerJoin(users, eq(users.id, kasbonLedger.userId))
      .innerJoin(closingPeriods, eq(closingPeriods.id, kasbonLedger.closingIdTarget))
      .orderBy(desc(kasbonLedger.entryDate), desc(kasbonLedger.createdAt))
      .limit(150);

    const plans = await tx
      .select()
      .from(kasbonInstallmentPlans)
      .orderBy(desc(kasbonInstallmentPlans.createdAt));

    const filtered =
      scope.role === 'BOXER' || scope.role === 'DEMONSTRATOR'
        ? rows.filter((r) => r.kasbon.userId === scope.userId)
        : rows;

    return {
      entries: filtered.map((r) => ({
        ...r.kasbon,
        userFullName: r.userFullName,
        targetPeriodLabel: `${r.periodYear}-${String(r.periodMonth).padStart(2, '0')} C${r.periodClosingNo}`,
      })),
      plans,
    };
  });
}

export async function createKasbonEntry(
  scope: SessionScope,
  input: {
    warehouseId?: string;
    userId?: string;
    partnerTeamId?: string;
    closingIdTarget: string;
    lane: KasbonLane;
    category: string;
    description: string;
    amount: string | number;
    entryDate: string;
    crossMonthReason?: string | null;
    receiptUrl?: string | null;
  },
) {
  assertPermission(scope, 'kasbon:create');

  const isSelfRole = scope.role === 'BOXER' || scope.role === 'DEMONSTRATOR';
  const targetUserId = isSelfRole ? scope.userId : (input.userId ?? scope.userId);
  if (isSelfRole && input.userId && input.userId !== scope.userId) {
    throw new ForbiddenError('FORBIDDEN_ROLE', 'Partner hanya dapat mengajukan kasbon untuk dirinya sendiri');
  }

  const amount = toRupiah(input.amount);

  return withScopedTx(scope, async (tx) => {
    const [targetUser] = await tx.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!targetUser || !targetUser.warehouseId) {
      throw new ValidationError('USER_INVALID', 'Partner pemilik kasbon tidak valid');
    }
    assertWarehouseAccess(scope, targetUser.warehouseId);

    const teamId = input.partnerTeamId ?? targetUser.partnerTeamId;
    if (!teamId) {
      throw new ValidationError(
        'PARTNER_TEAM_REQUIRED',
        'Partner belum tergabung dalam pasangan tim (partner_teams)',
      );
    }

    const [team] = await tx.select().from(partnerTeams).where(eq(partnerTeams.id, teamId)).limit(1);
    if (!team) {
      throw new ValidationError('PARTNER_TEAM_REQUIRED', 'Pasangan tim tidak ditemukan');
    }

    const [closing] = await tx
      .select()
      .from(closingPeriods)
      .where(eq(closingPeriods.id, input.closingIdTarget))
      .limit(1);

    if (!closing || closing.warehouseId !== targetUser.warehouseId) {
      throw new ValidationError('KASBON_TARGET_REQUIRED', 'Periode closing target tidak ditemukan di gudang ini');
    }
    if (closing.status === 'LOCKED') {
      throw new ConflictError('KASBON_TARGET_LOCKED', 'Periode closing target sudah LOCKED');
    }

    validateKasbonEntry({
      lane: input.lane,
      amount,
      entryDate: input.entryDate,
      closingIdTarget: closing.id,
      targetPeriodEnd: closing.periodEnd,
      receiptUrl: input.receiptUrl ?? null,
      crossMonthReason: input.crossMonthReason ?? null,
    });

    const autoApproved =
      scope.role === 'OWNER' || (scope.role === 'ADMIN' && amount < 5_000_000n);

    const [created] = await tx
      .insert(kasbonLedger)
      .values({
        warehouseId: targetUser.warehouseId,
        userId: targetUserId,
        partnerTeamId: team.id,
        closingIdTarget: closing.id,
        lane: input.lane,
        category: input.category.trim(),
        description: input.description.trim(),
        amount,
        entryDate: input.entryDate,
        crossMonthReason: input.crossMonthReason?.trim() || null,
        status: autoApproved ? 'APPROVED' : 'DRAFT',
        receiptUrl: input.receiptUrl?.trim() || null,
        referenceType: 'MANUAL',
        createdBy: scope.userId,
        approvedBy: autoApproved ? scope.userId : null,
      })
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId: targetUser.warehouseId,
      entity: 'kasbon_ledger',
      entityId: created!.id,
      action: 'CREATE',
      after: {
        lane: created!.lane,
        amount: amount.toString(),
        status: created!.status,
        closingIdTarget: closing.id,
      },
    });

    return created!;
  });
}

export async function approveOrRejectKasbon(
  scope: SessionScope,
  kasbonId: string,
  decision: 'APPROVED' | 'REJECTED',
) {
  return withScopedTx(scope, async (tx) => {
    const [entry] = await tx
      .select()
      .from(kasbonLedger)
      .where(eq(kasbonLedger.id, kasbonId))
      .for('update');

    if (!entry) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Entri kasbon tidak ditemukan');
    }
    assertWarehouseAccess(scope, entry.warehouseId);
    assertKasbonApprovalAuthority(scope, entry.amount);
    assertTransition(KASBON_TRANSITIONS, entry.status, decision);

    const [updated] = await tx
      .update(kasbonLedger)
      .set({
        status: decision,
        approvedBy: scope.userId,
        updatedAt: new Date(),
      })
      .where(eq(kasbonLedger.id, kasbonId))
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId: entry.warehouseId,
      entity: 'kasbon_ledger',
      entityId: kasbonId,
      action: decision,
      before: { status: entry.status },
      after: { status: decision },
    });

    return updated!;
  });
}

export async function reviseKasbonEntry(
  scope: SessionScope,
  kasbonId: string,
  input: {
    amount: string | number;
    description?: string;
    closingIdTarget?: string;
    crossMonthReason?: string | null;
    reason: string;
  },
) {
  assertPermission(scope, 'kasbon:update');
  if (input.reason.trim().length < 5) {
    throw new ValidationError('REASON_REQUIRED', 'Alasan revisi kasbon wajib minimal 5 karakter');
  }
  const newAmount = toRupiah(input.amount);

  return withScopedTx(scope, async (tx) => {
    const [entry] = await tx
      .select()
      .from(kasbonLedger)
      .where(eq(kasbonLedger.id, kasbonId))
      .for('update');

    if (!entry) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Entri kasbon tidak ditemukan');
    }
    assertWarehouseAccess(scope, entry.warehouseId);

    const nextClosingId = input.closingIdTarget ?? entry.closingIdTarget;
    const [closing] = await tx
      .select()
      .from(closingPeriods)
      .where(eq(closingPeriods.id, nextClosingId))
      .limit(1);
    if (!closing || closing.status === 'LOCKED') {
      throw new ConflictError('KASBON_TARGET_LOCKED', 'Periode closing target sudah LOCKED');
    }

    const nextCrossReason =
      input.crossMonthReason !== undefined ? input.crossMonthReason : entry.crossMonthReason;

    validateKasbonEntry({
      lane: entry.lane,
      amount: newAmount,
      entryDate: entry.entryDate,
      closingIdTarget: nextClosingId,
      targetPeriodEnd: closing.periodEnd,
      receiptUrl: entry.receiptUrl,
      crossMonthReason: nextCrossReason,
    });

    const prevLog = Array.isArray(entry.revisionLog) ? entry.revisionLog : [];
    const revisionRecord = {
      at: new Date().toISOString(),
      by: scope.userId,
      action: 'REVISE',
      before: {
        amount: entry.amount.toString(),
        description: entry.description,
        closingIdTarget: entry.closingIdTarget,
      },
      after: {
        amount: newAmount.toString(),
        description: input.description ?? entry.description,
        closingIdTarget: nextClosingId,
      },
      reason: input.reason.trim(),
    };

    const [updated] = await tx
      .update(kasbonLedger)
      .set({
        amount: newAmount,
        description: input.description?.trim() || entry.description,
        closingIdTarget: nextClosingId,
        crossMonthReason: nextCrossReason?.trim() || null,
        revisionLog: [...prevLog, revisionRecord],
        updatedAt: new Date(),
      })
      .where(eq(kasbonLedger.id, kasbonId))
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId: entry.warehouseId,
      entity: 'kasbon_ledger',
      entityId: kasbonId,
      action: 'UPDATE',
      before: revisionRecord.before,
      after: revisionRecord.after,
    });

    return updated!;
  });
}

export async function createKasbonInstallmentPlan(
  scope: SessionScope,
  input: {
    userId: string;
    title: string;
    totalAmount: string | number;
    periods: number;
    startClosingId: string;
    entryDate: string;
  },
) {
  if (scope.role !== 'OWNER') {
    throw new ForbiddenError('OWNER_APPROVAL_REQUIRED', 'Cicilan aset berjangka wajib dibuat/disetujui oleh OWNER');
  }
  const totalAmount = toRupiah(input.totalAmount);
  const amounts = buildKasbonInstallmentAmounts(totalAmount, input.periods);

  return withScopedTx(scope, async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, input.userId)).limit(1);
    if (!user || !user.warehouseId || !user.partnerTeamId) {
      throw new ValidationError('USER_INVALID', 'Partner wajib memiliki gudang dan pasangan tim aktif');
    }

    const availablePeriods = await tx
      .select()
      .from(closingPeriods)
      .where(eq(closingPeriods.warehouseId, user.warehouseId))
      .orderBy(asc(closingPeriods.year), asc(closingPeriods.month), asc(closingPeriods.closingNo));

    const startIdx = availablePeriods.findIndex((p) => p.id === input.startClosingId);
    if (startIdx === -1) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Periode closing awal tidak ditemukan');
    }
    const targetPeriods = availablePeriods.slice(startIdx, startIdx + input.periods);
    if (targetPeriods.length === 0) {
      throw new ValidationError('CLOSING_REQUIRED', 'Belum ada periode closing terbuka');
    }

    const [plan] = await tx
      .insert(kasbonInstallmentPlans)
      .values({
        warehouseId: user.warehouseId,
        userId: user.id,
        partnerTeamId: user.partnerTeamId,
        title: input.title.trim(),
        totalAmount,
        periods: input.periods,
        perPeriod: amounts[0]!,
        startClosingId: input.startClosingId,
        status: 'ACTIVE',
        createdBy: scope.userId,
      })
      .returning();

    for (let i = 0; i < targetPeriods.length; i += 1) {
      const cp = targetPeriods[i]!;
      if (cp.status === 'LOCKED') continue;
      await tx.insert(kasbonLedger).values({
        warehouseId: user.warehouseId,
        userId: user.id,
        partnerTeamId: user.partnerTeamId,
        closingIdTarget: cp.id,
        lane: 'KASBON_TUNAI',
        category: 'CICILAN_ASET',
        description: `${input.title.trim()} (Cicilan #${i + 1}/${input.periods})`,
        amount: amounts[i]!,
        entryDate: input.entryDate,
        crossMonthReason: `Cicilan aset resmi berjangka ${input.periods} periode disetujui Owner`,
        status: 'APPROVED',
        installmentPlanId: plan!.id,
        referenceType: 'ASSET_PLAN',
        referenceId: plan!.id,
        createdBy: scope.userId,
        approvedBy: scope.userId,
      });
    }

    await writeAuditLog(tx, {
      scope,
      warehouseId: user.warehouseId,
      entity: 'kasbon_installment_plans',
      entityId: plan!.id,
      action: 'CREATE_PLAN',
      after: {
        title: plan!.title,
        totalAmount: totalAmount.toString(),
        periods: input.periods,
      },
    });

    return plan!;
  });
}
