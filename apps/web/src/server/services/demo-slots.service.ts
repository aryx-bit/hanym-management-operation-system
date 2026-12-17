import {
  and,
  demoSlots,
  desc,
  eq,
  extractRows,
  gte,
  isNull,
  or,
  partnerTeams,
  sql,
  type DbConnectionHandle,
  users,
  withScopedTx,
  writeAuditLog,
} from '@hanyym/db';
import {
  assertDemonstratorCancelWindow,
  assertPermission,
  assertTransition,
  assertWarehouseAccess,
  ConflictError,
  DEMO_SLOT_TRANSITIONS,
  ForbiddenError,
  NotFoundError,
  type SessionScope,
  ValidationError,
} from '@hanyym/domain';
import { parseGoogleMapsCoordinates } from '@/lib/google-maps';

function getScopedWarehouseId(scope: SessionScope): string | undefined {
  if (scope.role === 'OWNER') return undefined;
  if (!scope.warehouseId) {
    throw new NotFoundError('RESOURCE_NOT_FOUND', 'Gudang slot demo tidak ditemukan');
  }
  return scope.warehouseId;
}

export async function listDemoSlots(
  scope: SessionScope,
  options?: { handle?: DbConnectionHandle },
) {
  assertPermission(scope, 'demo_slots:read');
  const warehouseId = getScopedWarehouseId(scope);

  return withScopedTx(scope, async (tx) => {
    const rows = await tx
      .select({
        slot: demoSlots,
        boxerName: users.fullName,
      })
      .from(demoSlots)
      .innerJoin(
        users,
        and(
          eq(users.id, demoSlots.boxerId),
          eq(users.warehouseId, demoSlots.warehouseId),
        ),
      )
        .where(
          and(
            warehouseId ? eq(demoSlots.warehouseId, warehouseId) : undefined,
            or(eq(demoSlots.status, 'OPEN'), eq(demoSlots.status, 'CLAIMED')),
            scope.role === 'BOXER' ? eq(demoSlots.boxerId, scope.userId) : undefined,
            scope.role === 'DEMONSTRATOR'
              ? or(
                eq(demoSlots.targetSharing, 'WAREHOUSE_WIDE'),
                eq(demoSlots.targetDemonstratorId, scope.userId),
                eq(demoSlots.claimedBy, scope.userId),
              )
            : undefined,
        ),
      )
      .orderBy(desc(demoSlots.demoDate), desc(demoSlots.demoStartTime))
      .limit(100);

    return rows.map((r) => ({
        ...r.slot,
        boxerName: r.boxerName,
      }));
  }, { handle: options?.handle });
}

