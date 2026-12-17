import { ROLES } from '@hanyym/domain';
import { z } from 'zod';
import { requireSessionUser } from '@/server/auth';
import { handleApiError, jsonOk } from '@/server/http';
import {
  createPartnerTeam,
  createStaffUser,
  createWarehouse,
  listReferenceData,
} from '@/server/services/master.service';

const MasterMutationSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('WAREHOUSE'),
    code: z.string().min(2).max(20),
    name: z.string().min(2),
    city: z.string().min(2),
    address: z.string().optional(),
  }),
  z.object({
    kind: z.literal('USER'),
    email: z.string().email(),
    fullName: z.string().min(2),
    role: z.enum(ROLES),
    warehouseId: z.string().uuid().nullable().optional(),
    password: z.string().min(8),
  }),
  z.object({
    kind: z.literal('PARTNER_TEAM'),
    warehouseId: z.string().uuid(),
    label: z.string().min(3),
    boxerUserId: z.string().uuid(),
    demonstratorUserId: z.string().uuid(),
  }),
]);

export async function GET() {
  try {
    const scope = await requireSessionUser();
    const data = await listReferenceData(scope);
    return jsonOk(data);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const scope = await requireSessionUser();
    const payload = MasterMutationSchema.parse(await req.json());

    if (payload.kind === 'WAREHOUSE') {
      return jsonOk(await createWarehouse(scope, payload), 201);
    }
    if (payload.kind === 'USER') {
      return jsonOk(await createStaffUser(scope, payload), 201);
    }
    return jsonOk(await createPartnerTeam(scope, payload), 201);
  } catch (err) {
    return handleApiError(err);
  }
}
