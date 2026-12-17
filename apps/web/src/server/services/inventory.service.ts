import {
  and,
  asc,
  desc,
  dispatchBatches,
  eq,
  inboundShipments,
  products,
  souvenirAllocations,
  stockLevels,
  warehouses,
  warehouseStockMovements,
  withScopedTx,
  writeAuditLog,
} from '@hanyym/db';
import {
  assertPermission,
  assertWarehouseAccess,
  type BottleVariant,
  ConflictError,
  NotFoundError,
  type SessionScope,
  ValidationError,
} from '@hanyym/domain';

export async function getWarehouseInventory(scope: SessionScope, warehouseIdParam?: string) {
  assertPermission(scope, 'inventory:read');

  return withScopedTx(scope, async (tx) => {
    const targetWh = scope.role === 'OWNER' ? warehouseIdParam : scope.warehouseId;

    const prods = await tx.select().from(products).orderBy(asc(products.sku));
    const levels = targetWh
      ? await tx.select().from(stockLevels).where(eq(stockLevels.warehouseId, targetWh))
      : await tx.select().from(stockLevels);

    const movements = targetWh
      ? await tx
          .select()
          .from(warehouseStockMovements)
          .where(eq(warehouseStockMovements.warehouseId, targetWh))
          .orderBy(desc(warehouseStockMovements.movementDate))
          .limit(60)
      : await tx
          .select()
          .from(warehouseStockMovements)
          .orderBy(desc(warehouseStockMovements.movementDate))
          .limit(60);

    const inbounds = targetWh
      ? await tx
          .select()
          .from(inboundShipments)
          .where(eq(inboundShipments.warehouseId, targetWh))
          .orderBy(desc(inboundShipments.createdAt))
          .limit(30)
      : await tx.select().from(inboundShipments).orderBy(desc(inboundShipments.createdAt)).limit(30);

    const batches = targetWh
      ? await tx
          .select()
          .from(dispatchBatches)
          .where(eq(dispatchBatches.warehouseId, targetWh))
          .orderBy(desc(dispatchBatches.createdAt))
          .limit(30)
      : await tx.select().from(dispatchBatches).orderBy(desc(dispatchBatches.createdAt)).limit(30);

    const souvenirs = targetWh
      ? await tx
          .select()
          .from(souvenirAllocations)
          .where(eq(souvenirAllocations.warehouseId, targetWh))
          .orderBy(desc(souvenirAllocations.triggerIndex))
      : await tx.select().from(souvenirAllocations).orderBy(desc(souvenirAllocations.triggerIndex));

    return {
      products: prods,
      stockLevels: levels,
      movements,
      inboundShipments: inbounds,
      dispatchBatches: batches,
      souvenirAllocations: souvenirs,
    };
  });
}

async function lockStockRow(
  tx: Parameters<Parameters<typeof withScopedTx>[1]>[0],
  warehouseId: string,
  variant: BottleVariant,
) {
  const [wh] = await tx.select().from(warehouses).where(eq(warehouses.id, warehouseId)).limit(1);
  if (!wh) {
    throw new NotFoundError('RESOURCE_NOT_FOUND', 'Gudang tidak ditemukan');
  }
  const [prod] = await tx.select().from(products).where(eq(products.variant, variant)).limit(1);
  if (!prod) {
    throw new ValidationError('PRODUCT_NOT_FOUND', `Produk ${variant} belum terdaftar`);
  }

  await tx
    .insert(stockLevels)
    .values({ warehouseId, productId: prod.id, qtyOnHand: 0, qtyQuarantine: 0 })
    .onConflictDoNothing();

  const [level] = await tx
    .select()
    .from(stockLevels)
    .where(and(eq(stockLevels.warehouseId, warehouseId), eq(stockLevels.productId, prod.id)))
    .for('update');

  return { wh, prod, level: level! };
}

