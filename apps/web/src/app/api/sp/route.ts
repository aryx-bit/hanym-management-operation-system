import { BOTTLE_VARIANTS, SP_TYPES } from '@hanyym/domain';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireSessionUser } from '@/server/auth';
import {
  handleApiError,
  jsonOk,
  createRequestFingerprint,
  requireIdempotencyKey,
  runIdempotentMutation,
} from '@/server/http';
import {
  createSalesOrder,
  listSalesOrders,
  transitionSalesOrderStatus,
} from '@/server/services/sp.service';

const PriceTierValues = [
  'STANDARD_140K',
  'UMUM_100K',
  'KHUSUS_80K',
  'HISTORIS_133K',
  'HISTORIS_135K',
  'HISTORIS_150K',
] as const;

const CreateSpSchema = z.object({
  warehouseId: z.string().uuid().optional(),
  demoSlotId: z.string().uuid().nullable().optional(),
  partnerTeamId: z.string().uuid(),
  parentSpId: z.string().uuid().nullable().optional(),
  customerName: z.string().min(2),
  customerPhone: z.string().nullable().optional(),
  customerAddress: z.string().min(3),
  kelurahan: z.string().min(2),
  kecamatan: z.string().min(2),
  coordinatorId: z.string().uuid().nullable().optional(),
  collectorId: z.string().uuid().nullable().optional(),
  spType: z.enum(SP_TYPES),
  tenor: z.number().int().min(1).max(10),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  pjtDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scheduledJbDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().nullable().optional(),
  lines: z
    .array(
      z.object({
        variant: z.enum(BOTTLE_VARIANTS),
        qtyUnit: z.number().int().positive(),
        priceTier: z.enum(PriceTierValues),
        unitPrice: z.union([z.string(), z.number().int()]).optional(),
        priceNote: z.string().nullable().optional(),
      }),
    )
    .min(1),
  stakeholderFees: z
    .array(
      z.object({
        stakeholderType: z.enum(['FIELD', 'COORDINATOR']),
        stakeholderName: z.string().min(2),
        stakeholderId: z.string().uuid().nullable().optional(),
        amount: z.union([z.string(), z.number().int()]),
        notes: z.string().nullable().optional(),
      }),
    )
    .optional(),
});

const PatchSpSchema = z.object({
  spId: z.string().uuid(),
  action: z.enum([
    'PREPARE_DISPATCH',
    'ACTIVATE_JB',
    'CANCEL_GAJADI',
    'RESCHEDULE_JB',
    'CONVERT_TO_CASH',
  ]),
  suratJalanUrl: z.string().optional(),
  reason: z.string().optional(),
  newScheduledJbDate: z.string().optional(),
  discountAmount: z.union([z.string(), z.number().int()]).optional(),
  targetSpType: z.enum(['CASH', 'CASH_TEMPO']).optional(),
});

export async function GET() {
  try {
    const scope = await requireSessionUser();
    const orders = await listSalesOrders(scope);
    return jsonOk({ orders });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const scope = await requireSessionUser();
    const idemKey = requireIdempotencyKey(req);
    const body = CreateSpSchema.parse(await req.json());

    const outcome = await runIdempotentMutation(
      scope,
      'POST:/api/sp',
      idemKey,
      createRequestFingerprint(body),
      () => createSalesOrder(scope, body),
    );
    return NextResponse.json(outcome.body, { status: outcome.status });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const scope = await requireSessionUser();
    const body = PatchSpSchema.parse(await req.json());
    const updated = await transitionSalesOrderStatus(scope, body.spId, body);
    return jsonOk({ order: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