export async function createDemoSlot(
  scope: SessionScope,
  input: {
    warehouseId?: string;
    boxerId?: string;
    locationAddress: string;
    kelurahan: string;
    kecamatan: string;
    picName: string;
    picPhone?: string;
    mapsUrl: string;
    demoDate: string;
    demoStartTime: string;
    demoEndTime: string;
    targetSharing: 'WAREHOUSE_WIDE' | 'SPECIFIC_DEMONSTRATOR';
    targetDemonstratorId?: string | null;
    notes?: string;
  },
  options?: { handle?: DbConnectionHandle },
) {
  assertPermission(scope, 'demo_slots:create');
  const warehouseId = scope.role === 'OWNER' ? input.warehouseId : scope.warehouseId;
  if (!warehouseId) {
    throw new ValidationError('WAREHOUSE_REQUIRED', 'Gudang slot demo wajib ditentukan');
  }
  assertWarehouseAccess(scope, warehouseId);

  const start = new Date(input.demoStartTime);
  const end = new Date(input.demoEndTime);
  if (!(end.getTime() > start.getTime())) {
    throw new ValidationError('SLOT_TIME_INVALID', 'Jam selesai demo harus setelah jam mulai');
  }
  if (input.targetSharing === 'SPECIFIC_DEMONSTRATOR' && !input.targetDemonstratorId) {
    throw new ValidationError(
      'TARGET_DEMONSTRATOR_REQUIRED',
      'Demonstrator tujuan wajib dipilih untuk SPECIFIC_DEMONSTRATOR',
    );
  }
  if (!parseGoogleMapsCoordinates(input.mapsUrl)) {
    throw new ValidationError(
      'MAPS_COORDINATES_REQUIRED',
      'Link Google Maps wajib memuat koordinat latitude dan longitude yang valid',
    );
  }

  return withScopedTx(scope, async (tx) => {
    const boxerId =
      scope.role === 'BOXER'
        ? scope.userId
        : input.boxerId;
    if (!boxerId) {
      throw new ValidationError('BOXER_REQUIRED', 'Boxer pembuat slot wajib dipilih');
    }

    const [boxer] = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.id, boxerId),
          eq(users.warehouseId, warehouseId),
          eq(users.role, 'BOXER'),
          eq(users.isActive, true),
        ),
      )
      .limit(1);
    if (!boxer) {
      throw new ValidationError(
        'BOXER_WRONG_WAREHOUSE',
        'Boxer pembuat harus aktif dan berasal dari gudang slot yang sama',
      );
    }

    if (input.targetSharing === 'SPECIFIC_DEMONSTRATOR' && input.targetDemonstratorId) {
      const [target] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, input.targetDemonstratorId),
            eq(users.warehouseId, warehouseId),
            eq(users.role, 'DEMONSTRATOR'),
            eq(users.isActive, true),
          ),
        )
        .limit(1);
      if (!target) {
        throw new ValidationError(
          'TARGET_DEMONSTRATOR_WRONG_WAREHOUSE',
          'Demonstrator tujuan harus aktif dan berasal dari gudang slot yang sama',
        );
      }

      const [pairing] = await tx
        .select({ id: partnerTeams.id })
        .from(partnerTeams)
        .where(
          and(
            eq(partnerTeams.warehouseId, warehouseId),
            eq(partnerTeams.boxerUserId, boxerId),
            eq(partnerTeams.demonstratorUserId, input.targetDemonstratorId),
            eq(partnerTeams.isActive, true),
            or(isNull(partnerTeams.effectiveTo), gte(partnerTeams.effectiveTo, input.demoDate)),
          ),
        )
        .limit(1);
      if (!pairing) {
        throw new ValidationError(
          'TARGET_NOT_PARTNER',
          'Demonstrator tujuan harus pasangan tetap Boxer (Team Pairing aktif)',
        );
      }
    }

    const [created] = await tx
      .insert(demoSlots)
      .values({
        warehouseId,
        boxerId,
        locationAddress: input.locationAddress.trim(),
        kelurahan: input.kelurahan.trim(),
        kecamatan: input.kecamatan.trim(),
        picName: input.picName.trim(),
        picPhone: input.picPhone?.trim() || null,
        mapsUrl: input.mapsUrl?.trim() || null,
        demoDate: input.demoDate,
        demoStartTime: start,
        demoEndTime: end,
        targetSharing: input.targetSharing,
        targetDemonstratorId:
          input.targetSharing === 'SPECIFIC_DEMONSTRATOR' ? (input.targetDemonstratorId ?? null) : null,
        status: 'OPEN',
        notes: input.notes?.trim() || null,
      })
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId,
      entity: 'demo_slots',
      entityId: created!.id,
      action: 'CREATE',
      after: { status: 'OPEN', demoDate: input.demoDate, locationAddress: created!.locationAddress },
    });

    return created!;
  }, { handle: options?.handle });
}