export async function recordInboundShipment(
  scope: SessionScope,
  input: {
    warehouseId?: string;
    variant: BottleVariant;
    plannedQty: number;
    actualQty: number;
    varianceReason?: string;
    suratJalanPhotoUrl: string;
    shipmentDate: string;
  },
) {
  assertPermission(scope, 'inventory:write');
  const warehouseId = scope.role === 'OWNER' ? input.warehouseId : scope.warehouseId;
  if (!warehouseId) {
    throw new ValidationError('WAREHOUSE_REQUIRED', 'Gudang wajib dipilih');
  }
  assertWarehouseAccess(scope, warehouseId);

  if (!input.suratJalanPhotoUrl || input.suratJalanPhotoUrl.trim().length === 0) {
    throw new ValidationError(
      'SURAT_JALAN_PHOTO_REQUIRED',
      'Inbound barang wajib melampirkan minimal 1 foto Surat Jalan',
    );
  }
  if (input.plannedQty <= 0 || input.actualQty < 0) {
    throw new ValidationError('QTY_INVALID', 'Jumlah rencana > 0 dan jumlah fisik >= 0');
  }
  const varianceQty = input.actualQty - input.plannedQty;
  if (varianceQty !== 0 && (!input.varianceReason || input.varianceReason.trim().length < 5)) {
    throw new ValidationError(
      'VARIANCE_REASON_REQUIRED',
      'Selisih kirim antara rencana dan aktual wajib memiliki alasan',
    );
  }

  return withScopedTx(scope, async (tx) => {
    const { wh, prod, level } = await lockStockRow(tx, warehouseId, input.variant);
    if (wh.opnameInProgress) {
      throw new ConflictError('OPNAME_IN_PROGRESS', 'Gudang sedang dalam proses Stock Opname');
    }

    const [inbound] = await tx
      .insert(inboundShipments)
      .values({
        warehouseId,
        productId: prod.id,
        plannedQty: input.plannedQty,
        actualQty: input.actualQty,
        varianceQty,
        varianceReason: input.varianceReason?.trim() || null,
        shipmentDate: input.shipmentDate,
        createdBy: scope.userId,
      })
      .returning();

    await tx.insert(warehouseStockMovements).values([
      {
        warehouseId,
        productId: prod.id,
        movementType: 'INBOUND_PLANNED',
        qty: input.plannedQty,
        referenceType: 'INBOUND',
        referenceId: inbound!.id,
        createdBy: scope.userId,
        notes: 'Rencana kiriman inbound',
      },
      {
        warehouseId,
        productId: prod.id,
        movementType: 'INBOUND_ACTUAL',
        qty: Math.max(input.actualQty, 1),
        referenceType: 'INBOUND',
        referenceId: inbound!.id,
        photoUrl: input.suratJalanPhotoUrl.trim(),
        createdBy: scope.userId,
        notes: input.varianceReason?.trim() || 'Realisasi inbound',
      },
    ]);

    await tx
      .update(stockLevels)
      .set({
        qtyOnHand: level.qtyOnHand + input.actualQty,
        updatedAt: new Date(),
      })
      .where(and(eq(stockLevels.warehouseId, warehouseId), eq(stockLevels.productId, prod.id)));

    await writeAuditLog(tx, {
      scope,
      warehouseId,
      entity: 'inbound_shipments',
      entityId: inbound!.id,
      action: 'INBOUND_ACTUAL',
      after: {
        variant: input.variant,
        plannedQty: input.plannedQty,
        actualQty: input.actualQty,
        varianceQty,
      },
    });

    return inbound!;
  });
}

