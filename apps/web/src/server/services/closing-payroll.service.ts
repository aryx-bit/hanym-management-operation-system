import {
  and,
  archiveFiles,
  archiveFolders,
  closingPeriods,
  desc,
  eq,
  extractRows,
  inArray,
  kasbonLedger,
  partnerTeams,
  payrollClosingSnapshots,
  runPreClosingValidation,
  sql,
  type DbConnectionHandle,
  users,
  warehouses,
  withScopedTx,
  writeAuditLog,
} from '@hanyym/db';
import {
  assertPermission,
  assertTransition,
  assertWarehouseAccess,
  buildClosingArchiveRoot,
  buildPayslipFileName,
  buildStandardClosingFolders,
  CLOSING_TRANSITIONS,
  computeClosingPeriodBounds,
  computePayroll,
  ConflictError,
  fromDbNumeric,
  NotFoundError,
  type Rupiah,
  type SessionScope,
  ValidationError,
} from '@hanyym/domain';
import { renderPayslipPdf } from '@hanyym/pdf';
import { putBufferObject } from '../storage.js';

export async function listClosingPeriods(scope: SessionScope) {
  return withScopedTx(scope, async (tx) => {
    const periods = await tx
      .select({
        period: closingPeriods,
        warehouseCode: warehouses.code,
        warehouseName: warehouses.name,
      })
      .from(closingPeriods)
      .innerJoin(warehouses, eq(warehouses.id, closingPeriods.warehouseId))
      .where(
        scope.role === 'OWNER'
          ? undefined
          : eq(closingPeriods.warehouseId, scope.warehouseId ?? ''),
      )
      .orderBy(desc(closingPeriods.year), desc(closingPeriods.month), desc(closingPeriods.closingNo));

    return periods.map((p) => ({
      ...p.period,
      warehouseCode: p.warehouseCode,
      warehouseName: p.warehouseName,
    }));
  });
}

export async function createClosingPeriod(
  scope: SessionScope,
  input: {
    warehouseId?: string;
    year: number;
    month: number;
    closingNo: 1 | 2;
  },
) {
  assertPermission(scope, 'closing:review');
  const warehouseId = scope.role === 'OWNER' ? input.warehouseId : scope.warehouseId;
  if (!warehouseId) {
    throw new ValidationError('WAREHOUSE_REQUIRED', 'Gudang wajib dipilih');
  }
  assertWarehouseAccess(scope, warehouseId);

  const bounds = computeClosingPeriodBounds(input.year, input.month, input.closingNo);

  return withScopedTx(scope, async (tx) => {
    const [wh] = await tx.select().from(warehouses).where(eq(warehouses.id, warehouseId)).limit(1);
    if (!wh) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Gudang tidak ditemukan');
    }

    const [created] = await tx
      .insert(closingPeriods)
      .values({
        warehouseId,
        year: input.year,
        month: input.month,
        closingNo: input.closingNo,
        periodStart: bounds.periodStart,
        periodEnd: bounds.periodEnd,
        status: 'OPEN',
      })
      .returning();

    const folders = buildStandardClosingFolders(wh.code, input.year, input.month, input.closingNo);
    for (const folderPath of folders) {
      await tx
        .insert(archiveFolders)
        .values({
          warehouseId,
          closingId: created!.id,
          folderPath,
        })
        .onConflictDoNothing();
    }

    await writeAuditLog(tx, {
      scope,
      warehouseId,
      entity: 'closing_periods',
      entityId: created!.id,
      action: 'CREATE',
      after: {
        year: input.year,
        month: input.month,
        closingNo: input.closingNo,
        periodStart: bounds.periodStart,
        periodEnd: bounds.periodEnd,
      },
    });

    return created!;
  });
}