export async function claimDemoSlot(scope: SessionScope, slotId: string) {
  assertPermission(scope, 'demo_slots:claim');
  const warehouseId = getScopedWarehouseId(scope);
  if (!warehouseId) {
    throw new NotFoundError('SLOT_WRONG_WAREHOUSE', 'Slot demo tidak ditemukan');
  }

  return withScopedTx(scope, async (tx) => {
    const [slot] = await tx
      .select()
      .from(demoSlots)
      .where(
        and(
          eq(demoSlots.id, slotId),
          eq(demoSlots.warehouseId, warehouseId),
        ),
      )
      .for('update');

    if (!slot) {
      throw new NotFoundError('SLOT_WRONG_WAREHOUSE', 'Slot demo tidak ditemukan');
    }
    assertWarehouseAccess(scope, slot.warehouseId);

    if (slot.status !== 'OPEN') {
      throw new ConflictError('SLOT_NOT_OPEN', 'Slot demo sudah diklaim atau ditutup');
    }
    if (
      slot.targetSharing === 'SPECIFIC_DEMONSTRATOR' &&
      slot.targetDemonstratorId !== scope.userId
    ) {
      throw new ForbiddenError(
        'TARGET_DEMONSTRATOR_MISMATCH',
        'Slot ini dikhususkan bagi Demonstrator lain',
      );
    }

    const overlapRes = await tx.execute(sql`
      SELECT 1 AS hit
      FROM demo_slots
      WHERE claimed_by = ${scope.userId}::uuid
        AND warehouse_id = ${warehouseId}::uuid
        AND status = 'CLAIMED'
        AND tstzrange(demo_start_time, demo_end_time) && tstzrange(${slot.demoStartTime.toISOString()}::timestamptz, ${slot.demoEndTime.toISOString()}::timestamptz)
      LIMIT 1
    `);
    if (extractRows(overlapRes).length > 0) {
      throw new ConflictError('SLOT_OVERLAP', 'Anda sudah memiliki jadwal demo pada jam yang bertabrakan');
    }

    assertTransition(DEMO_SLOT_TRANSITIONS, slot.status, 'CLAIMED');

    const [updated] = await tx
      .update(demoSlots)
      .set({
        status: 'CLAIMED',
        claimedBy: scope.userId,
        claimedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(demoSlots.id, slotId),
          eq(demoSlots.warehouseId, warehouseId),
        ),
      )
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId: slot.warehouseId,
      entity: 'demo_slots',
      entityId: slotId,
      action: 'CLAIM',
      before: { status: slot.status },
      after: { status: 'CLAIMED', claimedBy: scope.userId },
    });

    return updated!;
  });
}

export async function cancelDemoSlotClaim(
  scope: SessionScope,
  slotId: string,
  reason?: string,
) {
  assertPermission(scope, 'demo_slots:cancel_claim');
  const warehouseId = getScopedWarehouseId(scope);

  return withScopedTx(scope, async (tx) => {
    const [slot] = await tx
      .select()
      .from(demoSlots)
      .where(
        and(
          eq(demoSlots.id, slotId),
          warehouseId ? eq(demoSlots.warehouseId, warehouseId) : undefined,
        ),
      )
      .for('update');

    if (!slot) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Slot demo tidak ditemukan');
    }
    assertWarehouseAccess(scope, slot.warehouseId);
    assertTransition(DEMO_SLOT_TRANSITIONS, slot.status, 'OPEN');

    if (scope.role === 'DEMONSTRATOR') {
      if (slot.claimedBy !== scope.userId) {
        throw new ForbiddenError('FORBIDDEN_ROLE', 'Anda bukan pengklaim slot ini');
      }
      assertDemonstratorCancelWindow(new Date(), slot.demoStartTime);
    } else if (!reason || reason.trim().length < 5) {
      throw new ValidationError('REASON_REQUIRED', 'Pembatalan paksa oleh Admin/Owner wajib menyertakan alasan');
    }

    const [updated] = await tx
      .update(demoSlots)
      .set({
        status: 'OPEN',
        claimedBy: null,
        claimedAt: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(demoSlots.id, slotId),
          eq(demoSlots.status, 'CLAIMED'),
          warehouseId ? eq(demoSlots.warehouseId, warehouseId) : undefined,
        ),
      )
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId: slot.warehouseId,
      entity: 'demo_slots',
      entityId: slotId,
      action: 'CANCEL_CLAIM',
      before: { status: 'CLAIMED', claimedBy: slot.claimedBy },
      after: { status: 'OPEN', reason: reason ?? 'Within H-2 window' },
    });

    return updated!;
  });
}