export async function recordStockOpnameAdjustment(
  scope: SessionScope,
  input: {
    warehouseId?: string;
    variant: BottleVariant;
    physicalQty: number;
    beritaAcaraUrl: string;
    notes: string;
  },
) {
  assertPermission(scope, 'inventory:opname');
  const warehouseId = scope.role === 'OWNER' ? input.warehouseId : scope.warehouseId;
  if (!warehouseId) {
    throw new ValidationError('WAREHOUSE_REQUIRED', 'Gudang wajib dipilih');
  }
  assertWarehouseAccess(scope, warehouseId);

  if (input.physicalQty < 0) {
    throw new ValidationError('QTY_INVALID', 'Stok fisik tidak boleh negatif');
  }
  if (!input.beritaAcaraUrl || input.beritaAcaraUrl.trim().length === 0) {
    throw new ValidationError(
      'BERITA_ACARA_REQUIRED',
      'Penyesuaian Stock Opname wajib melampirkan Berita Acara',
    );
  }

  return withScopedTx(scope, async (tx) => {
    const { prod, level } = await lockStockRow(tx, warehouseId, input.variant);
    const diff = input.physicalQty - level.qtyOnHand;
    if (diff === 0) {
      return { adjusted: 0, newQtyOnHand: level.qtyOnHand };
    }

    await tx
      .update(stockLevels)
      .set({ qtyOnHand: input.physicalQty, updatedAt: new Date() })
      .where(and(eq(stockLevels.warehouseId, warehouseId), eq(stockLevels.productId, prod.id)));

    const [mov] = await tx
      .insert(warehouseStockMovements)
      .values({
        warehouseId,
        productId: prod.id,
        movementType: 'STOCK_OPNAME_ADJUST',
        qty: Math.abs(diff),
        referenceType: 'OPNAME',
        photoUrl: input.beritaAcaraUrl.trim(),
        createdBy: scope.userId,
        notes: `${diff > 0 ? '+' : ''}${diff} unit: ${input.notes.trim()}`,
      })
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId,
      entity: 'stock_levels',
      entityId: mov!.id,
      action: 'STOCK_OPNAME_ADJUST',
      before: { qtyOnHand: level.qtyOnHand },
      after: { qtyOnHand: input.physicalQty, diff, beritaAcaraUrl: input.beritaAcaraUrl },
    });

    return { adjusted: diff, newQtyOnHand: input.physicalQty };
  });
}

export async function recordReturnMovement(
  scope: SessionScope,
  input: {
    warehouseId?: string;
    variant: BottleVariant;
    returnType: 'RETURN_SELLABLE' | 'RETURN_DAMAGED';
    qty: number;
    photoUrl: string;
    notes: string;
  },
) {
  assertPermission(scope, 'inventory:write');
  const warehouseId = scope.role === 'OWNER' ? input.warehouseId : scope.warehouseId;
  if (!warehouseId) {
    throw new ValidationError('WAREHOUSE_REQUIRED', 'Gudang wajib dipilih');
  }
  assertWarehouseAccess(scope, warehouseId);
  if (input.qty <= 0) {
    throw new ValidationError('QTY_INVALID', 'Jumlah retur harus > 0');
  }
  if (!input.photoUrl.trim()) {
    throw new ValidationError('PHOTO_REQUIRED', 'Retur wajib melampirkan berita acara / foto kondisi');
  }

  return withScopedTx(scope, async (tx) => {
    const { prod, level } = await lockStockRow(tx, warehouseId, input.variant);

    if (input.returnType === 'RETURN_SELLABLE') {
      await tx
        .update(stockLevels)
        .set({ qtyOnHand: level.qtyOnHand + input.qty, updatedAt: new Date() })
        .where(and(eq(stockLevels.warehouseId, warehouseId), eq(stockLevels.productId, prod.id)));
    } else {
      await tx
        .update(stockLevels)
        .set({ qtyQuarantine: level.qtyQuarantine + input.qty, updatedAt: new Date() })
        .where(and(eq(stockLevels.warehouseId, warehouseId), eq(stockLevels.productId, prod.id)));
    }

    const [mov] = await tx
      .insert(warehouseStockMovements)
      .values({
        warehouseId,
        productId: prod.id,
        movementType: input.returnType,
        qty: input.qty,
        referenceType: 'RETURN',
        photoUrl: input.photoUrl.trim(),
        createdBy: scope.userId,
        notes: input.notes.trim(),
      })
      .returning();

    await writeAuditLog(tx, {
      scope,
      warehouseId,
      entity: 'warehouse_stock_movements',
      entityId: mov!.id,
      action: input.returnType,
      after: { variant: input.variant, qty: input.qty },
    });

    return mov!;
  });
}

