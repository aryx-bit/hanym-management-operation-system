import { z } from 'zod';
import { requireSessionUser } from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';
import {
  cancelDemoSlotClaim,
  claimDemoSlot,
  createDemoSlot,
  listDemoSlots,
} from '@/server/services/demo-slots.service';

const CreateSlotSchema = z.object({
  warehouseId: z.string().uuid().optional(),
  boxerId: z.string().uuid().optional(),
  locationAddress: z.string().min(3),
  kelurahan: z.string().min(2),
  kecamatan: z.string().min(2),
  picName: z.string().min(2),
  picPhone: z.string().optional(),
  mapsUrl: z.string().url().max(2048),
  demoDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  demoStartTime: z.string().min(10),
  demoEndTime: z.string().min(10),
  targetSharing: z.enum(['WAREHOUSE_WIDE', 'SPECIFIC_DEMONSTRATOR']),
  targetDemonstratorId: z.string().uuid().nullable().optional(),
  notes: z.string().optional(),
});

const PatchSlotSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('CLAIM'),
    slotId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('CANCEL_CLAIM'),
    slotId: z.string().uuid(),
    reason: z.string().optional(),
  }),
]);

export async function GET() {
  try {
    const scope = await requireSessionUser();
    const slots = await listDemoSlots(scope);
    return jsonOk({ slots });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const scope = await requireSessionUser();
    const body = CreateSlotSchema.parse(await req.json());
    const slot = await createDemoSlot(scope, body);
    return jsonOk({ slot }, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const scope = await requireSessionUser();
    const body = PatchSlotSchema.parse(await req.json());
    if (body.action === 'CLAIM') {
      return jsonOk({ slot: await claimDemoSlot(scope, body.slotId) });
    }
    return jsonOk({ slot: await cancelDemoSlotClaim(scope, body.slotId, body.reason) });
  } catch (err) {
    return handleApiError(err);
  }
}