export async function getPreClosingReview(scope: SessionScope, closingId: string) {
  assertPermission(scope, 'preclosing:read');

  return withScopedTx(scope, async (tx) => {
    const [period] = await tx
      .select()
      .from(closingPeriods)
      .where(
        and(
          eq(closingPeriods.id, closingId),
          scope.role === 'OWNER'
            ? undefined
            : eq(closingPeriods.warehouseId, scope.warehouseId ?? ''),
        ),
      )
      .limit(1);
    if (!period) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Periode closing tidak ditemukan');
    }
    assertWarehouseAccess(scope, period.warehouseId);

    const issues = await runPreClosingValidation(tx, scope, closingId);
    const blockerCount = issues.filter((i) => i.severity === 'BLOCKER').length;
    const warningCount = issues.filter((i) => i.severity === 'WARNING').length;

    return {
      period,
      issues,
      blockerCount,
      warningCount,
      canLock: period.status === 'REVIEW' && blockerCount === 0,
    };
  });
}

export async function transitionClosingStatus(
  scope: SessionScope,
  closingId: string,
  input: {
    action: 'START_REVIEW' | 'REOPEN';
    reason?: string;
  },
) {
  assertPermission(scope, 'closing:review');

  return withScopedTx(scope, async (tx) => {
    const [period] = await tx
      .select()
      .from(closingPeriods)
      .where(
        and(
          eq(closingPeriods.id, closingId),
          scope.role === 'OWNER'
            ? undefined
            : eq(closingPeriods.warehouseId, scope.warehouseId ?? ''),
        ),
      )
      .for('update');

    if (!period) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Periode closing tidak ditemukan');
    }
    assertWarehouseAccess(scope, period.warehouseId);

    if (input.action === 'START_REVIEW') {
      assertTransition(CLOSING_TRANSITIONS, period.status, 'REVIEW');
      const issues = await runPreClosingValidation(tx, scope, closingId);

      const [updated] = await tx
        .update(closingPeriods)
        .set({
          status: 'REVIEW',
          reviewStartedAt: new Date(),
        })
        .where(
          and(
            eq(closingPeriods.id, closingId),
            eq(closingPeriods.warehouseId, period.warehouseId),
          ),
        )
        .returning();

      await writeAuditLog(tx, {
        scope,
        warehouseId: period.warehouseId,
        entity: 'closing_periods',
        entityId: closingId,
        action: 'START_REVIEW',
        before: { status: period.status },
        after: {
          status: 'REVIEW',
          blockerCount: issues.filter((i) => i.severity === 'BLOCKER').length,
          warningCount: issues.filter((i) => i.severity === 'WARNING').length,
        },
      });

      return { period: updated!, issues };
    }

    if (!input.reason || input.reason.trim().length < 5) {
      throw new ValidationError('REASON_REQUIRED', 'Membuka kembali periode REVIEW wajib menyertakan alasan');
    }
    assertTransition(CLOSING_TRANSITIONS, period.status, 'OPEN');

    const [updated] = await tx
      .update(closingPeriods)
      .set({ status: 'OPEN' })
      .where(
        and(
          eq(closingPeriods.id, closingId),
          eq(closingPeriods.warehouseId, period.warehouseId),
        ),
      )
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId: period.warehouseId,
      entity: 'closing_periods',
      entityId: closingId,
      action: 'REOPEN',
      before: { status: period.status },
      after: { status: 'OPEN', reason: input.reason.trim() },
    });

    return { period: updated!, issues: [] };
  });
}

