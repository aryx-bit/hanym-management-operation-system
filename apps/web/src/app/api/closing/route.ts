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
  createClosingPeriod,
  getPreClosingReview,
  listClosingPeriods,
  lockClosingPeriod,
  transitionClosingStatus,
} from '@/server/services/closing-payroll.service';

const PostClosingSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('CREATE'),
    warehouseId: z.string().uuid().optional(),
    year: z.number().int().min(2024).max(2100),
    month: z.number().int().min(1).max(12),
    closingNo: z.union([z.literal(1), z.literal(2)]),
  }),
  z.object({
    kind: z.literal('LOCK'),
    closingId: z.string().uuid(),
  }),
]);

const PatchClosingSchema = z.object({
  closingId: z.string().uuid(),
  action: z.enum(['START_REVIEW', 'REOPEN']),
  reason: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    const scope = await requireSessionUser();
    const { searchParams } = new URL(req.url);
    const reviewId = searchParams.get('reviewClosingId');
    if (reviewId) {
      const review = await getPreClosingReview(scope, reviewId);
      return jsonOk(review);
    }
    const periods = await listClosingPeriods(scope);
    return jsonOk({ periods });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const scope = await requireSessionUser();
    const idemKey = requireIdempotencyKey(req);
    const body = PostClosingSchema.parse(await req.json());

    const outcome = await runIdempotentMutation(
      scope,
      `POST:/api/closing:${body.kind}`,
      idemKey,
      createRequestFingerprint(body),
      async (): Promise<unknown> =>
        body.kind === 'CREATE'
          ? { period: await createClosingPeriod(scope, body) }
          : lockClosingPeriod(scope, body.closingId),
      body.kind === 'CREATE' ? 201 : 200,
      { isolationLevel: body.kind === 'LOCK' ? 'serializable' : 'read committed' },
    );
    return jsonOk(outcome.body, outcome.status);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const scope = await requireSessionUser();
    const body = PatchClosingSchema.parse(await req.json());
    const result = await transitionClosingStatus(scope, body.closingId, body);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err);
  }
}
