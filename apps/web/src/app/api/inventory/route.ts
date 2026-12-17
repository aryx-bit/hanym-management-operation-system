import { BOTTLE_VARIANTS } from '@hanyym/domain';
import { z } from 'zod';
import { requireSessionUser } from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';
import {
  createOrReconcileDispatchBuffer,
  getWarehouseInventory,
  recordInboundShipment,
  recordReturnMovement,
  recordStockOpnameAdjustment,
} from '@/server/services/inventory.service';

const InventoryMutationSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('INBOUND'),
    warehouseId: z.string().uuid().optional(),
    variant: z.enum(BOTTLE_VARIANTS),
    plannedQty: z.number().int().positive(),
    actualQty: z.number().int().min(0),
    varianceReason: z.string().optional(),
    suratJalanPhotoUrl: z.string().min(3),
    shipmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    kind: z.literal('OPNAME'),
    warehouseId: z.string().uuid().optional(),
    variant: z.enum(BOTTLE_VARIANTS),
    physicalQty: z.number().int().min(0),
    beritaAcaraUrl: z.string().min(3),
    notes: z.string().min(3),
  }),
  z.object({
    kind: z.literal('RETURN'),
    warehouseId: z.string().uuid().optional(),
    variant: z.enum(BOTTLE_VARIANTS),
    returnType: z.enum(['RETURN_SELLABLE', 'RETURN_DAMAGED']),
    qty: z.number().int().positive(),
    photoUrl: z.string().min(3),
    notes: z.string().min(3),
  }),
  z.object({
    kind: z.literal('BUFFER_OUT'),
    warehouseId: z.string().uuid().optional(),
    courierId: z.string().uuid(),
    routeDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    variant: z.enum(BOTTLE_VARIANTS),
    bufferOut: z.number().int().positive(),
  }),
  z.object({
    kind: z.literal('BUFFER_RECONCILE'),
    batchId: z.string().uuid(),
    bufferUsed: z.number().int().min(0),
    bufferReturn: z.number().int().min(0),
  }),
]);

export async function GET(req: Request) {
  try {
    const scope = await requireSessionUser();
    const { searchParams } = new URL(req.url);
    const warehouseId = searchParams.get('warehouseId') ?? undefined;
    const data = await getWarehouseInventory(scope, warehouseId);
    return jsonOk(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const scope = await requireSessionUser();
    const body = InventoryMutationSchema.parse(await req.json());

    if (body.kind === 'INBOUND') {
      return jsonOk(await recordInboundShipment(scope, body), 201);
    }
    if (body.kind === 'OPNAME') {
      return jsonOk(await recordStockOpnameAdjustment(scope, body), 201);
    }
    if (body.kind === 'RETURN') {
      return jsonOk(await recordReturnMovement(scope, body), 201);
    }
    if (body.kind === 'BUFFER_OUT') {
      return jsonOk(
        await createOrReconcileDispatchBuffer(scope, {
          mode: 'DISPATCH_OUT',
          warehouseId: body.warehouseId,
          courierId: body.courierId,
          routeDate: body.routeDate,
          variant: body.variant,
          bufferOut: body.bufferOut,
        }),
        201,
      );
    }
    return jsonOk(
      await createOrReconcileDispatchBuffer(scope, {
        mode: 'RECONCILE',
        batchId: body.batchId,
        bufferUsed: body.bufferUsed,
        bufferReturn: body.bufferReturn,
      }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}