async function computeTeamAndPartnerFigures(
  tx: Parameters<Parameters<typeof withScopedTx>[1]>[0],
  period: typeof closingPeriods.$inferSelect,
) {
  const teams = await tx
    .select()
    .from(partnerTeams)
    .where(and(eq(partnerTeams.warehouseId, period.warehouseId), eq(partnerTeams.isActive, true)));

  const results: Array<{
    team: typeof partnerTeams.$inferSelect;
    userId: string;
    grossValue: Rupiah;
    cnTotal: Rupiah;
    minrefTotal: Rupiah;
    netValue: Rupiah;
    incentivePerPartner: Rupiah;
    kasbonOps: Rupiah;
    kasbonTunai: Rupiah;
    kasbonBarang: Rupiah;
    kasbonTotal: Rupiah;
    carryoverIn: Rupiah;
    netSalary: Rupiah;
    carryoverOut: Rupiah;
    status: 'LOCKED' | 'DEFISIT';
  }> = [];

  for (const team of teams) {
    const grossRes = await tx.execute(sql`
      SELECT COALESCE(SUM(li.line_total), 0)::text AS gross_val
      FROM sp_line_items li
      JOIN sales_orders so ON so.id = li.sp_id
      WHERE so.warehouse_id = ${period.warehouseId}::uuid
        AND so.partner_team_id = ${team.id}::uuid
        AND so.deleted_at IS NULL
        AND so.status IN ('ACTIVE', 'PAID_OFF', 'PARTIAL_MINREF', 'CN_CANCELLED')
        AND li.is_pending = false
        AND so.order_date BETWEEN ${period.periodStart}::date AND ${period.periodEnd}::date
    `);
    const grossValue = fromDbNumeric(extractRows<{ gross_val: string }>(grossRes)[0]?.gross_val ?? '0');

    const cnMinrefRes = await tx.execute(sql`
      SELECT
        COALESCE(SUM(CASE WHEN l.entry_type = 'CN' THEN l.amount ELSE 0 END), 0)::text AS cn_total,
        COALESCE(SUM(CASE WHEN l.entry_type = 'MINREF' THEN l.amount ELSE 0 END), 0)::text AS minref_total
      FROM installment_and_cn_ledger l
      JOIN sales_orders so ON so.id = l.sp_id
      WHERE l.closing_id = ${period.id}::uuid
        AND so.partner_team_id = ${team.id}::uuid
        AND so.warehouse_id = ${period.warehouseId}::uuid
    `);
    const cmRow = extractRows<{ cn_total: string; minref_total: string }>(cnMinrefRes)[0];
    const cnTotal = fromDbNumeric(cmRow?.cn_total ?? '0');
    const minrefTotal = fromDbNumeric(cmRow?.minref_total ?? '0');

    for (const partnerUserId of [team.boxerUserId, team.demonstratorUserId]) {
      const kasbonRes = await tx.execute(sql`
        SELECT
          COALESCE(SUM(CASE WHEN lane = 'OPS' THEN amount ELSE 0 END), 0)::text AS ops,
          COALESCE(SUM(CASE WHEN lane = 'KASBON_TUNAI' THEN amount ELSE 0 END), 0)::text AS tunai,
          COALESCE(SUM(CASE WHEN lane = 'KASBON_BARANG' THEN amount ELSE 0 END), 0)::text AS barang
        FROM kasbon_ledger
        WHERE closing_id_target = ${period.id}::uuid
          AND warehouse_id = ${period.warehouseId}::uuid
          AND user_id = ${partnerUserId}::uuid
          AND status IN ('APPROVED', 'POSTED')
      `);
      const kRow = extractRows<{ ops: string; tunai: string; barang: string }>(kasbonRes)[0];
      const kasbonOps = fromDbNumeric(kRow?.ops ?? '0');
      const kasbonTunai = fromDbNumeric(kRow?.tunai ?? '0');
      const kasbonBarang = fromDbNumeric(kRow?.barang ?? '0');

      const prevSnapRes = await tx.execute(sql`
        SELECT pcs.carryover_out::text AS carryover_out
        FROM payroll_closing_snapshots pcs
        JOIN closing_periods cp ON cp.id = pcs.closing_id
        WHERE pcs.user_id = ${partnerUserId}::uuid
          AND pcs.warehouse_id = ${period.warehouseId}::uuid
          AND cp.warehouse_id = ${period.warehouseId}::uuid
          AND cp.status = 'LOCKED'
          AND (
            cp.year < ${period.year}
            OR (cp.year = ${period.year} AND cp.month < ${period.month})
            OR (cp.year = ${period.year} AND cp.month = ${period.month} AND cp.closing_no < ${period.closingNo})
          )
        ORDER BY cp.year DESC, cp.month DESC, cp.closing_no DESC
        LIMIT 1
      `);
      const carryoverIn = fromDbNumeric(
        extractRows<{ carryover_out: string }>(prevSnapRes)[0]?.carryover_out ?? '0',
      );

      const payroll = computePayroll({
        grossValue,
        cnTotal,
        minrefTotal,
        kasbonOps,
        kasbonTunai,
        kasbonBarang,
        carryoverIn,
        partnerCount: 2n,
      });

      results.push({
        team,
        userId: partnerUserId,
        grossValue,
        cnTotal,
        minrefTotal,
        netValue: payroll.netValue,
        incentivePerPartner: payroll.incentivePerPartner,
        kasbonOps,
        kasbonTunai,
        kasbonBarang,
        kasbonTotal: payroll.kasbonTotal,
        carryoverIn,
        netSalary: payroll.netSalary,
        carryoverOut: payroll.carryoverOut,
        status: payroll.status,
      });
    }
  }

  return results;
}