export async function createOrReconcileDispatchBuffer(
  scope: SessionScope,
  input:
    | {
        mode: 'DISPATCH_OUT';
        warehouseId?: string;
        courierId: string;
        routeDate: string;
        variant: BottleVariant;
        bufferOut: number;
      }
    | {
        mode: 'RECONCILE';
        batchId: string;
        bufferUsed: number;
        bufferReturn: number;
      },
) {
  assertPermission(scope, 'inventory:write');

  return withScopedTx(scope, async (tx) => {
    if (input.mode === 'DISPATCH_OUT') {
      const warehouseId = scope.role === 'OWNER' ? input.warehouseId : scope.warehouseId;
      if (!warehouseId) {
        throw new ValidationError('WAREHOUSE_REQUIRED', 'Gudang wajib dipilih');
      }
      assertWarehouseAccess(scope, warehouseId);
      if (input.bufferOut <= 0) {
        throw new ValidationError('QTY_INVALID', 'Jumlah buffer keluar harus > 0');
      }

      const { prod, level } = await lockStockRow(tx, warehouseId, input.variant);
      if (level.qtyOnHand < input.bufferOut) {
        throw new ConflictError('STOCK_INSUFFICIENT', 'Saldo stok tidak cukup untuk buffer kurir');
      }

      const [batch] = await tx
        .insert(dispatchBatches)
        .values({
          warehouseId,
          courierId: input.courierId,
          routeDate: input.routeDate,
          variant: input.variant,
          bufferOut: input.bufferOut,
          status: 'OUT_ON_ROUTE',
        })
        .returning();

      await tx
        .update(stockLevels)
        .set({ qtyOnHand: level.qtyOnHand - input.bufferOut, updatedAt: new Date() })
        .where(and(eq(stockLevels.warehouseId, warehouseId), eq(stockLevels.productId, prod.id)));

      await tx.insert(warehouseStockMovements).values({
        warehouseId,
        productId: prod.id,
        movementType: 'BUFFER_OUT',
        qty: input.bufferOut,
        referenceType: 'DISPATCH',
        referenceId: batch!.id,
        createdBy: scope.userId,
        notes: `Buffer rute ${input.routeDate}`,
      });

      return batch!;
    }

    const [batch] = await tx
      .select()
      .from(dispatchBatches)
      .where(eq(dispatchBatches.id, input.batchId))
      .for('update');

    if (!batch) {
      throw new NotFoundError('RESOURCE_NOT_FOUND', 'Batch dispatch tidak ditemukan');
    }
    assertWarehouseAccess(scope, batch.warehouseId);

    if (batch.bufferOut - input.bufferUsed - input.bufferReturn !== 0) {
      throw new ConflictError(
        'BUFFER_MISMATCH',
        `Rekonsiliasi buffer tidak nol: keluar ${batch.bufferOut} - terpakai ${input.bufferUsed} - kembali ${input.bufferReturn} != 0`,
      );
    }

    const { prod, level } = await lockStockRow(tx, batch.warehouseId, batch.variant);
    if (input.bufferReturn > 0) {
      await tx
        .update(stockLevels)
        .set({ qtyOnHand: level.qtyOnHand + input.bufferReturn, updatedAt: new Date() })
        .where(and(eq(stockLevels.warehouseId, batch.warehouseId), eq(stockLevels.productId, prod.id)));

      await tx.insert(warehouseStockMovements).values({
        warehouseId: batch.warehouseId,
        productId: prod.id,
        movementType: 'BUFFER_RETURN',
        qty: input.bufferReturn,
        referenceType: 'DISPATCH',
        referenceId: batch.id,
        createdBy: scope.userId,
        notes: `Pengembalian buffer rute ${batch.routeDate}`,
      });
    }

    const [updated] = await tx
      .update(dispatchBatches)
      .set({
        bufferUsed: input.bufferUsed,
        bufferReturn: input.bufferReturn,
        status: 'RECONCILED',
      })
      .where(eq(dispatchBatches.id, batch.id))
      .returning();

    return updated!;
  });
}