export async function listPayrollForClosing(
  scope: SessionScope,
  closingId?: string,
  options?: { handle?: DbConnectionHandle },
) {
  assertPermission(scope, 'payroll:read');

  return withScopedTx(scope, async (tx) => {
    const periods = await tx
      .select()
      .from(closingPeriods)
      .where(
        scope.role === 'OWNER'
          ? undefined
          : eq(closingPeriods.warehouseId, scope.warehouseId ?? ''),
      )
      .orderBy(desc(closingPeriods.year), desc(closingPeriods.month), desc(closingPeriods.closingNo));

    const activePeriod = closingId
      ? periods.find((p) => p.id === closingId)
      : periods[0];

    if (!activePeriod) {
      return { period: null, rows: [] };
    }
    assertWarehouseAccess(scope, activePeriod.warehouseId);

    const userList = await tx
      .select()
      .from(users)
      .where(
        scope.role === 'OWNER'
          ? undefined
          : eq(users.warehouseId, activePeriod.warehouseId),
      );
    const userMap = new Map(userList.map((u) => [u.id, u]));
    const teamList = await tx
      .select()
      .from(partnerTeams)
      .where(
        scope.role === 'OWNER'
          ? undefined
          : eq(partnerTeams.warehouseId, activePeriod.warehouseId),
      );
    const teamMap = new Map(teamList.map((t) => [t.id, t]));

    if (activePeriod.status === 'LOCKED') {
      const snaps = await tx
        .select()
        .from(payrollClosingSnapshots)
        .where(
          and(
            eq(payrollClosingSnapshots.closingId, activePeriod.id),
            eq(payrollClosingSnapshots.warehouseId, activePeriod.warehouseId),
          ),
        );

      const visible =
        scope.role === 'BOXER' || scope.role === 'DEMONSTRATOR'
          ? snaps.filter((s) => s.userId === scope.userId)
          : snaps;

      return {
        period: activePeriod,
        rows: visible.map((s) => ({
          ...s,
          userFullName: userMap.get(s.userId)?.fullName ?? s.userId,
          userRole: userMap.get(s.userId)?.role ?? 'BOXER',
          partnerTeamLabel: teamMap.get(s.partnerTeamId)?.label ?? '-',
          transferAmount: s.netSalary > 0n ? s.netSalary : 0n,
          isDraft: false,
        })),
      };
    }

    const drafts = await computeTeamAndPartnerFigures(tx, activePeriod);
    const visibleDrafts =
      scope.role === 'BOXER' || scope.role === 'DEMONSTRATOR'
        ? drafts.filter((d) => d.userId === scope.userId)
        : drafts;

    return {
      period: activePeriod,
      rows: visibleDrafts.map((d) => ({
        id: `draft-${activePeriod.id}-${d.userId}`,
        closingId: activePeriod.id,
        warehouseId: activePeriod.warehouseId,
        userId: d.userId,
        partnerTeamId: d.team.id,
        grossValue: d.grossValue,
        cnTotal: d.cnTotal,
        minrefTotal: d.minrefTotal,
        netValue: d.netValue,
        incentivePerPartner: d.incentivePerPartner,
        kasbonOps: d.kasbonOps,
        kasbonTunai: d.kasbonTunai,
        kasbonBarang: d.kasbonBarang,
        kasbonTotal: d.kasbonTotal,
        carryoverIn: d.carryoverIn,
        netSalary: d.netSalary,
        carryoverOut: d.carryoverOut,
        status: 'DRAFT' as const,
        pdfUrl: null,
        userFullName: userMap.get(d.userId)?.fullName ?? d.userId,
        userRole: userMap.get(d.userId)?.role ?? 'BOXER',
        partnerTeamLabel: d.team.label,
        transferAmount: d.netSalary > 0n ? d.netSalary : 0n,
        isDraft: true,
      })),
    };
  }, { handle: options?.handle });
}

export async function lockClosingPeriod(scope: SessionScope, closingId: string) {
  assertPermission(scope, 'closing:lock');

  const lockedResult = await withScopedTx(
    scope,
    async (tx) => {
      const [period] = await tx
        .select()
        .from(closingPeriods)
        .where(
          and(
            eq(closingPeriods.id, closingId),
            scope.role === 'OWNER'
              ? undefined
              : eq(closingPeriods.warehouseId, scope.warehouseId ?? ''),
          ),
        )
        .for('update');

      if (!period) {
        throw new NotFoundError('RESOURCE_NOT_FOUND', 'Periode closing tidak ditemukan');
      }

      // Idempoten: jika sudah LOCKED, kembalikan snapshot yang sudah ada
      if (period.status === 'LOCKED') {
        const existingSnaps = await tx
          .select()
          .from(payrollClosingSnapshots)
          .where(eq(payrollClosingSnapshots.closingId, closingId));
        return { period, snapshots: existingSnaps, alreadyLocked: true };
      }

      assertTransition(CLOSING_TRANSITIONS, period.status, 'LOCKED');

      const issues = await runPreClosingValidation(tx, scope, closingId);
      const blockers = issues.filter((i) => i.severity === 'BLOCKER');
      if (blockers.length > 0) {
        throw new ConflictError(
          'PRE_CLOSING_BLOCKED',
          `Terdapat ${blockers.length} temuan BLOCKER yang wajib diselesaikan sebelum Lock Closing`,
          { blockers },
        );
      }

      const figures = await computeTeamAndPartnerFigures(tx, period);
      const lockedAt = new Date();

      const insertedSnapshots = [];
      for (const fig of figures) {
        const [snap] = await tx
          .insert(payrollClosingSnapshots)
          .values({
            closingId: period.id,
            warehouseId: period.warehouseId,
            userId: fig.userId,
            partnerTeamId: fig.team.id,
            grossValue: fig.grossValue,
            cnTotal: fig.cnTotal,
            minrefTotal: fig.minrefTotal,
            netValue: fig.netValue,
            incentivePerPartner: fig.incentivePerPartner,
            kasbonOps: fig.kasbonOps,
            kasbonTunai: fig.kasbonTunai,
            kasbonBarang: fig.kasbonBarang,
            kasbonTotal: fig.kasbonTotal,
            carryoverIn: fig.carryoverIn,
            netSalary: fig.netSalary,
            carryoverOut: fig.carryoverOut,
            status: fig.status,
            lockedAt,
            lockedBy: scope.userId,
          })
          .returning();
        insertedSnapshots.push(snap!);
      }

      // Tandai kasbon APPROVED menjadi POSTED sebelum mengunci periode
      await tx
        .update(kasbonLedger)
        .set({ status: 'POSTED', updatedAt: lockedAt })
        .where(
          and(
            eq(kasbonLedger.closingIdTarget, period.id),
            eq(kasbonLedger.warehouseId, period.warehouseId),
            eq(kasbonLedger.status, 'APPROVED'),
          ),
        );

      const [updatedPeriod] = await tx
        .update(closingPeriods)
        .set({
          status: 'LOCKED',
          lockedAt,
          lockedBy: scope.userId,
        })
        .where(eq(closingPeriods.id, period.id))
        .returning();

      await writeAuditLog(tx, {
        scope,
        warehouseId: period.warehouseId,
        entity: 'closing_periods',
        entityId: period.id,
        action: 'LOCK_CLOSING',
        before: { status: 'REVIEW' },
        after: {
          status: 'LOCKED',
          snapshotCount: insertedSnapshots.length,
        },
      });

      return { period: updatedPeriod!, snapshots: insertedSnapshots, alreadyLocked: false };
    },
    { isolationLevel: 'serializable' },
  );

  // Pasca-commit: render Slip Gaji PDF server-side & arsipkan ke 05-Slip-Gaji-Terkunci/
  if (!lockedResult.alreadyLocked && lockedResult.snapshots.length > 0) {
    await withScopedTx(scope, async (tx) => {
      const [wh] = await tx
        .select()
        .from(warehouses)
        .where(eq(warehouses.id, lockedResult.period.warehouseId))
        .limit(1);
      const allUsers = await tx
        .select()
        .from(users)
        .where(inArray(users.id, lockedResult.snapshots.map((s) => s.userId)));
      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const allTeams = await tx.select().from(partnerTeams);
      const teamMap = new Map(allTeams.map((t) => [t.id, t]));

      if (!wh) return;

      const closingNo = (lockedResult.period.closingNo === 1 ? 1 : 2) as 1 | 2;
      const rootFolder = buildClosingArchiveRoot(
        wh.code,
        lockedResult.period.year,
        lockedResult.period.month,
        closingNo,
      );
      const folderPath = `${rootFolder}/05-Slip-Gaji-Terkunci`;

      for (const snap of lockedResult.snapshots) {
        const u = userMap.get(snap.userId);
        const t = teamMap.get(snap.partnerTeamId);
        if (!u || !t) continue;

        const { buffer, checksumSha256 } = await renderPayslipPdf({
          snapshotId: snap.id,
          warehouseCode: wh.code,
          warehouseName: wh.name,
          year: lockedResult.period.year,
          month: lockedResult.period.month,
          closingNo,
          userFullName: u.fullName,
          userRole: u.role,
          partnerTeamLabel: t.label,
          grossValue: snap.grossValue,
          cnTotal: snap.cnTotal,
          minrefTotal: snap.minrefTotal,
          netValue: snap.netValue,
          incentivePerPartner: snap.incentivePerPartner,
          kasbonOps: snap.kasbonOps,
          kasbonTunai: snap.kasbonTunai,
          kasbonBarang: snap.kasbonBarang,
          kasbonTotal: snap.kasbonTotal,
          carryoverIn: snap.carryoverIn,
          netSalary: snap.netSalary,
          carryoverOut: snap.carryoverOut,
          status: snap.status === 'DEFISIT' ? 'DEFISIT' : 'LOCKED',
          lockedAtIso: (snap.lockedAt ?? new Date()).toISOString(),
        });

        const fileName = buildPayslipFileName(
          u.id,
          lockedResult.period.year,
          lockedResult.period.month,
          closingNo,
        );
        const storageKey = `${folderPath.replace(/^\//, '')}/${fileName}`;

        await putBufferObject(storageKey, buffer, 'application/pdf');

        await tx
          .insert(archiveFiles)
          .values({
            warehouseId: wh.id,
            closingId: lockedResult.period.id,
            spId: null,
            folderPath,
            fileName,
            storageKey,
            mimeType: 'application/pdf',
            sizeBytes: buffer.byteLength,
            checksumSha256,
            category: 'SLIP_GAJI',
            uploadedBy: scope.userId,
          })
          .onConflictDoNothing();

        await tx
          .update(payrollClosingSnapshots)
          .set({ pdfUrl: storageKey })
          .where(eq(payrollClosingSnapshots.id, snap.id));
      }
    });
  }

  return lockedResult;
}
